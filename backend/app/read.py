"""POST /v1/read. The request names the blocks, and only those come back."""

import base64
import binascii
import logging
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app import config
from app.cases import packet_of
from app.db import Conn
from app.demo import month_back
from app.errors import NOT_FOUND, Problem
from app.exhibits import exhibit
from app.playbook import PLAYBOOK, POLICY_MATCH
from app.service import facts_of, get_dispute, get_proof, limit_mb, most_text

log = logging.getLogger(__name__)

Id = Annotated[str, StringConstraints(max_length=40)]


class Block(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)


class Me(Block):
    extras: set[Literal["connected", "open_count"]] = Field(set(), alias="with")


class Disputes(Block):
    stage: Literal["open", "bank", "closed"] | None = None
    search: Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)] | None = None
    after: int = Field(0, ge=0, le=10_000)
    limit: int = Field(50, ge=1, le=50)
    extras: set[Literal["counts", "totals"]] = Field(set(), alias="with")


class Dispute(Block):
    id: Id
    extras: set[Literal["draft", "proof", "history", "reasons", "packet"]] = Field(set(), alias="with")


class ProofItem(Block):
    id: Id


class Results(Block):
    months: int = Field(6, ge=1, le=24)


class Activity(Block):
    kinds: set[Literal["new", "proof", "sent", "won", "lost", "edit", "warn"]] | None = None
    after: Annotated[str, StringConstraints(max_length=100)] | None = None
    limit: int = Field(30, ge=1, le=50)


class Policies(Block):
    open: Id | None = None


class Connections(Block):
    extras: set[Literal["active_disputes", "orders_file", "webhook"]] = Field(set(), alias="with")


class Nothing(Block):
    pass


class ReadRequest(Block):
    me: Me | None = None
    disputes: Disputes | None = None
    dispute: Dispute | None = None
    proof_item: ProofItem | None = None
    results: Results | None = None
    activity: Activity | None = None
    policies: Policies | None = None
    connections: Connections | None = None
    settings: Nothing | None = None


ROW = """d.id, d.number as order, d.customer, d.reason, d.gateway, d.amount, d.currency, d.stage, d.reply_by,
  d.changed_at as changed, d.outcome, d.flag, d.note, d.working,
  (select count(*) from proof p where p.dispute_id = d.id and p.found) as proof_found,
  (select count(*) from proof p where p.dispute_id = d.id) as proof_needed"""


async def me(conn: Conn, store: str, ask: Me) -> dict:
    row = await conn.fetchrow("select owner, name, setup_done, demo, expires_at from stores where id = $1", store)
    answer = {
        "name": row["owner"],
        "store": row["name"],
        "setup_done": row["setup_done"],
        "demo": row["demo"],
        "expires": row["expires_at"],
    }
    if "connected" in ask.extras:
        answer["connected"] = [
            r["service"]
            for r in await conn.fetch("select service from connections where store_id = $1 order by created_at, service", store)
        ]
    if "open_count" in ask.extras:
        answer["open_count"] = await conn.fetchval("select count(*) from disputes where store_id = $1 and stage = 'open'", store)
    return answer


async def disputes(conn: Conn, store: str, ask: Disputes) -> dict:
    where, values = ["d.store_id = $1"], [store]
    if ask.stage:
        values.append(ask.stage)
        where.append(f"d.stage = ${len(values)}")
    if ask.search:
        words = ask.search.lstrip("#").replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        values.append(f"%{words}%")
        where.append(f"concat_ws(' ', d.customer, d.number, d.reason, d.gateway) ilike ${len(values)}")
    filters = " and ".join(where)
    order = "d.reply_by nulls last, d.id" if ask.stage == "open" else "d.changed_at desc nulls last, d.id"
    rows = await conn.fetch(
        f"select {ROW} from disputes d where {filters} order by {order} limit {ask.limit + 1} offset {ask.after}", *values
    )
    answer = {"items": [dict(r) for r in rows[: ask.limit]], "after": ask.after + ask.limit if len(rows) > ask.limit else None}
    if "counts" in ask.extras:
        found = {
            r["stage"]: r["n"] for r in await conn.fetch("select stage, count(*) as n from disputes where store_id = $1 group by 1", store)
        }
        answer["counts"] = {stage: found.get(stage, 0) for stage in ("open", "bank", "closed")}
    if "totals" in ask.extras:
        totals = await conn.fetch(
            f"select currency, sum(amount)::bigint as n from disputes d where {filters} group by 1 order by 1", *values
        )
        answer["totals"] = {r["currency"]: r["n"] for r in totals}
    return answer


async def dispute(conn: Conn, store: str, ask: Dispute) -> dict:
    d = await get_dispute(conn, store, ask.id)
    row = await conn.fetchrow(f"select {ROW} from disputes d where d.id = $1", ask.id)
    limits = {"text": most_text(d), "file_mb": limit_mb(d)}
    answer = {**dict(row), "claim": d["claim"], "opened": d["opened_at"], "version": d["version"], "sample": d["sample"], "limits": limits}
    if "draft" in ask.extras:
        answer["draft"] = d["draft"]
    if "proof" in ask.extras:
        answer["proof"] = [{k: p[k] for k in ("id", "name", "source", "found", "size")} for p in await get_proof(conn, ask.id)]
    if "history" in ask.extras:
        rows = await conn.fetch(
            "select id, at, kind, text, who from activity where dispute_id = $1 order by at desc, id desc limit 50", ask.id
        )
        answer["history"] = [dict(r) for r in rows]
    if "reasons" in ask.extras:
        answer["reasons"] = [{"name": name, "hint": play["hint"]} for name, play in PLAYBOOK.items()] if d["flag"] == "unclear" else None
    if "packet" in ask.extras:
        answer["packet"] = await _packet(conn, d)
    return answer


async def _packet(conn: Conn, d: dict) -> dict:
    """Once approved, this is the saved copy. Later changes to policies or files don't touch it."""
    if d["stage"] != "open":
        saved = await conn.fetchval(
            """select packet from submissions where dispute_id = $1 and kind = 'send' and state in ('scheduled', 'sending', 'sent')
               order by created_at desc limit 1""",
            d["id"],
        )
        if saved:
            return saved
    return await packet_of(conn, d, d["draft"])


async def proof_item(conn: Conn, store: str, ask: ProofItem) -> dict:
    p = await conn.fetchrow(
        "select p.* from proof p join disputes d on d.id = p.dispute_id where p.id = $1 and d.store_id = $2", ask.id, store
    )
    if not p:
        raise Problem(404, *NOT_FOUND)
    d = await get_dispute(conn, store, p["dispute_id"])
    facts = await facts_of(conn, d)
    file = await conn.fetchrow("select id, name, type, size from files where id = $1", p["file_id"]) if p["file_id"] else None
    return exhibit(d, dict(p), facts.order, facts.policies, file and dict(file))


async def results(conn: Conn, store: str, ask: Results) -> list[dict]:
    """Newest month first."""
    months = {month_back(i): {"won": 0, "lost": 0} for i in range(ask.months)}
    past = await conn.fetchval("select past_results from stores where id = $1", store)
    for month, n in past.items():
        if month in months:
            months[month] = dict(n)
    rows = await conn.fetch(
        """select to_char(changed_at at time zone 'UTC', 'YYYY-MM') as month, lower(outcome) as outcome, count(*) as n
           from disputes where store_id = $1 and outcome in ('Won', 'Lost') group by 1, 2""",
        store,
    )
    for r in rows:
        if r["month"] in months:
            months[r["month"]][r["outcome"]] += r["n"]
    return [{"month": month, **n} for month, n in months.items()]


def _cursor(row) -> str:
    return base64.urlsafe_b64encode(f"{row['at'].isoformat()}|{row['id']}".encode()).decode()


def _after(cursor: str) -> tuple[datetime, int]:
    try:
        at, id = base64.urlsafe_b64decode(cursor).decode().split("|")
        return datetime.fromisoformat(at), int(id)
    except (ValueError, binascii.Error) as e:
        raise Problem(422, "invalid", "That page marker isn’t valid.") from e


async def activity(conn: Conn, store: str, ask: Activity) -> dict:
    where, values = ["a.store_id = $1"], [store]
    if ask.kinds:
        values.append(list(ask.kinds))
        where.append("a.kind = any($2)")
    if ask.after:
        values += _after(ask.after)
        where.append(f"(a.at, a.id) < (${len(values) - 1}, ${len(values)})")
    rows = await conn.fetch(
        f"""select a.id, a.at, a.kind, a.text, a.who, d.id as dispute, d.customer, d.amount, d.currency
            from activity a left join disputes d on d.id = a.dispute_id
            where {" and ".join(where)} order by a.at desc, a.id desc limit {ask.limit + 1}""",
        *values,
    )
    items = []
    for r in rows[: ask.limit]:
        case = {"id": r["dispute"], "customer": r["customer"], "amount": r["amount"], "currency": r["currency"]} if r["dispute"] else None
        items.append({**{k: r[k] for k in ("id", "at", "kind", "text", "who")}, "dispute": case})
    return {"items": items, "after": _cursor(rows[ask.limit - 1]) if len(rows) > ask.limit else None}


async def policies(conn: Conn, store: str, ask: Policies) -> list[dict]:
    rows = await conn.fetch("select id, name, text, updated_at from policies where store_id = $1 order by position", store)
    if ask.open and ask.open not in {"first", "all", *(r["id"] for r in rows)}:
        raise Problem(404, *NOT_FOUND)
    answer = []
    for i, r in enumerate(rows):
        item = {"id": r["id"], "name": r["name"], "updated": r["updated_at"]}
        if ask.open in ("all", r["id"]) or (ask.open == "first" and i == 0):
            item["text"] = r["text"]
            item["uses"] = await conn.fetchval(
                """select count(distinct p.dispute_id) from proof p join disputes d on d.id = p.dispute_id
                   where d.store_id = $1 and p.source = 'Your policies' and p.name ~* $2""",
                store,
                POLICY_MATCH[r["id"]],
            )
        answer.append(item)
    return answer


async def connections(conn: Conn, store: str, ask: Connections) -> list[dict]:
    active = {}
    if "active_disputes" in ask.extras:
        active = {
            r["gateway"]: r["n"]
            for r in await conn.fetch(
                "select gateway, count(*) as n from disputes where store_id = $1 and stage <> 'closed' group by 1", store
            )
        }
    answer = []
    for r in await conn.fetch(
        "select id, service, sample, state, error, checked_at, details from connections where store_id = $1 order by created_at, service",
        store,
    ):
        item = {"service": r["service"], "state": r["state"], "error": r["error"], "checked": r["checked_at"], "sample": r["sample"]}
        if "active_disputes" in ask.extras:
            item["active_disputes"] = active.get(r["service"], 0)
        if "orders_file" in ask.extras and r["service"] == "Spreadsheet":
            item["orders_file"] = {"name": r["details"].get("file"), "orders": r["details"].get("orders")}
        if "webhook" in ask.extras and r["service"] == "Razorpay" and not r["sample"] and (url := config.settings().public_url):
            # PayPal's is set up for the owner. Razorpay's has to be pasted into its dashboard.
            item["webhook"] = {"url": f"{url.rstrip('/')}/v1/webhooks/razorpay/{r['id']}", "secret": r["details"]["webhook_secret"]}
        answer.append(item)
    return answer


async def settings(conn: Conn, store: str, ask: Nothing) -> dict:
    r = await conn.fetchrow("select owner, name, email, phone, alerts from stores where id = $1", store)
    return {"profile": {"name": r["owner"], "store": r["name"], "email": r["email"], "phone": r["phone"]}, "alerts": r["alerts"]}


BLOCKS = {f.__name__: f for f in (me, disputes, dispute, proof_item, results, activity, policies, connections, settings)}


async def read(conn: Conn, store: str, ask: ReadRequest) -> dict:
    """Runs each named block. One that fails says so in its own place."""
    named = [name for name in BLOCKS if getattr(ask, name) is not None]
    if not named or len(named) > 6:
        raise Problem(422, "invalid", "Name 1 to 6 blocks.")
    answer = {}
    for name in named:
        try:
            answer[name] = await BLOCKS[name](conn, store, getattr(ask, name))
        except Problem as e:
            answer[name] = e.body()
        except Exception:
            log.exception("Block %s failed", name)
            answer[name] = {"error": {"code": "failed", "message": "This part didn’t load."}}
    return answer
