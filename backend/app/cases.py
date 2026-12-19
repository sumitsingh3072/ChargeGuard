"""Brings disputes in from gateways and keeps them up to date."""

import logging
from datetime import UTC, datetime

from app import jobs, mail, writer
from app.config import settings
from app.db import Conn, connect, new_id, transaction
from app.exhibits import PHOTOS, exhibit
from app.gateways import Case
from app.money import show
from app.playbook import checklist as make_checklist
from app.playbook import long_date, plain_reply
from app.security import count
from app.service import change, facts_of, find_order, get_dispute, get_proof, log, most_text, needs_order, set_proof


async def alert(conn: Conn, store: str, choice: str, subject: str, text: str, key: str) -> None:
    """Emails the owner if they want this alert. Demo stores and sites without email only keep the history entry."""
    row = await conn.fetchrow("select email, alerts, demo from stores where id = $1", store)
    if row["demo"] or not mail.can_send() or not row["alerts"]["email"] or not row["alerts"][choice]:
        return
    await jobs.add(
        conn, "email", {"to": row["email"], "subject": subject, "text": f"{text}\n\n{settings().site_url}/dashboard", "key": key}, store
    )


async def prepare(conn: Conn, dispute: str) -> bool:
    """Collects proof, then starts the reply. Returns False when the reply is being written in the background."""
    d = await conn.fetchrow("select * from disputes where id = $1", dispute)
    facts = await facts_of(conn, dict(d))
    await set_proof(conn, dispute, make_checklist(facts))
    if not facts.order and (not d["sample"] or not facts.store):
        await needs_order(conn, dispute)
        return True
    if facts.order and facts.order.customer:
        # The store knows the customer's name better than the gateway, which often only has an email address.
        await conn.execute("update disputes set customer = $2 where id = $1", dispute, facts.order.customer)
    live = not d["sample"] and bool(settings().gemini_api_key) and await count(conn, "drafts", 86_400) <= settings().drafts_per_day
    if live:
        await change(conn, dispute, flag=None, note=None, working="draft")
        await jobs.add(conn, "draft", {"dispute": dispute}, d["store_id"])
        return False
    await change(conn, dispute, flag=None, note=None, working=None, draft=plain_reply(facts))
    return True


async def exhibits_of(conn: Conn, d: dict, found_only: bool = True) -> list[dict]:
    order = await find_order(conn, d)
    policies = {r["id"]: r["text"] for r in await conn.fetch("select id, text from policies where store_id = $1", d["store_id"])}
    files = {
        r["id"]: dict(r)
        for r in await conn.fetch(
            "select f.id, f.name, f.type, f.size from files f join proof p on p.file_id = f.id where p.dispute_id = $1", d["id"]
        )
    }
    return [exhibit(d, p, order, policies, files.get(p["file_id"])) for p in await get_proof(conn, d["id"]) if p["found"] or not found_only]


async def file_bytes(conn: Conn, dispute: str) -> dict[str, tuple[str, bytes]]:
    rows = await conn.fetch("select p.id, f.type, f.body from proof p join files f on f.id = p.file_id where p.dispute_id = $1", dispute)
    return {r["id"]: (r["type"], r["body"]) for r in rows}


async def packet_of(conn: Conn, d: dict, text: str) -> dict:
    """Everything the bank receives, copied as it is now."""
    name = await conn.fetchval("select name from stores where id = $1", d["store_id"])
    return {
        "store": name,
        "title": f"Reply to the dispute on order #{d['number'].lstrip('#')}",
        "subtitle": f"{d['customer']}, {show(d['amount'], d['currency'])}, paid through {d['gateway']}",
        "reply": text,
        "exhibits": await exhibits_of(conn, d),
    }


@jobs.handles("draft")
async def write_draft(job: dict) -> None:
    async with connect() as conn:
        row = await conn.fetchrow("select * from disputes where id = $1 and working = 'draft'", job["payload"]["dispute"])
        if not row:
            return
        d = dict(row)
        facts = await facts_of(conn, d)
        exhibits = await exhibits_of(conn, d)
        files = {k: v for k, v in (await file_bytes(conn, d["id"])).items() if v[0] in (*PHOTOS, "application/pdf")}
    # No connection is held while Gemini writes.
    try:
        text, who = await writer.write(d, exhibits, files, most_text(d)), "Reply written from the proof"
    except writer.CannotWrite:
        text, who = plain_reply(facts), "Basic reply written"
    except Exception:
        # Gemini is down or out of quota. One more try, then the owner shouldn't have to wait any longer.
        if job["tries"] < 2:
            raise
        logging.getLogger(__name__).warning("Gemini didn't answer. A basic reply was written instead.", exc_info=True)
        text, who = plain_reply(facts), "Basic reply written"
    await _save_draft(d, text, who)


async def _save_draft(d: dict, text: str, entry: str) -> None:
    async with transaction() as conn:
        # Only if nothing else changed the case in the meantime.
        if await conn.fetchval(
            "update disputes set draft = $2, working = null, version = version + 1 where id = $1 and working = 'draft' returning 1",
            d["id"],
            text,
        ):
            await log(conn, d["store_id"], "proof", entry, d["id"], "ChargeGuard")


@jobs.gives_up("draft")
async def draft_failed(job: dict) -> None:
    async with connect() as conn:
        row = await conn.fetchrow("select * from disputes where id = $1", job["payload"]["dispute"])
        if not row:
            return
        d = dict(row)
        facts = await facts_of(conn, d)
    await _save_draft(d, plain_reply(facts), "Basic reply written")


async def save_case(conn: Conn, store: str, gateway: str, case: Case) -> None:
    """Adds a new dispute, or brings a known one up to date."""
    old = await conn.fetchrow(
        "select * from disputes where store_id = $1 and gateway = $2 and external_id = $3 for update", store, gateway, case.external_id
    )
    if old:
        return await _update(conn, dict(old), case)
    if case.stage == "closed":
        return  # Decided before this store joined.
    dispute = new_id("dsp")
    added = await conn.fetchval(
        """insert into disputes (id, store_id, gateway, external_id, number, customer, email, phone, reason, claim, amount, currency, stage, payment, opened_at, reply_by, changed_at)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, now()) on conflict do nothing returning id""",
        dispute,
        store,
        gateway,
        case.external_id,
        case.number,
        case.customer,
        case.email,
        case.phone,
        case.reason or "Reason unclear",
        case.claim[:2000],
        case.amount,
        case.currency,
        case.stage,
        {k: v for k, v in case.payment.items() if v},
        case.opened_at,
        case.reply_by,
    )
    if not added:
        return
    await conn.execute(
        "insert into activity (store_id, dispute_id, at, kind, text, who) values ($1, $2, least($3, now()), 'new', 'Dispute opened', $4)",
        store,
        dispute,
        case.opened_at,
        gateway,
    )
    if case.stage != "open":
        return
    if not case.reason:
        await change(conn, dispute, flag="unclear", note=f"{gateway} passed this on without a clear reason.")
    else:
        await prepare(conn, dispute)
    by = f" Reply by {long_date(case.reply_by)}." if case.reply_by else ""
    await alert(
        conn,
        store,
        "opened",
        f"New dispute for {show(case.amount, case.currency)}",
        f"{await conn.fetchval('select customer from disputes where id = $1', dispute)}: {case.claim}{by}",
        f"opened-{dispute}",
    )


async def _update(conn: Conn, d: dict, case: Case) -> None:
    if d["working"] in ("send", "accept"):
        return  # Our own change is on its way. The next check picks up the result.
    amount = show(d["amount"], d["currency"])
    now = datetime.now(UTC)
    if case.stage == "closed" and d["stage"] != "closed":
        await change(conn, d["id"], stage="closed", outcome=case.outcome, flag=None, note=None, working=None, changed_at=now)
        kind, text = {"Won": ("won", "Decided in your favour"), "Lost": ("lost", "Decided for the customer")}.get(
            case.outcome, ("edit", "Closed without a decision")
        )
        await log(conn, d["store_id"], kind, text, d["id"], d["gateway"])
        await alert(
            conn,
            d["store_id"],
            "result",
            f"{text}: {amount}",
            f"{d['customer']}, order #{d['number']}.",
            f"result-{d['id']}-{d['version']}",
        )
    elif case.stage == "open" and d["stage"] != "open":
        again = d["stage"] == "closed" or case.again
        note = (
            "The customer’s bank has reopened the case, so it needs a new reply."
            if again
            else f"{d['gateway']} wants more proof before it decides."
        )
        await change(
            conn,
            d["id"],
            stage="open",
            outcome=None,
            flag="again" if again else "more",
            note=note,
            reply_by=case.reply_by,
            reminded=0,
            changed_at=now,
        )
        await log(conn, d["store_id"], "warn", "Customer disputed again" if again else "Asked for more proof", d["id"], d["gateway"])
        await alert(conn, d["store_id"], "result", f"More needed for {amount}", note, f"more-{d['id']}-{d['version']}")
    elif case.stage == "bank" and d["stage"] == "open":
        # Answered on the gateway's own site.
        await change(conn, d["id"], stage="bank", flag=None, note=None, working=None, changed_at=now)
        await log(conn, d["store_id"], "sent", f"Reply sent on {d['gateway']}’s site", d["id"], d["gateway"])
    elif case.reply_by != d["reply_by"]:
        await change(conn, d["id"], reply_by=case.reply_by)


async def reread(conn: Conn, dispute: str) -> dict:
    d = await conn.fetchrow("select store_id from disputes where id = $1", dispute)
    return await get_dispute(conn, d["store_id"], dispute)
