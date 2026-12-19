"""The sample store. Dates in samples.json are day offsets, so the demo always looks current."""

import json
import re
from datetime import UTC, date, datetime, time, timedelta
from functools import lru_cache
from pathlib import Path

from app.db import Conn, new_id
from app.playbook import POLICIES, fit_sample, long_date

CONNECTED = ["Razorpay", "Stripe", "PayPal", "Shopify", "WhatsApp"]
DEMO_HOURS = 24


@lru_cache
def samples() -> dict:
    return json.loads((Path(__file__).parent / "samples.json").read_text(encoding="utf8"))


def _today() -> date:
    return datetime.now(UTC).date()


def _at(days: int, clock: str = "09:14") -> datetime:
    """A moment relative to today, never in the future for past events."""
    when = datetime.combine(_today() + timedelta(days=days), time.fromisoformat(clock), UTC)
    return min(when, datetime.now(UTC) - timedelta(minutes=5)) if days <= 0 else when


def fill_dates(text: str | None) -> str | None:
    """Turns {-13} into the date 13 days ago."""
    return text and re.sub(r"\{(-?\d+)\}", lambda m: long_date(_today() + timedelta(days=int(m[1]))), text)


def month_back(n: int) -> str:
    today = _today()
    months = today.year * 12 + today.month - 1 - n
    return f"{months // 12}-{months % 12 + 1:02d}"


async def _add_policies(conn: Conn, store: str, filled: bool) -> None:
    texts = {p["id"]: p for p in samples()["policies"]} if filled else {}
    await conn.executemany(
        "insert into policies (store_id, id, position, name, text, updated_at) values ($1, $2, $3, $4, $5, $6)",
        [
            (store, id, i, name, texts[id]["text"] if filled else "", _at(texts[id]["changed"]) if filled else None)
            for i, (id, name) in enumerate(POLICIES)
        ],
    )


async def new_store(conn: Conn, name: str, owner: str, email: str = "", phone: str = "", demo: bool = False) -> str:
    store = new_id("str")
    expires = datetime.now(UTC) + timedelta(hours=DEMO_HOURS) if demo else None
    await conn.execute(
        "insert into stores (id, name, owner, email, phone, demo, setup_done, expires_at) values ($1, $2, $3, $4, $5, $6, $6, $7)",
        store,
        name,
        owner,
        email,
        phone,
        demo,
        expires,
    )
    await _add_policies(conn, store, demo)
    return store


async def add_samples(conn: Conn, store: str, gateways: list[str], order_source: str | None) -> int:
    """Copies the sample disputes of these gateways into a store."""
    chosen = [d for d in samples()["disputes"] if d["gateway"] in gateways]
    ids = {d["number"]: new_id("dsp") for d in chosen}
    disputes, proof = [], []
    for raw in chosen:
        d = fit_sample(raw, order_source)
        due = datetime.combine(_today() + timedelta(days=d["due"]), time(12), UTC) if d.get("due") is not None else None
        changed = _at(d["changed"], "12:00") if d.get("changed") is not None else _at(d["opened"])
        disputes.append(
            (
                ids[d["number"]],
                store,
                d["gateway"],
                f"sample-{d['number']}",
                d["number"],
                d["customer"],
                d["reason"],
                d["claim"],
                d["amount"],
                d["currency"],
                d["stage"],
                d.get("outcome"),
                d.get("flag"),
                fill_dates(d.get("note")),
                fill_dates(d["draft"]) or "",
                _at(d["opened"]),
                due,
                changed,
                2 if d["stage"] != "open" or d.get("due", 9) <= 1 else 1 if d["due"] <= 3 else 0,
            )
        )
        proof += [
            (new_id("prf"), ids[d["number"]], i, p["name"], p["source"], p["found"], p.get("size", 0)) for i, p in enumerate(d["proof"])
        ]
    await conn.executemany(
        """insert into disputes (id, store_id, gateway, external_id, sample, number, customer, reason, claim, amount, currency, stage, outcome, flag, note, draft,
           opened_at, reply_by, changed_at, reminded) values ($1, $2, $3, $4, true, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
           on conflict do nothing""",
        disputes,
    )
    await conn.executemany(
        "insert into proof (id, dispute_id, position, name, source, found, size) values ($1, $2, $3, $4, $5, $6, $7)", proof
    )
    entries = [e for e in samples()["log"] if e.get("number") in ids]
    await conn.executemany(
        "insert into activity (store_id, dispute_id, at, kind, text, who) values ($1, $2, $3, $4, $5, $6)",
        [
            (store, ids[e["number"]], _at(e["day"], e["time"]), e["kind"], e["text"], e["who"])
            for e in sorted(entries, key=lambda e: (e["day"], e["time"]))
        ],
    )
    return len(chosen)


async def fill_demo(conn: Conn, store: str) -> None:
    """Puts a demo store in its starting state."""
    for table in ("jobs", "connections", "disputes", "activity", "orders", "files", "policies", "answers"):
        await conn.execute(f"delete from {table} where store_id = $1", store)
    await conn.execute(
        """update stores set name = 'Tamarind Home', owner = 'Demo owner', email = 'owner@example.com', phone = '+91 98765 43210', alerts = default, setup_done = true
           where id = $1""",
        store,
    )
    await _add_policies(conn, store, True)
    await conn.executemany(
        "insert into connections (id, store_id, service, sample) values ($1, $2, $3, true)",
        [(new_id("con"), store, service) for service in CONNECTED],
    )
    await add_samples(conn, store, CONNECTED, "Shopify")
    for e in samples()["log"]:
        if not e.get("number"):
            await conn.execute(
                "insert into activity (store_id, at, kind, text, who) values ($1, $2, $3, $4, $5)",
                store,
                _at(e["day"], e["time"]),
                e["kind"],
                e["text"],
                e["who"],
            )
    # Months before today's samples. What the sample disputes already add is taken off.
    counted = {
        (r["month"], r["outcome"]): r["n"]
        for r in await conn.fetch(
            "select to_char(changed_at, 'YYYY-MM') as month, outcome, count(*) as n from disputes where store_id = $1 and stage = 'closed' group by 1, 2",
            store,
        )
    }
    past = {
        month_back(i): {
            "won": max(0, r["won"] - counted.get((month_back(i), "Won"), 0)),
            "lost": max(0, r["lost"] - counted.get((month_back(i), "Lost"), 0)),
        }
        for i, r in enumerate(samples()["results"])
    }
    await conn.execute("update stores set past_results = $2 where id = $1", store, past)


async def open_demo(conn: Conn) -> str:
    store = await new_store(conn, "Tamarind Home", "Demo owner", demo=True)
    await fill_demo(conn, store)
    return store
