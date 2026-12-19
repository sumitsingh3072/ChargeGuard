import base64
import hashlib
import json
import secrets

from cryptography.fernet import Fernet

from app.config import settings
from app.db import Conn
from app.errors import Problem


def new_token() -> str:
    return secrets.token_urlsafe(32)


def token_hash(token: str) -> str:
    """Only the hash is stored, so a leaked table can't be used to sign in."""
    return hashlib.sha256(token.encode()).hexdigest()


def _box() -> Fernet:
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(settings().secret_key.encode()).digest()))


def seal(keys: dict) -> bytes:
    return _box().encrypt(json.dumps(keys).encode())


def unseal(secret: bytes) -> dict:
    return json.loads(_box().decrypt(secret))


async def count(conn: Conn, key: str, seconds: int) -> int:
    """Adds one to a counter and returns it. Counters start again every `seconds`."""
    return await conn.fetchval(
        """insert into counters (key, starts_at) values ($1, to_timestamp(floor(extract(epoch from now()) / $2::int) * $2::int))
           on conflict (key, starts_at) do update set n = counters.n + 1 returning n""",
        key,
        seconds,
    )


async def limit(conn: Conn, key: str, most: int, seconds: int) -> None:
    if await count(conn, key, seconds) > most:
        raise Problem(429, "slow_down", "Too many tries. Wait a few minutes and try again.")
