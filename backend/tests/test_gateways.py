import hashlib
import hmac
import json
import time

import pytest

from app import db, jobs
from tests.helpers import act, case, read, run_jobs

RAZORPAY = {"key_id": "rzp_test_mine12345", "key_secret": "good-secret-1234"}
PAYPAL = {"client_id": "AY-sandbox-client", "secret": "EK-sandbox-secret"}


async def set_up(c, service, keys):
    await act(c, "save_policies", policies=[{"id": "shipping", "text": "Orders leave within 2 working days."}])
    sheet = b"Order number,Date,Customer,Email,Amount,Courier,Tracking number\n1048,2026-12-01,Ananya Rao,ananya@example.com,4299,Delhivery,AWB123\n1039,2026-12-01,Marcus Webb,marcus@example.com,128.00,FedEx,FX99\n"
    up = (await c.post("/v1/files", data={"purpose": "orders"}, files={"file": ("orders.csv", sheet)})).json()
    assert up["ok"] and up["orders"] == 2
    assert (await act(c, "connect", service="Spreadsheet", file=up["file"])).json()["orders"] == 2
    answer = (await act(c, "connect", service=service, keys=keys)).json()
    assert answer["status"] == "connected" and not answer["sample"], answer
    assert (await act(c, "finish_setup")).json()["status"] == "working"
    await run_jobs()


@pytest.fixture(params=["Razorpay", "PayPal"])
def gateway(request, monkeypatch):
    """The same tests run against both gateways."""
    name = request.param
    fake = request.getfixturevalue(name.lower())
    return (name, fake, *((RAZORPAY, "1048", "disp_1") if name == "Razorpay" else (PAYPAL, "1039", "PP-D-1")))


async def test_import_and_reply(owner, gateway):
    name, fake, keys, number, id = gateway
    await set_up(owner, name, keys)
    d = await case(owner, number)
    assert (d["reason"], d["gateway"], d["stage"], d["flag"]) == ("Item not received", name, "open", None)
    assert {p["name"]: p["found"] for p in d["proof"]} == {"Order record": True, "Tracking number": True, "Shipping policy": True}
    assert number in d["draft"] and "tracking number" in d["draft"]
    await act(owner, "send_reply", dispute=d["id"], text=d["draft"], version=d["version"])
    await run_jobs()
    d = await case(owner, number)
    assert (d["stage"], d["working"], d["flag"]) == ("bank", None, None)
    if name == "Razorpay":
        assert (
            fake.contested["action"] == "submit"
            and fake.contested["shipping_proof"] == ["doc_1"]
            and fake.contested["summary"] == d["draft"]
        )
    else:
        assert b"PROOF_OF_FULFILLMENT" in fake.sent and b'"tracking_number": "FX99"' in fake.sent and b"%PDF-" in fake.sent


async def test_accept(owner, gateway):
    name, fake, keys, number, id = gateway
    await set_up(owner, name, keys)
    d = await case(owner, number)
    await act(owner, "accept_loss", dispute=d["id"], version=d["version"])
    assert not any("accept" in path for _, path in fake.calls), "nothing leaves before undo ends"
    await run_jobs()
    assert any("accept" in path for _, path in fake.calls)
    assert (await case(owner, number))["outcome"] == "Lost"


async def test_decision_arrives(owner, gateway):
    name, fake, keys, number, id = gateway
    await set_up(owner, name, keys)
    fake.disputes[id] |= (
        {"status": "won"} if name == "Razorpay" else {"status": "RESOLVED", "dispute_outcome": {"outcome_code": "RESOLVED_SELLER_FAVOUR"}}
    )
    await hourly(owner)
    d = await case(owner, number)
    assert (d["stage"], d["outcome"], d["history"][0]["text"]) == ("closed", "Won", "Decided in your favour")


async def test_asked_for_more(owner, gateway):
    name, fake, keys, number, id = gateway
    await set_up(owner, name, keys)
    d = await case(owner, number)
    await act(owner, "send_reply", dispute=d["id"], text="x", version=d["version"])
    await run_jobs()
    fake.disputes[id] = fake.dispute(id)
    await hourly(owner)
    d = await case(owner, number)
    assert (d["stage"], d["flag"]) == ("open", "more")


async def test_wrong_key(owner, razorpay):
    r = await act(owner, "connect", service="Razorpay", keys={**RAZORPAY, "key_secret": "wrong-secret"})
    assert r.status_code == 422 and "key_secret" in r.json()["error"]["fields"]
    r = await act(owner, "connect", service="Razorpay", keys={**RAZORPAY, "key_id": "rzp_live_12345678"})
    assert "test key" in r.json()["error"]["fields"]["key_id"]
    assert (await read(owner, connections={}))["connections"] == []


async def test_not_built_yet(owner):
    r = await act(owner, "connect", service="Stripe", keys={"key": "rk_test_something"})
    assert r.json()["error"]["code"] == "coming_soon"


async def test_refused_reply_comes_back(owner, razorpay):
    await set_up(owner, "Razorpay", RAZORPAY)
    d = await case(owner, "1048")
    razorpay.refuse = "Dispute cannot be contested"
    await act(owner, "send_reply", dispute=d["id"], text="x", version=d["version"])
    await run_jobs()
    d = await case(owner, "1048")
    assert (d["stage"], d["flag"], d["working"]) == ("open", "failed", None)
    assert d["note"] == "Dispute cannot be contested Nothing was sent."
    await act(owner, "shrink_files", dispute=d["id"])
    razorpay.refuse = ""
    d = await case(owner, "1048")
    await act(owner, "send_reply", dispute=d["id"], text="x", version=d["version"])
    await run_jobs()
    assert (await case(owner, "1048"))["stage"] == "bank"


async def test_outage_is_retried_then_handed_back(owner, razorpay):
    await set_up(owner, "Razorpay", RAZORPAY)
    d = await case(owner, "1048")
    await act(owner, "send_reply", dispute=d["id"], text="x", version=d["version"])
    razorpay.down = True
    await run_jobs()
    assert (await case(owner, "1048"))["working"] == "send"
    razorpay.down = False
    await run_jobs()
    assert (await case(owner, "1048"))["working"] is None and razorpay.contested
    # Never comes back: the owner gets the case again.
    razorpay.disputes["disp_1"] = razorpay.dispute("disp_1")
    await hourly(owner)
    d = await case(owner, "1048")
    await act(owner, "send_reply", dispute=d["id"], text="x", version=d["version"])
    razorpay.down = True
    for _ in range(len(jobs.WAITS) + 1):
        await run_jobs()
    d = await case(owner, "1048")
    assert (d["stage"], d["flag"]) == ("open", "failed") and "trouble" in d["note"]


async def test_crash_after_sending_does_not_send_twice(owner, razorpay, monkeypatch):
    await set_up(owner, "Razorpay", RAZORPAY)
    d = await case(owner, "1048")
    await act(owner, "send_reply", dispute=d["id"], text="x", version=d["version"])
    from app import replies

    real = replies.change

    async def crash(*a, **k):
        raise RuntimeError("power cut")

    monkeypatch.setattr(replies, "change", crash)
    await run_jobs()
    monkeypatch.setattr(replies, "change", real)
    await run_jobs()
    assert [p for _, p in razorpay.calls].count("/disputes/disp_1/contest") == 1
    assert (await case(owner, "1048"))["working"] is None


async def test_unknown_reason_and_missing_order(owner, razorpay):
    razorpay.disputes = {"disp_2": razorpay.dispute("disp_2", reason_code="other", reason_description="General")}
    await act(owner, "connect", service="Razorpay", keys=RAZORPAY)
    await act(owner, "finish_setup")
    await run_jobs()
    d = await case(owner, "1048")
    assert d["flag"] == "unclear"
    await act(owner, "set_reason", dispute=d["id"], reason="Not authorised")
    d = await case(owner, "1048")
    assert d["flag"] == "order"
    await act(owner, "add_order", dispute=d["id"], item="a lamp", date="2026-11-28")
    d = await case(owner, "1048")
    found = {p["name"]: p["found"] for p in d["proof"]}
    assert found == {"Order details": True, "Payment record": True, "Tracking history": False}


async def hourly(c):
    r = await c.post("/v1/jobs/run", headers={"Authorization": "Bearer test-job-secret"})
    assert r.status_code == 200, r.text
    return r.json()


async def connection(service):
    async with db.connect() as conn:
        return dict(await conn.fetchrow("select * from connections where service = $1", service))


async def test_razorpay_webhook(owner, razorpay):
    await set_up(owner, "Razorpay", RAZORPAY)
    hook = await connection("Razorpay")
    razorpay.disputes["disp_9"] = razorpay.dispute("disp_9", amount=99900)
    body = json.dumps({"event": "payment.dispute.created", "payload": {"dispute": {"entity": {"id": "disp_9"}}}}).encode()
    sign = hmac.new(hook["details"]["webhook_secret"].encode(), body, hashlib.sha256).hexdigest()
    url, headers = f"/v1/webhooks/razorpay/{hook['id']}", {"X-Razorpay-Signature": sign, "x-razorpay-event-id": "evt_1"}
    assert (await owner.post(url, content=body, headers={**headers, "X-Razorpay-Signature": "0" * 64})).status_code == 401
    assert (await owner.post(url, content=body + b" ", headers=headers)).status_code == 401
    assert (await owner.post(url, content=body, headers=headers)).json() == {"status": "saved"}
    assert (await owner.post(url, content=body, headers=headers)).json() == {"status": "seen"}
    await run_jobs()
    assert 99900 in [d["amount"] for d in (await read(owner, disputes={}))["disputes"]["items"]]


async def test_paypal_webhook(owner, paypal):
    await set_up(owner, "PayPal", PAYPAL)
    hook = await connection("PayPal")
    assert hook["details"]["webhook_id"] == "WH-1"
    paypal.disputes["PP-D-1"] |= {"status": "RESOLVED", "dispute_outcome": {"outcome_code": "RESOLVED_BUYER_FAVOUR"}}
    body = b'{"id":"WH-EV-1",  "event_type":"CUSTOMER.DISPUTE.RESOLVED","resource":{"dispute_id":"PP-D-1"}}'
    headers = {f"paypal-{k}": "x" for k in ("auth-algo", "cert-url", "transmission-id", "transmission-sig", "transmission-time")}
    url = f"/v1/webhooks/paypal/{hook['id']}"
    assert (await owner.post(url, content=body)).status_code == 401
    paypal.genuine = False
    assert (await owner.post(url, content=body, headers=headers)).status_code == 401
    paypal.genuine = True
    assert (await owner.post(url, content=body, headers=headers)).json()["status"] == "saved"
    assert body in paypal.verified_with, "the event must go back byte for byte"
    await run_jobs()
    assert (await case(owner, "1039"))["outcome"] == "Lost"


async def test_hourly_needs_the_secret(demo):
    assert (await demo.post("/v1/jobs/run")).status_code == 401
    assert (await demo.post("/v1/jobs/run", headers={"Authorization": "Bearer wrong"})).status_code == 401


async def test_hourly_reminds_once_and_cleans_up(owner, razorpay):
    await set_up(owner, "Razorpay", RAZORPAY)
    async with db.connect() as conn:
        await conn.execute("update disputes set reply_by = now() + interval '2 days'")
    assert [(await hourly(owner))["reminders"] for _ in range(2)] == [1, 0]
    razorpay.disputes["disp_1"]["respond_by"] = int(time.time()) + 3600
    await hourly(owner)
    assert (await hourly(owner))["reminders"] == 1
    await owner.post("/v1/auth", json={"type": "open_demo"})
    async with db.connect() as conn:
        await conn.execute("update stores set expires_at = now() - interval '1 minute' where demo")
    assert (await hourly(owner))["demo_stores_removed"] == 1


async def test_disconnect_forgets_the_keys(owner, paypal):
    await set_up(owner, "PayPal", PAYPAL)
    d = await case(owner, "1039")
    await act(owner, "disconnect", service="PayPal")
    await run_jobs()
    assert ("DELETE", "/v1/notifications/webhooks/WH-1") in paypal.calls
    await act(owner, "send_reply", dispute=d["id"], text="x", version=d["version"])
    await run_jobs()
    assert "isn’t connected" in (await case(owner, "1039"))["note"]
