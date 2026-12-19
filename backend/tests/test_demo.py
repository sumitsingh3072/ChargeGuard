from app import db
from tests.conftest import browser
from tests.helpers import act, case, read, run_jobs, skip_wait

OPEN = {"stage": "open", "with": ["counts", "totals"]}


async def test_dashboard_in_one_call(demo):
    a = await read(demo, me={"with": ["connected", "open_count"]}, disputes=OPEN, results={"months": 6})
    assert a["me"]["store"] == "Tamarind Home" and a["me"]["demo"] and a["me"]["open_count"] == 9
    assert a["me"]["connected"] == ["PayPal", "Razorpay", "Shopify", "Stripe", "WhatsApp"]
    assert a["disputes"]["counts"] == {"open": 9, "bank": 2, "closed": 3}
    assert a["disputes"]["items"][0]["order"] == "1048"
    assert set(a["disputes"]["totals"]) == {"INR", "USD"}
    assert len(a["results"]) == 6 and a["results"][0]["won"] + a["results"][1]["won"] == 7
    assert "draft" not in a["disputes"]["items"][0]


async def test_only_named_blocks_and_known_names(demo):
    assert set(await read(demo, settings={})) == {"settings"}
    assert (await demo.post("/v1/read", json={"secrets": {}})).status_code == 422
    assert (await demo.post("/v1/read", json={"me": {"with": ["passwords"]}})).status_code == 422
    assert (await demo.post("/v1/read", json={})).status_code == 422
    assert (await demo.post("/v1/read", json={"disputes": {"limit": 51}})).status_code == 422


async def test_one_failed_block_leaves_the_rest(demo):
    a = await read(demo, dispute={"id": "dsp_nope"}, settings={})
    assert a["dispute"]["error"]["code"] == "not_found" and a["settings"]["profile"]["store"] == "Tamarind Home"


async def test_search(demo):
    for words, n in (("ananya", 1), ("#1048", 1), ("%", 0), ("not received", 5)):
        assert len((await read(demo, disputes={"search": words, "limit": 8}))["disputes"]["items"]) == n, words


async def test_every_exhibit_opens(demo):
    kinds = set()
    for d in (await read(demo, disputes={}))["disputes"]["items"]:
        for p in (await read(demo, dispute={"id": d["id"], "with": ["proof"]}))["dispute"]["proof"]:
            kinds.add((await read(demo, proof_item={"id": p["id"]}))["proof_item"]["kind"])
    assert kinds == {"record", "tracking", "photo_sample", "policy", "messages"}


async def test_send_then_undo(demo):
    d = await case(demo, "1048")
    a = (await act(demo, "send_reply", dispute=d["id"], text="Delivered.", version=d["version"], read={"disputes": OPEN})).json()
    assert a["status"] == "scheduled" and a["disputes"]["counts"] == {"open": 8, "bank": 3, "closed": 3}
    assert (await case(demo, "1048"))["working"] == "send"
    assert (await act(demo, "undo", action=a["action"])).json()["status"] == "undone"
    back = await case(demo, "1048")
    assert (back["stage"], back["working"], back["draft"]) == ("open", None, "Delivered.")  # Undo keeps what the owner wrote.
    await run_jobs()
    assert (await case(demo, "1048"))["stage"] == "open"


async def test_send_goes_out_after_the_wait(demo):
    d = await case(demo, "1048")
    a = (await act(demo, "send_reply", dispute=d["id"], text="Delivered.", version=d["version"])).json()
    await run_jobs()
    sent = await case(demo, "1048", "history", "packet")
    assert (sent["stage"], sent["working"], sent["history"][0]["text"]) == ("bank", None, "Reply delivered to Razorpay")
    assert (await act(demo, "undo", action=a["action"])).json()["status"] == "too_late"
    # The bank's copy must not follow later edits.
    await act(demo, "save_policies", policies=[{"id": "shipping", "text": "New words"}])
    packet = (await case(demo, "1048", "packet"))["packet"]
    assert packet == sent["packet"] and "New words" not in str(packet)


async def test_undo_stops_working_when_time_is_up(demo):
    d = await case(demo, "1048")
    a = (await act(demo, "send_reply", dispute=d["id"], text="x", version=d["version"])).json()
    await skip_wait()
    assert (await act(demo, "undo", action=a["action"])).json()["status"] == "too_late"


async def test_stale_version_is_refused(demo):
    d = await case(demo, "1048")
    for type, extra in (("send_reply", {"text": "x"}), ("accept_loss", {})):
        r = await act(demo, type, dispute=d["id"], version=d["version"] - 1, **extra)
        assert r.status_code == 409 and r.json()["error"]["code"] == "changed"
    # Typing in the box doesn't count as a change.
    await act(demo, "save_draft", dispute=d["id"], text="Edited")
    assert (await act(demo, "send_reply", dispute=d["id"], text="Edited", version=d["version"])).status_code == 200


async def test_repeated_click_runs_once(demo):
    d = await case(demo, "1048")
    first, second = [(await act(demo, "send_reply", key="k1", dispute=d["id"], text="x", version=d["version"])).json() for _ in range(2)]
    assert first == second
    async with db.connect() as conn:
        assert await conn.fetchval("select count(*) from submissions") == 1


async def test_large_file_is_blocked_then_fixed(demo):
    d = await case(demo, "1051")
    r = (await act(demo, "send_reply", dispute=d["id"], text="x", version=d["version"])).json()
    assert (r["status"], r["reason"], r["limit_mb"]) == ("blocked", "file_too_large", 4)
    d = await case(demo, "1051")
    assert d["flag"] == "failed" and d["stage"] == "open"
    assert (await act(demo, "send_reply", dispute=d["id"], text="x", version=d["version"])).json()["error"]["code"] == "not_ready"
    assert (await act(demo, "shrink_files", dispute=d["id"])).json()["size"] == 1_200_000
    d = await case(demo, "1051")
    assert d["flag"] is None
    assert (await act(demo, "send_reply", dispute=d["id"], text="x", version=d["version"])).json()["status"] == "scheduled"


async def test_accept_counts_as_lost(demo):
    before = (await read(demo, results={"months": 1}))["results"][0]["lost"]
    d = await case(demo, "1039")
    a = (await act(demo, "accept_loss", dispute=d["id"], version=d["version"], read={"results": {"months": 1}})).json()
    assert a["results"][0]["lost"] == before + 1
    await act(demo, "undo", action=a["action"])
    back = await case(demo, "1039")
    assert (back["stage"], back["outcome"]) == ("open", None)


async def test_mark_sent(demo):
    d = await case(demo, "1048")
    a = (await act(demo, "mark_sent", dispute=d["id"])).json()
    assert a["status"] == "done" and (await case(demo, "1048"))["stage"] == "bank"
    assert (await act(demo, "undo", action=a["action"])).json()["status"] == "undone"


async def test_reason_then_reply(demo):
    d = await case(demo, "1063")
    assert len(d["reasons"]) == 6 and not d["proof"]
    assert (await act(demo, "set_reason", dispute=d["id"], reason="Item not received")).json()["status"] == "done"
    d = await case(demo, "1063")
    assert d["flag"] is None and d["reasons"] is None and d["proof_found"] == 3 and d["draft"]


async def test_no_store_asks_for_the_order(owner):
    for service, keys in (("Razorpay", {"key_id": "rzp_test_demo1234", "key_secret": "demo-secret-1234"}),):
        assert (await act(owner, "connect", service=service, keys=keys)).json()["sample"]
    await act(owner, "finish_setup")
    d = await case(owner, "1048")
    assert d["flag"] == "order" and not d["draft"]
    late = await act(owner, "add_order", dispute=d["id"], item="a lamp", date="2999-01-01")
    assert late.json()["error"]["fields"] == {"date": "This is after the dispute was opened"}
    await act(owner, "add_order", dispute=d["id"], item="a brass lamp", date="2026-10-01", courier="Delhivery", tracking="AWB123")
    d = await case(owner, "1048")
    assert d["flag"] is None and "a brass lamp on 1 October" in d["draft"] and "AWB123" in d["draft"]
    # Connecting a store fills in the cases that still wait.
    await act(owner, "connect", service="Shopify", keys={"store": "tamarind-home.myshopify.com"})
    assert (await case(owner, "1057"))["flag"] is None and "AWB123" in (await case(owner, "1048"))["draft"]


async def test_activity_pages_and_filters(demo):
    seen, after = [], None
    while True:
        page = (await read(demo, activity={"limit": 10, **({"after": after} if after else {})}))["activity"]
        seen += page["items"]
        after = page["after"]
        if not after:
            break
    assert len({x["id"] for x in seen}) == len(seen) > 30
    assert [x["at"] for x in seen] == sorted((x["at"] for x in seen), reverse=True)
    kinds = {x["kind"] for x in (await read(demo, activity={"kinds": ["won", "lost"]}))["activity"]["items"]}
    assert kinds == {"won", "lost"}


async def test_policies_hold_back_text(demo):
    a = (await read(demo, policies={"open": "first"}))["policies"]
    assert a[0]["uses"] == 2 and "text" in a[0] and "text" not in a[1]


async def test_settings_and_reset(demo):
    await act(demo, "save_settings", profile={"store": "Tamarind Living"}, alerts={"one_day": False})
    s = (await read(demo, settings={}))["settings"]
    assert s["profile"]["store"] == "Tamarind Living" and s["alerts"]["one_day"] is False and s["alerts"]["opened"]
    assert (await act(demo, "save_settings", alerts={"whatsapp": False, "email": False})).status_code == 422
    await act(demo, "reset_demo", key="r1")
    s = (await read(demo, settings={}))["settings"]
    assert s["profile"]["store"] == "Tamarind Home" and s["alerts"]["one_day"]


async def test_demo_refuses_real_keys(demo, razorpay):
    r = await act(demo, "connect", service="Razorpay", keys={"key_id": "rzp_test_realone1", "key_secret": razorpay.key})
    assert r.status_code == 422 and not razorpay.calls


async def test_stores_are_kept_apart(demo):
    d = await case(demo, "1048")
    proof = d["proof"][0]["id"]
    async with browser() as other:
        await other.post("/v1/auth", json={"type": "open_demo"})
        a = await read(other, dispute={"id": d["id"], "with": ["packet"]}, proof_item={"id": proof})
        assert a["dispute"]["error"]["code"] == a["proof_item"]["error"]["code"] == "not_found"
        for type, extra in (
            ("send_reply", {"text": "x", "version": 1}),
            ("accept_loss", {"version": 1}),
            ("save_draft", {"text": "x"}),
            ("mark_sent", {}),
            ("shrink_files", {}),
        ):
            assert (await act(other, type, dispute=d["id"], **extra)).status_code == 404, type
        sent = (await act(demo, "send_reply", dispute=d["id"], text="x", version=d["version"])).json()
        assert (await act(other, "undo", action=sent["action"])).status_code == 404
