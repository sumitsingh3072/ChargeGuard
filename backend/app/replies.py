"""Approving, undoing and submitting. Only the owner's click starts this, and the copy that leaves is the copy that was approved."""

import asyncio
from datetime import UTC, datetime, timedelta

from app import jobs, packet
from app.cases import file_bytes, packet_of
from app.db import Conn, connect, new_id, transaction
from app.errors import NOT_FOUND, Problem
from app.gateways import GatewayError, Reply
from app.service import BLOCKING, change, find_order, gateway_of, get_proof, limit_mb, log, most_text, open_dispute

UNDO_SECONDS = 10
_KEPT = ("stage", "outcome", "flag", "note", "working", "draft")


async def _schedule(conn: Conn, d: dict, kind: str, copy: dict, **after) -> dict:
    """Saves the decision and a job due when undo ends. Nothing leaves before that."""
    submission = new_id("act")
    until = datetime.now(UTC) + timedelta(seconds=UNDO_SECONDS)
    before = {k: d[k] for k in _KEPT} | {"changed_at": d["changed_at"] and d["changed_at"].isoformat()}
    await conn.execute(
        "insert into submissions (id, store_id, dispute_id, kind, state, packet, before, undo_until) values ($1, $2, $3, $4, 'scheduled', $5, $6, $7)",
        submission,
        d["store_id"],
        d["id"],
        kind,
        copy,
        before,
        until,
    )
    await change(conn, d["id"], flag=None, changed_at=datetime.now(UTC), **after)
    await jobs.add(conn, "submit", {"submission": submission}, d["store_id"], UNDO_SECONDS)
    return {"status": "scheduled", "action": submission, "undo_until": until}


async def _checked(conn: Conn, store: str, dispute: str, version: int | None) -> dict:
    d = await open_dispute(conn, store, dispute)
    if version is not None and version != d["version"]:
        raise Problem(409, "changed", "This case changed since you opened it. Read it again before you decide.")
    return d


async def send_reply(conn: Conn, store: str, dispute: str, text: str, version: int) -> dict:
    d = await _checked(conn, store, dispute, version)
    if d["flag"] in BLOCKING:
        raise Problem(409, "not_ready", BLOCKING[d["flag"]])
    if d["reply_by"] and d["reply_by"] < datetime.now(UTC):
        raise Problem(409, "too_late", "The reply date has passed.")
    if len(text) > most_text(d):
        raise Problem(
            422, "invalid", f"{d['gateway']} takes {most_text(d)} characters at most. This reply has {len(text)}.", {"text": "Too long"}
        )
    limit = limit_mb(d)
    big = next((p for p in await get_proof(conn, dispute) if p["found"] and p["size"] > limit * 1024 * 1024), None)
    if big:
        note = f"The file “{big['name']}” is larger than the {limit} MB {d['gateway']} takes. Nothing was sent."
        await change(conn, dispute, flag="failed", note=note, draft=text)
        await log(conn, store, "warn", "Reply not sent, file too large", dispute, d["gateway"])
        return {"status": "blocked", "reason": "file_too_large", "limit_mb": limit, "message": note}
    copy = await packet_of(conn, d, text)
    await log(conn, store, "sent", "Reply approved", dispute)
    # Undo brings back the words that were approved, even if they were never saved as a draft.
    return await _schedule(conn, d | {"draft": text}, "send", copy, stage="bank", note=None, working="send", draft=text)


async def accept_loss(conn: Conn, store: str, dispute: str, version: int) -> dict:
    d = await _checked(conn, store, dispute, version)
    await log(conn, store, "lost", "Loss accepted", dispute)
    return await _schedule(conn, d, "accept", {}, stage="closed", outcome="Lost", note="You accepted this loss.", working="accept")


async def mark_sent(conn: Conn, store: str, dispute: str) -> dict:
    d = await _checked(conn, store, dispute, None)
    await log(conn, store, "sent", "Sent by hand on the gateway’s site", dispute)
    return {**await _schedule(conn, d, "by_hand", {"reply": d["draft"]}, stage="bank", note=None, working=None), "status": "done"}


async def undo(conn: Conn, store: str, action: str) -> dict:
    row = await conn.fetchrow("select * from submissions where id = $1 and store_id = $2", action, store)
    if not row:
        raise Problem(404, *NOT_FOUND)
    # One statement, so undo and the job can't both win.
    if not await conn.fetchval(
        "update submissions set state = 'undone' where id = $1 and state = 'scheduled' and undo_until > now() returning 1", action
    ):
        return {"status": "too_late"}
    before = dict(row["before"])
    before["changed_at"] = before["changed_at"] and datetime.fromisoformat(before["changed_at"])
    await change(conn, row["dispute_id"], **before)
    await log(conn, store, "edit", "Undone before anything was sent", row["dispute_id"])
    return {"status": "undone"}


@jobs.handles("submit")
async def submit(job: dict) -> None:
    action = job["payload"]["submission"]
    async with transaction() as conn:
        s = await conn.fetchrow(
            "update submissions set state = 'sending' where id = $1 and state in ('scheduled', 'sending') returning *", action
        )
        if not s:
            return  # Undone, or already sent.
        d = dict(await conn.fetchrow("select * from disputes where id = $1", s["dispute_id"]))
        if s["kind"] == "by_hand":
            await conn.execute("update submissions set state = 'sent' where id = $1", action)
            return
    async with connect() as conn:
        files = {k: v[1] for k, v in (await file_bytes(conn, d["id"])).items()}
        order = await find_order(conn, d)
        try:
            gateway = await gateway_of(conn, d)
        except GatewayError as e:
            raise jobs.GiveUp(e.message) from e

    try:
        # After a crash we can't know if the last try got through, so ask before sending again.
        if not d["sample"] and (await gateway.fetch(d["external_id"])).stage != "open":
            if job["tries"] == 1:
                raise GatewayError(f"{d['gateway']} isn’t taking a reply on this case any more.", refused=True)
        elif s["kind"] == "accept":
            await gateway.accept(d["external_id"])
        else:
            body = await asyncio.to_thread(packet.build, dict(s["packet"]), files)
            if len(body) > gateway.limit_mb * 1024 * 1024:
                raise GatewayError(f"The finished file is larger than the {gateway.limit_mb} MB {d['gateway']} takes.", refused=True)
            await gateway.send(
                d["external_id"], Reply(s["packet"]["reply"], d["reason"], body, order and order.courier, order and order.tracking)
            )
    except GatewayError as e:
        if e.refused:
            raise jobs.GiveUp(e.message) from e
        raise

    async with transaction() as conn:
        await conn.execute("update submissions set state = 'sent' where id = $1", action)
        await change(conn, d["id"], working=None)
        await log(
            conn,
            d["store_id"],
            "sent" if s["kind"] == "send" else "edit",
            f"{'Reply' if s['kind'] == 'send' else 'Decision'} delivered to {d['gateway']}",
            d["id"],
            "ChargeGuard",
        )


@jobs.gives_up("submit")
async def not_sent(job: dict) -> None:
    """Puts the case back in the owner's hands with the reason."""
    async with transaction() as conn:
        s = await conn.fetchrow(
            "update submissions set state = 'failed', error = $2 where id = $1 and state <> 'sent' returning *",
            job["payload"]["submission"],
            str(job["exception"])[:500],
        )
        if not s:
            return
        d = await conn.fetchrow("select gateway from disputes where id = $1", s["dispute_id"])
        known = isinstance(job["exception"], (GatewayError, jobs.GiveUp))
        reason = str(job["exception"]) if known else f"Something went wrong on our side while talking to {d['gateway']}."
        await change(conn, s["dispute_id"], stage="open", outcome=None, working=None, flag="failed", note=f"{reason} Nothing was sent.")
        await log(conn, s["store_id"], "warn", "Not sent", s["dispute_id"], d["gateway"])
