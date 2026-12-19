"""POST /v1/webhooks/{service}/{connection}. Checks the signature, saves the event and answers. The work happens in a job."""

import json

from fastapi import Request

from app import jobs
from app.db import connect, transaction
from app.errors import NOT_FOUND, Problem
from app.gateways import GatewayError, PayPal
from app.gateways.razorpay import signed
from app.security import unseal

MOST_BYTES = 256 * 1024


async def receive(service: str, connection: str, request: Request) -> dict:
    body = await read_body(request, MOST_BYTES)
    async with connect() as conn:
        row = await conn.fetchrow(
            "select * from connections where id = $1 and lower(service) = $2 and not sample and secrets is not null", connection, service
        )
    if not row:
        raise Problem(404, *NOT_FOUND)

    details = row["details"]
    if service == "razorpay":
        good = signed(details["webhook_secret"], body, request.headers.get("x-razorpay-signature", ""))
    else:
        try:
            good = bool(details.get("webhook_id")) and await PayPal(unseal(row["secrets"])).signed(
                details["webhook_id"], request.headers, body
            )
        except GatewayError as e:
            raise Problem(503, "unreachable", e.message) from e  # PayPal sends it again later.
    if not good:
        raise Problem(401, "bad_signature")

    try:
        event = json.loads(body)
        if service == "razorpay":
            id, kind = request.headers["x-razorpay-event-id"], event["event"]
            dispute = event["payload"]["dispute"]["entity"]["id"] if kind.startswith("payment.dispute.") else None
        else:
            id, kind = event["id"], event["event_type"]
            dispute = event["resource"]["dispute_id"] if kind.startswith("CUSTOMER.DISPUTE.") else None
    except (ValueError, KeyError, TypeError) as e:
        raise Problem(422, "invalid") from e

    async with transaction() as conn:
        new = await conn.fetchval(
            "insert into webhook_events (connection_id, event_id, type) values ($1, $2, $3) on conflict do nothing returning 1",
            connection,
            str(id)[:200],
            str(kind)[:100],
        )
        if new and dispute:
            # The event only says which dispute changed. Its current state is always fetched, so late or mixed-up events do no harm.
            await jobs.add(conn, "sync", {"connection": connection, "dispute": str(dispute)}, row["store_id"])
    return {"status": "saved" if new else "seen"}


async def read_body(request: Request, most: int) -> bytes:
    """Reads a body without ever holding more than the limit."""
    body = bytearray()
    async for part in request.stream():
        body += part
        if len(body) > most:
            raise Problem(413, "too_large", "That is too large.")
    return bytes(body)
