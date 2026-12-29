"""What the hourly timer does: look for missed disputes, send reminders, and clean up."""

import asyncio
from datetime import UTC, datetime, timedelta

from app import db, jobs, mail
from app.cases import alert
from app.db import connect, transaction
from app.money import show
from app.service import change, log

CLEAN_UP = [
    "delete from sessions where expires_at < now()",
    "delete from counters where starts_at < now() - interval '2 days'",
    "delete from answers where created_at < now() - interval '2 days'",
    "delete from jobs where state in ('done', 'failed') and created_at < now() - interval '7 days'",
    "delete from webhook_events where received_at < now() - interval '30 days'",
]


async def run(deadline: float | None = None) -> dict:
    async with transaction() as conn:
        removed = await conn.fetchval("with gone as (delete from stores where expires_at < now() returning 1) select count(*) from gone")
        for statement in CLEAN_UP:
            await conn.execute(statement)
        for c in await conn.fetch(
            """select id, store_id from connections c where not sample and secrets is not null
               and not exists (select from jobs j where j.kind = 'sync' and j.state in ('waiting', 'running') and j.payload = jsonb_build_object('connection', c.id))"""
        ):
            await jobs.add(conn, "sync", {"connection": c["id"]}, c["store_id"])
    return {"demo_stores_removed": removed, "reminders": await _remind(), "jobs_run": await jobs.run_due(deadline)}


async def _remind() -> int:
    """Three days and one day before the reply date, once each."""
    now = datetime.now(UTC)
    async with connect() as conn:
        due = await conn.fetch(
            "select id from disputes where stage = 'open' and reply_by < $1 and (reminded < 2 or (sample and reply_by < $2))",
            now + timedelta(days=3),
            now,
        )
    sent = 0
    for row in due:
        async with transaction() as conn:
            d = await conn.fetchrow("select * from disputes where id = $1 and stage = 'open' for update skip locked", row["id"])
            if not d:
                continue
            left = d["reply_by"] - now
            if left <= timedelta():
                if d["sample"]:  # Real cases follow what the gateway says.
                    note = "The reply date passed with no reply, so the bank decided for the customer."
                    await change(conn, d["id"], stage="closed", outcome="Lost", flag=None, changed_at=now, note=note)
                    await log(conn, d["store_id"], "lost", "Reply date passed, lost by default", d["id"], "Customer’s bank")
                continue
            level, choice, when = (
                (2, "one_day", "within a day") if left <= timedelta(days=1) else (1, "three_days", f"in {left.days + 1} days")
            )
            if d["reminded"] >= level:
                continue
            await conn.execute("update disputes set reminded = $2 where id = $1", d["id"], level)
            await log(conn, d["store_id"], "warn", f"Reminder, reply due {when}", d["id"], "ChargeGuard")
            text = f"{d['customer']}, order #{d['number']}. No reply has been approved yet."
            await alert(
                conn, d["store_id"], choice, f"Reply due {when}: {show(d['amount'], d['currency'])}", text, f"due-{d['id']}-{level}"
            )
            sent += 1
    return sent


@jobs.handles("email")
async def email(job: dict) -> None:
    p = job["payload"]
    await mail.send(p["to"], p["subject"], p["text"], p.get("key"))


async def main() -> None:
    import app.main  # noqa: F401  Loads every kind of job.

    await db.start()
    print(await run())
    await db.stop()


if __name__ == "__main__":
    asyncio.run(main())
