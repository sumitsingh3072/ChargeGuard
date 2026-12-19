"""Razorpay disputes, test mode only. https://razorpay.com/docs/api/disputes"""

import hashlib
import hmac

from app.gateways.base import Case, GatewayError, Reply, call, client, from_unix
from app.playbook import reason_from

STAGES = {"open": "open", "under_review": "bank", "won": "closed", "lost": "closed", "closed": "closed"}
OUTCOMES = {"won": "Won", "lost": "Lost", "closed": "Closed"}
# The field Razorpay looks in for each kind of case.
EVIDENCE = {
    "Item not received": "shipping_proof",
    "Charged twice": "billing_proof",
    "Subscription cancelled": "cancellation_proof",
    "Refund not received": "refund_confirmation",
}


class Razorpay:
    name = "Razorpay"
    limit_mb = 4
    most_text = 1000

    def __init__(self, keys: dict):
        if not keys["key_id"].startswith("rzp_test_"):
            raise GatewayError("Use a test key. It starts with rzp_test_", refused=True, field="key_id")
        self._auth = (keys["key_id"], keys["key_secret"])

    async def _call(self, method: str, path: str, **options) -> dict:
        async with client(base_url="https://api.razorpay.com/v1", auth=self._auth) as http:
            return await call(http, self.name, method, path, **options)

    async def check(self) -> None:
        await self._call("GET", "/disputes", params={"count": 1})

    async def list_open(self) -> list[str]:
        found, skip = [], 0
        while True:
            items = (await self._call("GET", "/disputes", params={"count": 100, "skip": skip})).get("items", [])
            found += [d["id"] for d in items if STAGES.get(d["status"]) != "closed"]
            skip += 100
            if len(items) < 100 or skip >= 500:
                return found

    async def fetch(self, external_id: str) -> Case:
        d = await self._call("GET", f"/disputes/{external_id}")
        payment = await self._call("GET", f"/payments/{d['payment_id']}")
        notes = payment.get("notes") if isinstance(payment.get("notes"), dict) else {}
        number = next((str(v) for k, v in notes.items() if "order" in k.lower()), None) or payment.get("order_id") or d["payment_id"]
        email = payment.get("email")
        card = payment.get("card") or {}
        return Case(
            external_id=d["id"],
            number=number,
            customer=notes.get("name") or card.get("name") or (email or "").split("@")[0] or payment.get("contact") or "Customer",
            email=email,
            phone=payment.get("contact"),
            reason=reason_from(f"{d.get('reason_code')} {d.get('reason_description')}")
            or ("Not authorised" if d.get("phase") == "fraud" else None),
            claim=d.get("reason_description")
            or (d.get("reason_code") or "").replace("_", " ").capitalize()
            or "No message from the customer",
            amount=d["amount"],
            currency=d["currency"],
            stage=STAGES.get(d["status"], "bank"),
            outcome=OUTCOMES.get(d["status"]),
            opened_at=from_unix(d["created_at"]),
            reply_by=from_unix(d.get("respond_by")),
            payment={
                "Payment": payment.get("id"),
                "Paid with": {"card": "Card", "upi": "UPI", "netbanking": "Net banking", "wallet": "Wallet"}.get(
                    payment.get("method"), payment.get("method")
                ),
                "Paid on": from_unix(payment.get("created_at")).date().isoformat() if payment.get("created_at") else None,
                "Bank reference": (payment.get("acquirer_data") or {}).get("rrn")
                or (payment.get("acquirer_data") or {}).get("bank_transaction_id"),
            },
            again=d.get("phase") in ("pre_arbitration", "arbitration"),
        )

    async def send(self, external_id: str, reply: Reply) -> None:
        document = await self._call(
            "POST", "/documents", data={"purpose": "dispute_evidence"}, files={"file": ("reply.pdf", reply.packet, "application/pdf")}
        )
        dispute = await self._call("GET", f"/disputes/{external_id}")
        body = {
            "amount": dispute["amount"],
            "summary": reply.text,
            EVIDENCE.get(reply.reason, "explanation_letter"): [document["id"]],
            "action": "submit",
        }
        await self._call("PATCH", f"/disputes/{external_id}/contest", json=body)

    async def accept(self, external_id: str) -> None:
        await self._call("POST", f"/disputes/{external_id}/accept")


def signed(secret: str, body: bytes, signature: str) -> bool:
    return hmac.compare_digest(hmac.new(secret.encode(), body, hashlib.sha256).hexdigest(), signature)
