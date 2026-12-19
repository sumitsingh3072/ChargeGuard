import json

from app import db
from app.config import settings
from tests.conftest import browser, join
from tests.helpers import act, read


async def post(c, type, **fields):
    return await c.post("/v1/auth", json={"type": type, **fields})


async def test_sign_up_to_first_dispute(accounts):
    async with browser() as c:
        a = (await post(c, "sign_up", name="Asha", email="Asha@Example.com", password="long-enough-1")).json()
        assert a == {"status": "check_email"}
        assert (await c.post("/v1/read", json={"me": {}})).status_code == 401, "nothing opens until the email is confirmed"
        async with db.connect() as conn:
            assert await conn.fetchval("select count(*) from stores") == 0
        assert (await post(c, "confirm_email", email="asha@example.com", code="999999")).status_code == 410
        code = accounts.inbox["asha@example.com"][1]
        assert (await post(c, "confirm_email", email="asha@example.com", code=code)).json()["next"] == "/setup"
        assert (await post(c, "confirm_email", email="asha@example.com", code=code)).status_code == 410, "codes work once"
        a = await read(c, me={"with": ["connected"]}, policies={"open": "all"}, settings={})
        assert a["me"]["name"] == "Asha" and a["settings"]["profile"]["email"] == "asha@example.com"
        assert a["me"]["setup_done"] is False and a["me"]["connected"] == [] and not a["policies"][0]["text"]
        await act(c, "connect", service="PayPal", keys={"client_id": "demo-client-1234", "secret": "demo-secret-1234"})
        await act(c, "connect", service="Shopify", keys={"store": "tamarind-home.myshopify.com"})
        texts = (await act(c, "copy_policies", service="Shopify")).json()["texts"]
        await act(c, "save_policies", policies=texts)
        await act(c, "finish_setup")
        d = (await read(c, disputes={"stage": "open"}))["disputes"]["items"]
        assert {x["gateway"] for x in d} == {"PayPal"} and len(d) == 2


async def test_log_in_and_out(owner):
    async with browser() as c:
        assert (await post(c, "log_in", email="owner@example.com", password="wrong-one")).status_code == 401
        assert (await post(c, "log_in", email="OWNER@example.com", password="long-enough-1")).json()["status"] == "signed_in"
        assert (await post(c, "log_out")).json()["status"] == "done"
        assert (await c.post("/v1/read", json={"me": {}})).status_code == 401


async def test_old_cookie_is_dead_after_log_out(owner):
    cookie = owner.cookies["cg_session"]
    await post(owner, "log_out")
    async with browser() as c:
        c.cookies.set("cg_session", cookie)
        assert (await c.post("/v1/read", json={"me": {}})).status_code == 401


async def test_someone_from_another_app_in_the_project(accounts):
    """One Supabase project can serve several apps, so a person may exist before they ever come here."""
    accounts.people["p@example.com"] = {
        "id": "6f0c9e9e-3a0e-4c52-9b70-0d7f1c1f2a10",
        "email": "p@example.com",
        "password": "from-proofed",
        "name": "",
        "confirmed": True,
    }
    async with browser() as c:
        for _ in range(2):
            assert (await post(c, "log_in", email="p@example.com", password="from-proofed")).json()["next"] == "/setup"
        assert (await read(c, me={}))["me"]["store"] == "p’s store"
    async with db.connect() as conn:
        assert await conn.fetchval("select count(*) from stores") == 1


async def test_unconfirmed_login_sends_a_code(accounts):
    async with browser() as c:
        await post(c, "sign_up", name="Asha", email="a@example.com", password="long-enough-1")
        accounts.inbox.clear()
        assert (await post(c, "log_in", email="a@example.com", password="long-enough-1")).json() == {"status": "check_email"}
        assert "a@example.com" in accounts.inbox and "cg_session" not in c.cookies


async def test_reset_ends_other_sessions(owner, accounts):
    async with browser() as c:
        await post(c, "ask_reset", email="owner@example.com")
        code = accounts.inbox["owner@example.com"][1]
        assert (await post(c, "confirm_email", email="owner@example.com", code=code)).status_code == 410, "a reset code only resets"
        new = {"email": "owner@example.com", "password": "a-new-password"}
        assert (await post(c, "set_password", code=code, **new)).json()["status"] == "signed_in"
        assert (await owner.post("/v1/read", json={"me": {}})).status_code == 401
        assert (await post(c, "log_in", email="owner@example.com", password="long-enough-1")).status_code == 401


async def test_nobody_can_find_out_who_has_an_account(owner):
    async with browser() as c:
        for type, extra in (("ask_reset", {}), ("resend_email", {}), ("sign_up", {"name": "X", "password": "long-enough-9"})):
            known, unknown = [(await post(c, type, email=e, **extra)).json() for e in ("owner@example.com", "nobody@example.com")]
            assert known == unknown == {"status": "check_email"}, type


async def test_demo_works_without_supabase(accounts, monkeypatch):
    monkeypatch.setattr(settings(), "supabase_url", "")
    async with browser() as c:
        r = await post(c, "log_in", email="a@example.com", password="long-enough-1")
        assert r.status_code == 503 and r.json()["error"]["code"] == "no_accounts"
        assert (await post(c, "open_demo")).json()["status"] == "signed_in"


async def test_supabase_down(owner, accounts):
    accounts.down = True
    async with browser() as c:
        assert (await post(c, "log_in", email="owner@example.com", password="long-enough-1")).status_code == 503
    assert (await owner.post("/v1/read", json={"me": {}})).status_code == 200, "people already in stay in"


async def test_guessing_is_limited(owner):
    async with browser() as c:
        codes = [(await post(c, "log_in", email="owner@example.com", password="wrong")).status_code for _ in range(12)]
    assert codes[:10] == [401] * 10 and codes[-1] == 429


async def test_other_sites_and_large_bodies_are_refused(demo):
    r = await demo.post("/v1/actions", json={"type": "reset_demo"}, headers={"Origin": "https://evil.example"})
    assert r.status_code == 403
    assert (await demo.post("/v1/read", content=b"x" * 6_000_000)).status_code == 413

    async def drip():
        for _ in range(80):
            yield b" " * 100_000

    assert (await demo.post("/v1/read", content=drip(), headers={"Content-Type": "application/json"})).status_code in (400, 413)


async def test_secrets_are_not_stored_readable(owner, razorpay):
    await act(owner, "connect", service="Razorpay", keys={"key_id": "rzp_test_mine12345", "key_secret": razorpay.key})
    async with db.connect() as conn:
        saved = bytes(await conn.fetchval("select secrets from connections"))
        assert razorpay.key.encode() not in saved
        assert owner.cookies["cg_session"] not in [r[0] for r in await conn.fetch("select token_hash from sessions")]
    assert razorpay.key not in json.dumps(await read(owner, connections={}))


async def test_two_owners_two_stores(owner, accounts):
    async with browser() as c:
        await join(c, accounts, "second@example.com")
        await act(c, "save_settings", profile={"store": "Second"})
        assert (await read(owner, settings={}))["settings"]["profile"]["store"] != "Second"
