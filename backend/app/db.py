import asyncio
import json
import secrets
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

import asyncpg

from app.config import settings

MIGRATIONS = Path(__file__).parent.parent / "migrations"
Conn = asyncpg.Connection | asyncpg.pool.PoolConnectionProxy

_pool: asyncpg.Pool | None = None
_used = 0.0


async def _setup(conn: asyncpg.Connection) -> None:
    await conn.execute(f"set search_path to {settings().database_schema}")
    await conn.set_type_codec("jsonb", encoder=json.dumps, decoder=json.loads, schema="pg_catalog")


async def _keep(conn: asyncpg.Connection) -> None:
    """Nothing here changes a connection's settings, so the usual reset is skipped. It would also undo the search path."""


async def start() -> None:
    """Opens the pool. It connects on first use, and idle connections close, so Neon can sleep."""
    global _pool
    _pool = await asyncpg.create_pool(
        settings().database_url,
        min_size=0,
        max_size=4,
        max_inactive_connection_lifetime=60,
        command_timeout=20,
        init=_setup,
        reset=_keep,
    )


async def migrate() -> None:
    """Brings the tables up to date."""
    async with connect() as conn, conn.transaction():
        await conn.execute("select pg_advisory_xact_lock(20261217)")
        await conn.execute(f"create schema if not exists {settings().database_schema}")
        await conn.execute("create table if not exists migrations (name text primary key)")
        done = {r["name"] for r in await conn.fetch("select name from migrations")}
        for file in sorted(MIGRATIONS.glob("*.sql")):
            if file.name not in done:
                await conn.execute(file.read_text(encoding="utf8"))
                await conn.execute("insert into migrations values ($1)", file.name)


async def refresh() -> None:
    """Lambda freezes between requests, and Neon may hang up meanwhile. After a pause, the next query gets a new connection."""
    global _used
    if _pool and time.time() - _used > 30:
        await _pool.expire_connections()
    _used = time.time()


async def stop() -> None:
    if _pool:
        await _pool.close()


@asynccontextmanager
async def connect() -> AsyncIterator[Conn]:
    """A connection from the pool. Waits a little when the database is still waking up."""
    assert _pool, "The database has not been started"
    for wait in (0.5, 1, 2, 4, None):
        try:
            conn = await _pool.acquire()
            break
        except (OSError, asyncpg.CannotConnectNowError):
            if wait is None:
                raise
            await asyncio.sleep(wait)
    try:
        yield conn
    finally:
        await _pool.release(conn)


@asynccontextmanager
async def transaction() -> AsyncIterator[Conn]:
    async with connect() as conn, conn.transaction():
        yield conn


def new_id(kind: str) -> str:
    return f"{kind}_{secrets.token_hex(8)}"
