"""Rules about disputes that more than one part of the app needs."""

from datetime import date

from app.db import Conn, new_id
from app.errors import NOT_FOUND, Problem
from app.gateways import REAL, Gateway, GatewayError, open_gateway
from app.playbook import ORDER_NOTE, STORES, Facts, Order
from app.security import unseal

# What has to be fixed before a reply can be approved.
BLOCKING = {
    "failed": "Fix the file first, then approve the reply again.",
    "unclear": "Pick the reason first.",
    "order": "Add the order details first.",
}


async def log(conn: Conn, store: str, kind: str, text: str, dispute: str | None = None, who: str = "You") -> None:
    await conn.execute(
        "insert into activity (store_id, dispute_id, kind, text, who) values ($1, $2, $3, $4, $5)", store, dispute, kind, text, who
    )


async def get_dispute(conn: Conn, store: str, dispute: str, lock: bool = False) -> dict:
    row = await conn.fetchrow(f"select * from disputes where store_id = $1 and id = $2 {'for update' if lock else ''}", store, dispute)
    if not row:
        raise Problem(404, *NOT_FOUND)
    return dict(row)


async def open_dispute(conn: Conn, store: str, dispute: str) -> dict:
    """Locks a dispute that still needs a reply."""
    d = await get_dispute(conn, store, dispute, lock=True)
    if d["stage"] != "open":
        raise Problem(409, "changed", "This case no longer needs a reply.")
    if d["working"]:
        raise Problem(409, "working", "This case is being worked on. Try again in a moment.")
    return d


async def change(conn: Conn, dispute: str, **fields) -> int:
    """Updates a dispute and returns its new version."""
    names = ", ".join(f"{name} = ${i}" for i, name in enumerate(fields, 2))
    return await conn.fetchval(
        f"update disputes set {names}, version = version + 1 where id = $1 returning version", dispute, *fields.values()
    )


async def set_proof(conn: Conn, dispute: str, items: list[dict]) -> None:
    """Replaces the checklist. Files the owner added stay."""
    await conn.execute("delete from proof where dispute_id = $1 and file_id is null", dispute)
    await conn.executemany(
        """insert into proof (id, dispute_id, position, name, source, found, size) values ($1, $2, $3, $4, $5, $6, $7)
           on conflict (dispute_id, name) do update set position = excluded.position""",
        [(new_id("prf"), dispute, i, p["name"], p["source"], p["found"], p.get("size", 0)) for i, p in enumerate(items)],
    )


async def get_proof(conn: Conn, dispute: str) -> list[dict]:
    return [dict(r) for r in await conn.fetch("select * from proof where dispute_id = $1 order by position, name", dispute)]


async def store_source(conn: Conn, store: str) -> str | None:
    """The connected service that orders come from."""
    return await conn.fetchval(
        "select service from connections where store_id = $1 and service = any($2) order by created_at limit 1", store, list(STORES)
    )


async def find_order(conn: Conn, d: dict) -> Order | None:
    if d["typed_order"]:
        typed = d["typed_order"]
        return Order(
            number=d["number"],
            item=typed["item"],
            ordered_on=date.fromisoformat(typed["date"]),
            courier=typed.get("courier"),
            tracking=typed.get("tracking"),
            source="You",
        )
    if d["sample"]:
        return None
    row = await conn.fetchrow("select * from orders where store_id = $1 and number = $2", d["store_id"], d["number"].lstrip("#"))
    if not row and (d["email"] or d["phone"]):
        # No order number from the gateway. The same customer and amount is a match only when there is exactly one.
        rows = await conn.fetch(
            "select * from orders where store_id = $1 and amount = $2 and (email = lower($3) or right(regexp_replace(phone, '\\D', '', 'g'), 10) = right(regexp_replace($4, '\\D', '', 'g'), 10)) limit 2",
            d["store_id"],
            d["amount"],
            d["email"] or "",
            d["phone"] or "none",
        )
        row = rows[0] if len(rows) == 1 else None
    if not row:
        return None
    return Order(**{k: v for k, v in dict(row).items() if k != "store_id"})


async def facts_of(conn: Conn, d: dict) -> Facts:
    policies = {r["id"]: r["text"] for r in await conn.fetch("select id, text from policies where store_id = $1", d["store_id"])}
    source = await store_source(conn, d["store_id"])
    return Facts(
        reason=d["reason"],
        gateway=d["gateway"],
        sample=d["sample"],
        store=source,
        order=await find_order(conn, d),
        payment=d["payment"],
        policies=policies,
    )


async def gateway_of(conn: Conn, d: dict) -> Gateway:
    if d["sample"]:
        return open_gateway(d["gateway"], None)
    row = await conn.fetchrow(
        "select secrets from connections where store_id = $1 and service = $2 and not sample", d["store_id"], d["gateway"]
    )
    if not row:
        raise GatewayError(f"{d['gateway']} isn’t connected any more.", refused=True)
    return open_gateway(d["gateway"], unseal(row["secrets"]))


def most_text(d: dict) -> int:
    return REAL[d["gateway"]].most_text if not d["sample"] else 2000


def limit_mb(d: dict) -> int:
    return REAL[d["gateway"]].limit_mb if not d["sample"] else 4


async def needs_order(conn: Conn, dispute: str) -> None:
    await change(conn, dispute, flag="order", note=ORDER_NOTE, draft="", working=None)
