"""Connecting services. Razorpay and PayPal are real, in test mode. The others only exist as samples for now."""

import re
import secrets

from app import jobs, sheets
from app.cases import prepare, save_case
from app.config import settings
from app.db import Conn, connect, new_id, transaction
from app.demo import add_samples, fill_dates, samples
from app.errors import NOT_FOUND, Problem
from app.gateways import GATEWAYS, REAL, GatewayError, PayPal, open_gateway
from app.playbook import STORES, fit_sample
from app.security import seal, unseal
from app.service import change, log, set_proof, store_source

# What each service asks for.
FIELDS: dict[str, list[str]] = {
    "Razorpay": ["key_id", "key_secret"],
    "Stripe": ["key"],
    "PayPal": ["client_id", "secret"],
    "PhonePe": ["client_id", "client_secret"],
    "Shopify": ["store"],
    "WooCommerce": ["store", "consumer_key", "consumer_secret"],
    "WhatsApp": ["phone"],
    "Spreadsheet": [],
}
# The details filled in by "Fill in demo details". They connect sample data, in any store.
DEMO_KEYS = {"rzp_test_demo1234", "rk_test_demo1234", "demo-client-1234", "tamarind-home.myshopify.com", "tamarindhome.example"}


def _wrong(service: str, fields: dict[str, str]) -> Problem:
    return Problem(422, "invalid", f"{service} didn’t accept these details.", fields)


def _check_shape(service: str, keys: dict[str, str]) -> None:
    for name in FIELDS[service]:
        value = keys.get(name, "").strip()
        bad = None
        if service == "Shopify" and not re.fullmatch(r"[\w-]+\.myshopify\.com", value):
            bad = "That isn’t a Shopify address. It looks like your-store.myshopify.com"
        elif name == "store" and not re.fullmatch(r"(https?://)?[\w-]+(\.[\w-]+)+/?", value):
            bad = "Enter your website address, like your-store.com"
        elif len(value) < 8 or len(value) > 300:
            bad = f"{service} didn’t accept this. Copy it again and check nothing is cut off."
        if bad:
            raise _wrong(service, {name: bad})


async def _save(conn: Conn, store: str, service: str, sample: bool, keys: dict | None = None, details: dict | None = None) -> str:
    id = await conn.fetchval(
        """insert into connections (id, store_id, service, sample, secrets, details) values ($1, $2, $3, $4, $5, $6)
           on conflict (store_id, service) do update set sample = excluded.sample, secrets = excluded.secrets, details = connections.details || excluded.details,
           state = 'working', error = null, checked_at = now() returning id""",
        new_id("con"),
        store,
        service,
        sample,
        seal(keys) if keys else None,
        details or {},
    )
    await log(conn, store, "edit", f"{service} connected")
    return id


async def connect_service(conn: Conn, store: str, service: str, keys: dict[str, str], file: str | None) -> dict:
    row = await conn.fetchrow("select demo, setup_done from stores where id = $1", store)
    if service == "Spreadsheet":
        return await _connect_sheet(conn, store, file)
    _check_shape(service, keys)
    keys = {k: keys[k].strip() for k in FIELDS[service]}
    sample = bool(DEMO_KEYS & set(keys.values())) or (row["demo"] and service == "WhatsApp")
    if not sample and row["demo"]:
        raise _wrong(
            service, {FIELDS[service][0]: "The demo store only takes the demo details. Create an account to use your own test keys."}
        )
    if not sample and service not in REAL:
        raise Problem(422, "coming_soon", f"{service} is coming soon. Use the demo details to try it with sample data.")

    if sample:
        await _save(conn, store, service, True)
        found = 0
        if row["setup_done"] and service in GATEWAYS:
            found = await add_samples(conn, store, [service], await store_source(conn, store))
        if service in STORES:
            await fill_waiting(conn, store)
        return {"status": "connected", "service": service, "sample": True, "disputes_found": found}

    try:
        gateway = open_gateway(service, keys)
        await gateway.check()
    except GatewayError as e:
        raise _wrong(service, {e.field or FIELDS[service][-1]: e.message}) if e.refused else Problem(502, "unreachable", e.message) from e
    old = await conn.fetchval("select details from connections where store_id = $1 and service = $2 and not sample", store, service)
    id = await _save(conn, store, service, False, keys, {} if old else {"webhook_secret": secrets.token_urlsafe(24)})
    if service == "PayPal" and settings().public_url.startswith("https://"):
        await jobs.add(conn, "add_webhook", {"connection": id}, store)
    if row["setup_done"]:
        await jobs.add(conn, "sync", {"connection": id}, store)
    return {"status": "connected", "service": service, "sample": False}


async def _connect_sheet(conn: Conn, store: str, file: str | None) -> dict:
    row = file and await conn.fetchrow("select name, body from files where id = $1 and store_id = $2", file, store)
    if not row:
        raise Problem(404, *NOT_FOUND)
    if not sheets.check(row["body"])["ok"]:
        raise Problem(422, "invalid", "Add the missing column, then choose the file again.")
    orders = sheets.orders(row["body"])
    await conn.execute("delete from orders where store_id = $1", store)
    names = ("number", "amount", "email", "phone", "customer", "item", "ordered_on", "courier", "tracking")
    await conn.copy_records_to_table("orders", records=[(store, *(o[n] for n in names)) for o in orders], columns=("store_id", *names))
    await _save(conn, store, "Spreadsheet", False, details={"file": row["name"], "orders": len(orders)})
    await conn.execute("delete from files where id = $1", file)  # The orders are saved, so the file isn't needed.
    await fill_waiting(conn, store)
    return {"status": "connected", "service": "Spreadsheet", "orders": len(orders)}


async def fill_waiting(conn: Conn, store: str) -> None:
    """Orders are in now, so cases that were waiting for them can go on."""
    source = await store_source(conn, store)
    by_number = {d["number"]: d for d in samples()["disputes"]}
    for d in await conn.fetch(
        "select id, sample, number, reason from disputes where store_id = $1 and stage = 'open' and flag = 'order' for update", store
    ):
        sample = by_number.get(d["number"]) if d["sample"] else None
        if sample and sample["reason"] == d["reason"]:
            fitted = fit_sample(sample, source)
            await set_proof(conn, d["id"], fitted["proof"])
            await change(
                conn, d["id"], flag=fitted.get("flag"), note=fill_dates(fitted.get("note")), draft=fill_dates(fitted["draft"]) or ""
            )
        else:
            await prepare(conn, d["id"])


async def disconnect(conn: Conn, store: str, service: str) -> dict:
    row = await conn.fetchrow("delete from connections where store_id = $1 and service = $2 returning *", store, service)
    if not row:
        raise Problem(404, *NOT_FOUND)
    if service == "Spreadsheet":
        await conn.execute("delete from orders where store_id = $1", store)
    if row["details"].get("webhook_id"):
        await jobs.add(conn, "remove_webhook", {"secrets": row["secrets"].decode(), "webhook_id": row["details"]["webhook_id"]}, store)
    await log(conn, store, "edit", f"{service} disconnected")
    return {"status": "done"}


async def test(conn: Conn, store: str, service: str) -> dict:
    row = await conn.fetchrow("select id, sample, secrets from connections where store_id = $1 and service = $2", store, service)
    if not row:
        raise Problem(404, *NOT_FOUND)
    error = None
    if row["secrets"]:
        try:
            await open_gateway(service, unseal(row["secrets"])).check()
        except GatewayError as e:
            error = e.message
    await _mark(conn, row["id"], error)
    return {"status": "failing", "message": error} if error else {"status": "working", "sample": row["sample"]}


async def _mark(conn: Conn, connection: str, error: str | None) -> None:
    await conn.execute(
        "update connections set state = $2, error = $3, checked_at = now() where id = $1",
        connection,
        "failing" if error else "working",
        error,
    )


async def _opened(connection: str) -> tuple[dict, object] | None:
    async with connect() as conn:
        row = await conn.fetchrow("select * from connections where id = $1 and not sample and secrets is not null", connection)
    return (dict(row), open_gateway(row["service"], unseal(row["secrets"]))) if row else None


@jobs.handles("sync")
async def sync(job: dict) -> None:
    """Fetches one dispute, or every open one and those we are still waiting on."""
    opened = await _opened(job["payload"]["connection"])
    if not opened:
        return
    row, gateway = opened
    try:
        if one := job["payload"].get("dispute"):
            ids = [one]
        else:
            async with connect() as conn:
                known = await conn.fetch(
                    "select external_id from disputes where store_id = $1 and gateway = $2 and not sample and stage <> 'closed'",
                    row["store_id"],
                    row["service"],
                )
            ids = list(dict.fromkeys([*await gateway.list_open(), *(r["external_id"] for r in known)]))
        for id in ids:
            case = await gateway.fetch(id)
            async with transaction() as conn:
                await save_case(conn, row["store_id"], row["service"], case)
    except GatewayError as e:
        async with connect() as conn:
            await _mark(conn, row["id"], e.message)
        if e.refused:
            raise jobs.GiveUp(e.message) from e
        raise
    async with connect() as conn:
        await _mark(conn, row["id"], None)


@jobs.handles("add_webhook")
async def add_webhook(job: dict) -> None:
    opened = await _opened(job["payload"]["connection"])
    if opened and isinstance(opened[1], PayPal):
        row, gateway = opened
        id = await gateway.add_webhook(f"{settings().public_url.rstrip('/')}/v1/webhooks/paypal/{row['id']}")
        async with connect() as conn:
            await conn.execute("update connections set details = details || $2 where id = $1", row["id"], {"webhook_id": id})


@jobs.handles("remove_webhook")
async def remove_webhook(job: dict) -> None:
    try:
        await PayPal(unseal(job["payload"]["secrets"].encode())).remove_webhook(job["payload"]["webhook_id"])
    except GatewayError as e:
        raise (jobs.GiveUp(e.message) if e.refused else e) from e
