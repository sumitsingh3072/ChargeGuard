"""POST /v1/actions. `type` picks the action and decides which other fields are allowed."""

from collections.abc import Awaitable, Callable
from datetime import date
from typing import Annotated, Literal

from pydantic import Field, StringConstraints

from app import connections, files, jobs, mail, replies
from app.cases import prepare
from app.db import Conn, new_id
from app.demo import add_samples, fill_demo, samples
from app.errors import NOT_FOUND, Problem
from app.gateways import GATEWAYS
from app.playbook import PLAYBOOK
from app.read import Block, Id, ReadRequest
from app.security import limit
from app.service import change, limit_mb, log, open_dispute, store_source

Service = Literal["Razorpay", "Stripe", "PayPal", "PhonePe", "Shopify", "WooCommerce", "Spreadsheet", "WhatsApp"]
Short = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
MaybeShort = Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)]
Phone = Annotated[str, StringConstraints(strip_whitespace=True, max_length=30)]
Email = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200, pattern=r"^\S+@\S+\.\S+$")]


class Action(Block):
    read: ReadRequest | None = None


class Connect(Action):
    type: Literal["connect"]
    service: Service
    keys: dict[Annotated[str, StringConstraints(max_length=40)], Annotated[str, StringConstraints(max_length=300)]] = {}
    file: Id | None = None


class Disconnect(Action):
    type: Literal["disconnect"]
    service: Service


class TestConnection(Action):
    type: Literal["test_connection"]
    service: Service


class CopyPolicies(Action):
    type: Literal["copy_policies"]
    service: Literal["Shopify", "WooCommerce"]


class PolicyText(Block):
    id: Literal["refunds", "shipping", "cancellations", "terms"]
    text: Annotated[str, StringConstraints(max_length=10_000)]


class SavePolicies(Action):
    type: Literal["save_policies"]
    policies: list[PolicyText] = Field(min_length=1, max_length=4)


class SendTestAlert(Action):
    type: Literal["send_test_alert"]
    channel: Literal["email", "whatsapp"]
    phone: Phone | None = None


class FinishSetup(Action):
    type: Literal["finish_setup"]


class SaveDraft(Action):
    type: Literal["save_draft"]
    dispute: Id
    text: Annotated[str, StringConstraints(max_length=5000)]


class SetReason(Action):
    type: Literal["set_reason"]
    dispute: Id
    reason: Literal[tuple(PLAYBOOK)]


class AddOrder(Action):
    type: Literal["add_order"]
    dispute: Id
    item: Short
    date: date
    courier: MaybeShort = ""
    tracking: MaybeShort = ""


class ShrinkFiles(Action):
    type: Literal["shrink_files"]
    dispute: Id


class SendReply(Action):
    type: Literal["send_reply"]
    dispute: Id
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=5000)]
    version: int


class AcceptLoss(Action):
    type: Literal["accept_loss"]
    dispute: Id
    version: int


class MarkSent(Action):
    type: Literal["mark_sent"]
    dispute: Id


class Undo(Action):
    type: Literal["undo"]
    action: Id


class Profile(Block):
    name: Short | None = None
    store: Short | None = None
    email: Email | None = None
    phone: Phone | None = None


class Alerts(Block):
    whatsapp: bool | None = None
    email: bool | None = None
    opened: bool | None = None
    three_days: bool | None = None
    one_day: bool | None = None
    result: bool | None = None


class SaveSettings(Action):
    type: Literal["save_settings"]
    profile: Profile | None = None
    alerts: Alerts | None = None


class ResetDemo(Action):
    type: Literal["reset_demo"]


ActionRequest = Annotated[
    Connect
    | Disconnect
    | TestConnection
    | CopyPolicies
    | SavePolicies
    | SendTestAlert
    | FinishSetup
    | SaveDraft
    | SetReason
    | AddOrder
    | ShrinkFiles
    | SendReply
    | AcceptLoss
    | MarkSent
    | Undo
    | SaveSettings
    | ResetDemo,
    Field(discriminator="type"),
]


async def connect(conn: Conn, store: str, a: Connect) -> dict:
    return await connections.connect_service(conn, store, a.service, a.keys, a.file)


async def disconnect(conn: Conn, store: str, a: Disconnect) -> dict:
    return await connections.disconnect(conn, store, a.service)


async def test_connection(conn: Conn, store: str, a: TestConnection) -> dict:
    return await connections.test(conn, store, a.service)


async def copy_policies(conn: Conn, store: str, a: CopyPolicies) -> dict:
    if not await conn.fetchval("select 1 from connections where store_id = $1 and service = $2 and sample", store, a.service):
        raise Problem(404, *NOT_FOUND)
    return {"status": "done", "texts": [{"id": p["id"], "text": p["text"]} for p in samples()["policies"]]}


async def save_policies(conn: Conn, store: str, a: SavePolicies) -> dict:
    for p in a.policies:
        name = await conn.fetchval(
            "update policies set text = $3, updated_at = now() where store_id = $1 and id = $2 and text is distinct from $3 returning name",
            store,
            p.id,
            p.text.strip(),
        )
        if name:
            await log(conn, store, "edit", f"{name} policy updated")
    return {"status": "done"}


async def send_test_alert(conn: Conn, store: str, a: SendTestAlert) -> dict:
    row = await conn.fetchrow("select email, demo from stores where id = $1", store)
    text = "This is a test alert from ChargeGuard. Real ones tell you the amount and the reply date."
    if a.phone:
        await conn.execute("update stores set phone = $2 where id = $1", store, a.phone)
    if a.channel == "whatsapp" or row["demo"] or not mail.can_send():
        return {"status": "shown", "text": text}
    await limit(conn, f"test-alert:{store}", 5, 3600)
    await jobs.add(conn, "email", {"to": row["email"], "subject": "Test alert from ChargeGuard", "text": text}, store)
    return {"status": "sent", "to": row["email"]}


async def finish_setup(conn: Conn, store: str, a: FinishSetup) -> dict:
    if not await conn.fetchval("update stores set setup_done = true where id = $1 and not setup_done returning 1", store):
        return {"status": "done"}
    rows = await conn.fetch("select id, service, sample from connections where store_id = $1", store)
    await add_samples(
        conn, store, [r["service"] for r in rows if r["sample"] and r["service"] in GATEWAYS], await store_source(conn, store)
    )
    real = [r for r in rows if not r["sample"] and r["service"] in GATEWAYS]
    for r in real:
        await jobs.add(conn, "sync", {"connection": r["id"]}, store)
    return {"status": "working" if real else "done"}


async def save_draft(conn: Conn, store: str, a: SaveDraft) -> dict:
    # No new version: only the owner types here, and approving right after must still work.
    d = await open_dispute(conn, store, a.dispute)
    await conn.execute("update disputes set draft = $2 where id = $1", d["id"], a.text)
    return {"status": "done"}


async def set_reason(conn: Conn, store: str, a: SetReason) -> dict:
    d = await open_dispute(conn, store, a.dispute)
    if d["flag"] != "unclear":
        raise Problem(409, "changed", "This case already has a reason.")
    await log(conn, store, "edit", f"Reason set to “{a.reason}”", d["id"])
    await change(conn, d["id"], reason=a.reason)
    return {"status": "done" if await prepare(conn, d["id"]) else "working"}


async def add_order(conn: Conn, store: str, a: AddOrder) -> dict:
    d = await open_dispute(conn, store, a.dispute)
    if d["flag"] != "order":
        raise Problem(409, "changed", "This case already has its order details.")
    if a.date > d["opened_at"].date():
        raise Problem(422, "invalid", "Check the date.", {"date": "This is after the dispute was opened"})
    await log(conn, store, "proof", "Order details added", d["id"])
    await change(
        conn,
        d["id"],
        typed_order={"item": a.item, "date": a.date.isoformat(), "courier": a.courier or None, "tracking": a.tracking or None},
    )
    return {"status": "done" if await prepare(conn, d["id"]) else "working"}


async def shrink_files(conn: Conn, store: str, a: ShrinkFiles) -> dict:
    """Makes files that are too large smaller, and clears the problem so the reply can be approved again."""
    d = await open_dispute(conn, store, a.dispute)
    most, size = limit_mb(d) * 1024 * 1024, None
    rows = await conn.fetch(
        "select p.id, p.name, p.file_id, f.type, f.body from proof p left join files f on f.id = p.file_id where p.dispute_id = $1 and p.size > $2",
        d["id"],
        most,
    )
    for p in rows:
        size = 1_200_000  # Sample files have no content.
        if p["file_id"]:
            body, kind = await files.shrink(p["body"], p["type"])
            size = len(body)
            if size > most:
                return {"status": "failed", "message": f"{p['name']} is still too large. Upload a smaller copy."}
            await conn.execute("update files set body = $2, size = $3, type = $4 where id = $1", p["file_id"], body, size, kind)
        await conn.execute("update proof set size = $2 where id = $1", p["id"], size)
        await log(conn, store, "edit", f"{p['name']} made smaller", d["id"], "ChargeGuard")
    if d["flag"] == "failed":
        await change(conn, d["id"], flag=None, note=None)
    return {"status": "done", "size": size}


async def send_reply(conn: Conn, store: str, a: SendReply) -> dict:
    return await replies.send_reply(conn, store, a.dispute, a.text, a.version)


async def accept_loss(conn: Conn, store: str, a: AcceptLoss) -> dict:
    return await replies.accept_loss(conn, store, a.dispute, a.version)


async def mark_sent(conn: Conn, store: str, a: MarkSent) -> dict:
    return await replies.mark_sent(conn, store, a.dispute)


async def undo(conn: Conn, store: str, a: Undo) -> dict:
    return await replies.undo(conn, store, a.action)


async def save_settings(conn: Conn, store: str, a: SaveSettings) -> dict:
    if a.profile:
        columns = {"name": "owner", "store": "name", "email": "email", "phone": "phone"}
        for field, value in a.profile.model_dump(exclude_none=True).items():
            await conn.execute(f"update stores set {columns[field]} = $2 where id = $1", store, value)
    if a.alerts:
        alerts = await conn.fetchval(
            "update stores set alerts = alerts || $2 where id = $1 returning alerts", store, a.alerts.model_dump(exclude_none=True)
        )
        demo = await conn.fetchval("select demo from stores where id = $1", store)
        if not alerts["email"] and not (demo and alerts["whatsapp"]):
            raise Problem(
                422,
                "invalid",
                "Keep email on. It’s the only way to reach you until WhatsApp is ready."
                if not demo
                else "Keep at least one way to reach you.",
            )
    return {"status": "done"}


async def reset_demo(conn: Conn, store: str, a: ResetDemo) -> dict:
    if not await conn.fetchval("select demo from stores where id = $1 for update", store):
        raise Problem(403, "demo_only", "Only a demo store can be reset.")
    await limit(conn, f"reset:{store}", 20, 3600)
    await fill_demo(conn, store)
    return {"status": "done"}


ACTIONS: dict[str, Callable[[Conn, str, Action], Awaitable[dict]]] = {
    "connect": connect,
    "disconnect": disconnect,
    "test_connection": test_connection,
    "copy_policies": copy_policies,
    "save_policies": save_policies,
    "send_test_alert": send_test_alert,
    "finish_setup": finish_setup,
    "save_draft": save_draft,
    "set_reason": set_reason,
    "add_order": add_order,
    "shrink_files": shrink_files,
    "send_reply": send_reply,
    "accept_loss": accept_loss,
    "mark_sent": mark_sent,
    "undo": undo,
    "save_settings": save_settings,
    "reset_demo": reset_demo,
}


async def attach(conn: Conn, store: str, dispute: str, name: str, file_name: str, kind: str, data: bytes) -> dict:
    """Adds an uploaded file to a case, as the proof it was asked for or as something extra."""
    await open_dispute(conn, store, dispute)
    if await conn.fetchval("select count(*) from proof where dispute_id = $1", dispute) >= 20:
        raise Problem(422, "invalid", "A case can have 20 pieces of proof at most.")
    old = await conn.fetchval("select file_id from proof where dispute_id = $1 and name = $2", dispute, name)
    file = await files.save(conn, store, file_name, kind, data)
    proof = await conn.fetchval(
        """insert into proof (id, dispute_id, position, name, source, found, size, file_id) values ($5, $1, 99, $2, 'Your upload', true, $3, $4)
           on conflict (dispute_id, name) do update set found = true, size = excluded.size, file_id = excluded.file_id, source = excluded.source returning id""",
        dispute,
        name,
        len(data),
        file,
        new_id("prf"),
    )
    if old:
        await conn.execute("delete from files where id = $1", old)
    await conn.execute("update disputes set version = version + 1 where id = $1", dispute)
    await log(conn, store, "proof", f"{name} added", dispute)
    return {"status": "done", "proof": {"id": proof, "name": name, "source": "Your upload", "found": True, "size": len(data)}}
