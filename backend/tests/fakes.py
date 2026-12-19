"""Stand-ins for the gateways. They answer with the fields the official docs describe, so no real account is needed."""

import base64
import json
import time
import uuid

import httpx


class FakeRazorpay:
    key = "good-secret-1234"

    def __init__(self):
        self.calls: list[tuple[str, str]] = []
        self.contested: dict = {}
        self.down = False
        self.refuse = ""
        self.disputes = {"disp_1": self.dispute("disp_1")}

    @staticmethod
    def dispute(id, **changes):
        now = int(time.time())
        return {
            "id": id, "entity": "dispute", "payment_id": "pay_1", "amount": 429900, "currency": "INR", "amount_deducted": 0,
            "reason_code": "goods_or_services_not_received_or_partially_received", "reason_description": "Goods or services not received",
            "respond_by": now + 5 * 86400, "status": "open", "phase": "chargeback", "created_at": now - 3600, **changes,
        }  # fmt: skip

    def __call__(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path.removeprefix("/v1")
        self.calls.append((request.method, path))
        if self.down:
            return httpx.Response(502)
        if base64.b64decode(request.headers["authorization"][6:]).decode().split(":")[1] != self.key:
            return httpx.Response(401, json={"error": {"description": "Authentication failed"}})
        parts = path.strip("/").split("/")
        if path == "/disputes":
            return httpx.Response(200, json={"count": len(self.disputes), "items": list(self.disputes.values())})
        if parts[0] == "payments":
            return httpx.Response(
                200,
                json={
                    "id": "pay_1",
                    "method": "upi",
                    "email": "ananya@example.com",
                    "contact": "+919876543210",
                    "notes": {"order_number": "1048"},
                    "created_at": int(time.time()) - 900_000,
                    "acquirer_data": {"rrn": "412345678901"},
                },
            )
        if path == "/documents":
            assert b"dispute_evidence" in request.content and b"%PDF-" in request.content
            return httpx.Response(200, json={"id": "doc_1", "purpose": "dispute_evidence"})
        d = self.disputes.get(parts[1])
        if not d:
            return httpx.Response(400, json={"error": {"description": "The id provided does not exist"}})
        if parts[-1] == "contest":
            if self.refuse:
                return httpx.Response(400, json={"error": {"description": self.refuse}})
            self.contested = json.loads(request.content)
            d["status"] = "under_review"
        if parts[-1] == "accept":
            d["status"] = "lost"
        return httpx.Response(200, json=d)


class FakePayPal:
    def __init__(self):
        self.calls: list[tuple[str, str]] = []
        self.sent = b""
        self.verified_with = b""
        self.genuine = True
        self.disputes = {"PP-D-1": self.dispute("PP-D-1")}

    @staticmethod
    def dispute(id, **changes):
        base = f"https://api-m.sandbox.paypal.com/v1/customer/disputes/{id}"
        return {
            "dispute_id": id, "create_time": "2026-12-10T08:00:00.000Z", "reason": "MERCHANDISE_OR_SERVICE_NOT_RECEIVED", "status": "WAITING_FOR_SELLER_RESPONSE",
            "dispute_amount": {"currency_code": "USD", "value": "128.00"}, "dispute_life_cycle_stage": "CHARGEBACK", "seller_response_due_date": "2030-01-02T08:00:00.000Z",
            "disputed_transactions": [{"seller_transaction_id": "TX1", "invoice_number": "1039", "create_time": "2026-12-01T08:00:00.000Z", "buyer": {"name": "Marcus Webb", "email": "marcus@example.com"}}],
            "messages": [{"posted_by": "BUYER", "content": "Where is my lamp?"}],
            "links": [{"rel": "provide_evidence", "href": f"{base}/provide-evidence", "method": "POST"}, {"rel": "self", "href": base, "method": "GET"}], **changes,
        }  # fmt: skip

    def __call__(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path
        self.calls.append((request.method, path))
        if path == "/v1/oauth2/token":
            return httpx.Response(200, json={"access_token": "tok"}) if "Basic" in request.headers["authorization"] else httpx.Response(401)
        assert request.headers["authorization"] == "Bearer tok"
        if path == "/v1/notifications/webhooks":
            return httpx.Response(200, json={"webhooks": []} if request.method == "GET" else {"id": "WH-1"})
        if path == "/v1/notifications/verify-webhook-signature":
            self.verified_with = request.content
            return httpx.Response(200, json={"verification_status": "SUCCESS" if self.genuine else "FAILURE"})
        if path == "/v1/customer/disputes":
            return httpx.Response(200, json={"items": list(self.disputes.values()), "links": []})
        id, *step = path.removeprefix("/v1/customer/disputes/").split("/")
        if step == ["provide-evidence"]:
            self.sent = request.content
            self.disputes[id] |= {"status": "UNDER_REVIEW", "links": []}
        if step == ["accept-claim"]:
            self.disputes[id] |= {"status": "RESOLVED", "dispute_outcome": {"outcome_code": "RESOLVED_BUYER_FAVOUR"}}
        return httpx.Response(200, json=self.disputes[id])


class FakeSupabase:
    """Supabase Auth with the email check turned on. Codes land in `inbox` instead of an email."""

    def __init__(self):
        self.people: dict[str, dict] = {}
        self.inbox: dict[str, tuple[str, str]] = {}
        self.down = False

    def _send(self, email: str, kind: str) -> None:
        self.inbox[email] = (kind, f"{100_000 + len(self.people) * 7 + (kind == 'recovery')}")

    def __call__(self, request: httpx.Request) -> httpx.Response:
        if self.down:
            return httpx.Response(503)
        assert request.headers["apikey"] == "test-anon"
        path = request.url.path.removeprefix("/auth/v1/")
        body = json.loads(request.content or b"{}")
        email = body.get("email", "")
        person = self.people.get(email)

        def refuse(code, status=400):
            return httpx.Response(status, json={"code": status, "error_code": code, "msg": code})

        def signed_in(p):
            user = {"id": p["id"], "email": p["email"], "user_metadata": {"name": p["name"]}}
            return httpx.Response(200, json={"access_token": f"token-{p['email']}", "user": user})

        if path == "signup":
            if not person:
                person = self.people[email] = {
                    "id": str(uuid.uuid4()),
                    "email": email,
                    "password": body["password"],
                    "name": body["data"]["name"],
                    "confirmed": False,
                }
            if not person["confirmed"]:
                self._send(email, "signup")
            return httpx.Response(200, json={"id": str(uuid.uuid4()), "email": email})
        if path == "token":
            if not person or person["password"] != body["password"]:
                return refuse("invalid_credentials")
            return signed_in(person) if person["confirmed"] else refuse("email_not_confirmed")
        if path == "verify":
            if self.inbox.get(email) != (body["type"], body["token"]):
                return refuse("otp_expired", 403)
            del self.inbox[email]
            person["confirmed"] = True
            return signed_in(person)
        if path in ("resend", "recover"):
            if person:
                self._send(email, "signup" if path == "resend" else "recovery")
            return httpx.Response(200, json={})
        if path == "user":
            person = self.people[request.headers["authorization"].removeprefix("Bearer token-")]
            if body["password"] == person["password"]:
                return refuse("same_password", 422)
            person["password"] = body["password"]
            return httpx.Response(200, json={"id": person["id"]})
        return httpx.Response(204)


class FakeGemini:
    def __init__(self):
        self.asked: list[dict] = []
        self.status = 200
        self.finished = "completed"
        self.draft = {"reply": "The order was delivered.", "quotes": [], "missing": []}

    def __call__(self, request: httpx.Request) -> httpx.Response:
        assert request.headers["x-goog-api-key"] == "test-gemini"
        self.asked.append(json.loads(request.content))
        if self.status != 200:
            return httpx.Response(self.status, json={"error": {"message": "no"}})
        steps = [{"type": "thought"}, {"type": "model_output", "content": [{"type": "text", "text": json.dumps(self.draft)}]}]
        return httpx.Response(200, json={"status": self.finished, "steps": steps})
