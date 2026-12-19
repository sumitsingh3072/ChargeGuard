"""Drafts by Gemini, uploads, and the PDF the bank gets."""

import io
import json

import pytest
from PIL import Image
from pypdf import PdfReader, PdfWriter

from app import db, files, hourly, packet
from tests.helpers import act, case, read, run_jobs
from tests.test_gateways import RAZORPAY, set_up


def photo(size=(60, 40), kind="PNG"):
    out = io.BytesIO()
    Image.new("RGB", size, "navy").save(out, kind)
    return out.getvalue()


def pdf(password=None):
    out, doc = io.BytesIO(), PdfWriter()
    doc.add_blank_page(300, 300)
    if password:
        doc.encrypt(password)
    doc.write(out)
    return out.getvalue()


async def add(c, d, data, name="Photo", file="photo.png"):
    return await c.post("/v1/files", data={"purpose": "proof", "dispute": d["id"], "name": name}, files={"file": (file, data)})


async def new_case(c):
    """A real case, with the draft waiting to be written."""
    await set_up(c, "Razorpay", RAZORPAY)
    return await case(c, "1048")


async def test_gemini_writes_from_the_proof(owner, razorpay, gemini):
    await set_up(owner, "Razorpay", RAZORPAY)
    ask = gemini.asked[0]
    proof = ask["input"][-1]["text"]
    assert ask["store"] is False and ask["model"] == "gemini-flash-latest" and "AWB123" in proof
    assert "ananya@example.com" not in json.dumps(ask), "contact details stay here"
    # No quotes came back, so that draft was thrown away.
    d = await case(owner, "1048")
    assert d["working"] is None and d["draft"] != gemini.draft["reply"] and "AWB123" in d["draft"]


async def test_a_backed_up_draft_is_used(owner, razorpay, gemini, monkeypatch):
    real = gemini.__class__.__call__

    def quoting(self, request):
        text = json.loads(request.content)["input"][-1]["text"]
        id = text.split("AWB123")[0].rsplit('<proof id="', 1)[1].split('"')[0]
        self.draft = {
            "reply": "Delhivery carried this order. The tracking number is AWB123.",
            "quotes": [{"proof_id": id, "words": "AWB123"}],
            "missing": [],
        }
        return real(self, request)

    monkeypatch.setattr(gemini.__class__, "__call__", quoting)
    d = await new_case(owner)
    assert d["draft"] == "Delhivery carried this order. The tracking number is AWB123."
    assert d["history"][0]["text"] == "Reply written from the proof"


@pytest.mark.parametrize("draft", [
    {"reply": "It was signed for.", "quotes": [{"proof_id": "x", "words": "signed for"}], "missing": []},
    {"reply": "x" * 5000, "quotes": [], "missing": []},
    {"nonsense": True},
])  # fmt: skip
async def test_drafts_that_cannot_be_backed_up_are_thrown_away(owner, razorpay, gemini, draft):
    gemini.draft = draft
    d = await new_case(owner)
    assert d["working"] is None and "AWB123" in d["draft"] and d["history"][0]["text"] == "Basic reply written"


async def test_cut_off_answer_is_not_used(owner, razorpay, gemini):
    gemini.finished = "incomplete"
    assert "AWB123" in (await new_case(owner))["draft"]


async def test_gemini_out_of_quota(owner, razorpay, gemini):
    gemini.status = 429
    d = await new_case(owner)
    assert d["working"] == "draft"
    await run_jobs()
    d = await case(owner, "1048")
    assert d["customer"] == "Ananya Rao"  # From the orders file. Razorpay only had the email address.
    assert d["working"] is None and "AWB123" in d["draft"]


async def test_samples_never_reach_gemini(demo, gemini):
    d = await case(demo, "1063")
    await act(demo, "set_reason", dispute=d["id"], reason="Item not received")
    await run_jobs()
    assert not gemini.asked and (await case(demo, "1063"))["draft"]


async def test_upload_and_open(demo):
    d = await case(demo, "1048")
    r = (await add(demo, d, photo())).json()
    assert r["proof"]["found"]
    after = await case(demo, "1048")
    assert after["version"] > d["version"] and after["proof"][-1]["name"] == "Photo"
    item = (await read(demo, proof_item={"id": r["proof"]["id"]}))["proof_item"]
    assert item["kind"] == "image"
    async with db.connect() as conn:
        file = await conn.fetchval("select file_id from proof where id = $1", r["proof"]["id"])
    got = await demo.get(f"/v1/files/{file}")
    assert got.content == photo() and got.headers["content-type"] == "image/png" and "sandbox" in got.headers["content-security-policy"]
    # The same name again takes the old file's place.
    await add(demo, d, photo((10, 10)))
    assert (await demo.get(f"/v1/files/{file}")).status_code == 404


@pytest.mark.parametrize(
    "data,name",
    [(b"<script>alert(1)</script>", "photo.png"), (b"\x89PNG\r\n\x1a\nbroken", "a.png"), (pdf("secret"), "a.pdf"), (b"", "a.pdf")],
)
async def test_bad_files_are_refused(demo, data, name):
    d = await case(demo, "1048")
    assert (await add(demo, d, data, file=name)).status_code == 422


async def test_sheet_with_problems(owner):
    for data in (b"Name,Colour\nA,blue\n", b"PK\x03\x04\x00\x00", b""):
        r = await owner.post("/v1/files", data={"purpose": "orders"}, files={"file": ("orders.csv", data)})
        assert r.status_code == 422 or not r.json()["ok"], data


async def test_space_is_limited(demo, monkeypatch):
    d = await case(demo, "1048")
    monkeypatch.setattr(files, "MOST_IN_ALL", 10)
    assert (await add(demo, d, photo())).json()["error"]["code"] == "full"


async def test_packet_pdf_holds_everything(demo):
    d = await case(demo, "1048", "draft", "proof", "packet")
    await add(demo, d, photo(), "Parcel photo")
    await add(demo, d, pdf(), "Invoice", "invoice.pdf")
    p = (await case(demo, "1048", "packet"))["packet"]
    p["reply"] = "Delivered to रिया – “thanks” ₹4,299"
    ids = {x["name"]: x["id"] for x in p["exhibits"]}
    made = packet.build(p, {ids["Parcel photo"]: photo(), ids["Invoice"]: pdf()})
    doc = PdfReader(io.BytesIO(made))
    text = "\n".join(page.extract_text() for page in doc.pages)
    assert "1048" in text and "₹4,299" in text and "Parcel photo" in text
    assert any(page.mediabox.width == 300 for page in doc.pages), "the invoice's own page is inside"


async def test_shrinking():
    import os

    big = Image.frombytes("RGB", (2600, 2000), os.urandom(2600 * 2000 * 3))
    out = io.BytesIO()
    big.save(out, "PNG")
    small, kind = await files.shrink(out.getvalue(), "image/png")
    assert kind == "image/jpeg" and len(small) < len(out.getvalue()) / 4
    doc = io.BytesIO()
    big.save(doc, "PDF")
    small, kind = await files.shrink(doc.getvalue(), "application/pdf")
    assert kind == "application/pdf" and len(small) < len(doc.getvalue()) and len(PdfReader(io.BytesIO(small)).pages) == 1


async def test_starting_again_changes_nothing(demo):
    await db.stop()
    await db.start()
    assert (await read(demo, me={}))["me"]["demo"]
    async with db.connect() as conn:
        assert await conn.fetchval("select count(*) from pg_tables where schemaname = 'public'") == 0, "other apps' schema is left alone"


async def test_job_left_by_a_crash_runs_again(demo):
    d = await case(demo, "1048")
    await act(demo, "send_reply", dispute=d["id"], text="x", version=d["version"])
    async with db.connect() as conn:
        await conn.execute("update jobs set state = 'running', tries = 1, locked_until = now() - interval '1 second'")
        await conn.execute("update submissions set undo_until = now() - interval '1 second'")
    await hourly.run()
    assert (await case(demo, "1048"))["working"] is None
