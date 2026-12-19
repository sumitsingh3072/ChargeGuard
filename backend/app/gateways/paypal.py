"""PayPal disputes, sandbox only. https://developer.paypal.com/docs/api/customer-disputes/v1"""

import json
from datetime import UTC, datetime, timedelta
from urllib.parse import unquote

from app.gateways.base import Case, GatewayError, Reply, call, client
from app.money import to_minor
from app.playbook import reason_from

BASE = "https://api-m.sandbox.paypal.com"
EVENTS = ["CUSTOMER.DISPUTE.CREATED", "CUSTOMER.DISPUTE.UPDATED", "CUSTOMER.DISPUTE.RESOLVED"]
# A payout can go to either side, so anything else is shown as "Closed".
OUTCOMES = {"RESOLVED_SELLER_FAVOUR": "Won", "CANCELED_BY_BUYER": "Won", "RESOLVED_BUYER_FAVOUR": "Lost"}


def _time(text: str | None) -> datetime | None:
    return datetime.fromisoformat(text) if text else None


class PayPal:
    name = "PayPal"
    limit_mb = 10
    most_text = 2000

    def __init__(self, keys: dict):
        self._keys = (keys["client_id"], keys["secret"])
        self._token = ""

    async def _call(self, method: str, path: str, **options) -> dict:
        async with client(base_url=BASE) as http:
            if not self._token:
                answer = await call(http, self.name, "POST", "/v1/oauth2/token", auth=self._keys, data={"grant_type": "client_credentials"})
                self._token = answer["access_token"]
            return await call(http, self.name, method, path, headers={"Authorization": f"Bearer {self._token}"}, **options)

    async def check(self) -> None:
        await self._call("GET", "/v1/customer/disputes", params={"page_size": 1})

    async def list_open(self) -> list[str]:
        found: list[str] = []
        since = (datetime.now(UTC) - timedelta(days=170)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
        params = {"page_size": 50, "start_time": since}
        for _ in range(10):
            page = await self._call("GET", "/v1/customer/disputes", params=params)
            found += [d["dispute_id"] for d in page.get("items", []) if d.get("status") != "RESOLVED"]
            following = next((x["href"] for x in page.get("links", []) if x.get("rel") == "next"), None)
            token = following and dict(p.split("=", 1) for p in following.split("?", 1)[-1].split("&") if "=" in p).get("next_page_token")
            if not token:
                break
            params = {"page_size": 50, "next_page_token": unquote(token)}
        return found

    async def _raw(self, external_id: str) -> dict:
        return await self._call("GET", f"/v1/customer/disputes/{external_id}")

    @staticmethod
    def _can(d: dict) -> set[str]:
        """What PayPal allows right now. It lists this as links on the dispute."""
        names = {str(x.get("rel", "")).replace("-", "_") for x in d.get("links", [])}
        return names | {str(x.get("href", "")).rsplit("/", 1)[-1].replace("-", "_") for x in d.get("links", [])}

    async def fetch(self, external_id: str) -> Case:
        d = await self._raw(external_id)
        sale = (d.get("disputed_transactions") or [{}])[0]
        buyer = sale.get("buyer") or {}
        said = next((m.get("content") for m in d.get("messages", []) if m.get("posted_by") == "BUYER" and m.get("content")), None)
        status = d.get("status")
        stage = (
            "closed"
            if status == "RESOLVED"
            else "open"
            if status == "WAITING_FOR_SELLER_RESPONSE" or (status == "OPEN" and "provide_evidence" in self._can(d))
            else "bank"
        )
        money = d["dispute_amount"]
        return Case(
            external_id=d["dispute_id"],
            number=sale.get("invoice_number") or sale.get("seller_transaction_id") or d["dispute_id"],
            customer=buyer.get("name") or "Customer",
            email=buyer.get("email"),
            reason=reason_from(d.get("reason", "")),
            claim=said or (d.get("reason") or "").replace("_", " ").capitalize() or "No message from the customer",
            amount=to_minor(money["value"], money["currency_code"]),
            currency=money["currency_code"],
            stage=stage,
            outcome=OUTCOMES.get((d.get("dispute_outcome") or {}).get("outcome_code"), "Closed") if stage == "closed" else None,
            opened_at=_time(d["create_time"]),
            reply_by=_time(d.get("seller_response_due_date")),
            payment={
                "Payment": sale.get("seller_transaction_id"),
                "Paid with": "PayPal",
                "Paid on": (sale.get("create_time") or "")[:10] or None,
            },
            again=d.get("dispute_life_cycle_stage") in ("PRE_ARBITRATION", "ARBITRATION"),
        )

    async def send(self, external_id: str, reply: Reply) -> None:
        can = self._can(await self._raw(external_id))
        step = "provide-evidence" if "provide_evidence" in can else "appeal" if "appeal" in can else None
        if not step:
            raise GatewayError("PayPal isn’t taking a reply on this case right now.", refused=True)
        evidence: dict = {"evidence_type": "OTHER", "notes": reply.text}
        if reply.reason in ("Item not received", "Not authorised") and reply.tracking:
            carrier = {"carrier_name": "OTHER", "carrier_name_other": reply.courier or "Courier", "tracking_number": reply.tracking}
            evidence = {"evidence_type": "PROOF_OF_FULFILLMENT", "evidence_info": {"tracking_info": [carrier]}, "notes": reply.text}
        form = {
            "input": (None, json.dumps({"evidences": [evidence]}), "application/json"),
            "evidence-file": ("reply.pdf", reply.packet, "application/pdf"),
        }
        await self._call("POST", f"/v1/customer/disputes/{external_id}/{step}", files=form)

    async def accept(self, external_id: str) -> None:
        await self._call("POST", f"/v1/customer/disputes/{external_id}/accept-claim", json={"note": "Full refund to the customer."})

    async def add_webhook(self, url: str) -> str:
        """Asks PayPal to call us when a dispute changes. Returns its id, which is needed to check each call."""
        for hook in (await self._call("GET", "/v1/notifications/webhooks")).get("webhooks", []):
            if hook["url"] == url:
                return hook["id"]
        return (await self._call("POST", "/v1/notifications/webhooks", json={"url": url, "event_types": [{"name": e} for e in EVENTS]}))[
            "id"
        ]

    async def remove_webhook(self, webhook_id: str) -> None:
        await self._call("DELETE", f"/v1/notifications/webhooks/{webhook_id}")

    async def signed(self, webhook_id: str, headers, body: bytes) -> bool:
        """PayPal checks its own signature. The event goes back exactly as it came, because any change breaks the check."""
        fields = {
            "auth_algo": headers.get("paypal-auth-algo"), "cert_url": headers.get("paypal-cert-url"), "transmission_id": headers.get("paypal-transmission-id"),
            "transmission_sig": headers.get("paypal-transmission-sig"), "transmission_time": headers.get("paypal-transmission-time"), "webhook_id": webhook_id,
        }  # fmt: skip
        if not all(fields.values()):
            return False
        content = json.dumps(fields)[:-1].encode() + b', "webhook_event": ' + body + b"}"
        async with client(base_url=BASE) as http:
            answer = await call(http, self.name, "POST", "/v1/oauth2/token", auth=self._keys, data={"grant_type": "client_credentials"})
            headers = {"Authorization": f"Bearer {answer['access_token']}", "Content-Type": "application/json"}
            result = await call(http, self.name, "POST", "/v1/notifications/verify-webhook-signature", headers=headers, content=content)
        return result.get("verification_status") == "SUCCESS"
