"""Supabase Auth: it keeps the passwords and sends the codes. Only this server talks to it, so the website never holds its tokens."""

import httpx

from app.config import settings
from app.errors import Problem

# Tests swap this for a stand-in.
transport: httpx.AsyncBaseTransport | None = None


class Refused(Exception):
    """Supabase said no. `code` is its name for the reason."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def ready() -> bool:
    return bool(settings().supabase_url and settings().supabase_anon_key)


async def _call(path: str, body: dict | None = None, token: str | None = None, method: str = "POST") -> dict:
    if not ready():
        raise Problem(503, "no_accounts", "Accounts aren’t set up here yet. You can still open the demo store.")
    key = settings().supabase_anon_key
    headers = {"apikey": key, "Authorization": f"Bearer {token or key}"}
    try:
        async with httpx.AsyncClient(timeout=12, transport=transport) as http:
            url = f"{settings().supabase_url.rstrip('/')}/auth/v1/{path}"
            answer = await http.request(method, url, headers=headers, json=body)
        data = answer.json() if answer.content else {}
    except (httpx.HTTPError, ValueError) as e:
        raise Problem(503, "unreachable", "Signing in isn’t working right now. Try again in a minute.") from e
    if answer.status_code == 429:
        raise Problem(429, "slow_down", "Too many tries. Wait a few minutes and try again.")
    if answer.status_code >= 500:
        raise Problem(503, "unreachable", "Signing in isn’t working right now. Try again in a minute.")
    if answer.is_error:
        raise Refused(str(data.get("error_code") or data.get("code") or answer.status_code))
    return data


async def sign_up(email: str, password: str, name: str) -> dict:
    return await _call("signup", {"email": email, "password": password, "data": {"name": name}})


async def log_in(email: str, password: str) -> dict:
    return await _call("token?grant_type=password", {"email": email, "password": password})


async def check_code(email: str, code: str, kind: str) -> dict:
    """`kind` is signup or recovery. Answers with a signed-in user."""
    return await _call("verify", {"type": kind, "email": email, "token": code})


async def resend(email: str) -> None:
    await _call("resend", {"type": "signup", "email": email})


async def ask_reset(email: str) -> None:
    await _call("recover", {"email": email})


async def change_password(token: str, password: str) -> None:
    await _call("user", {"password": password}, token, "PUT")


async def log_out_everywhere(token: str) -> None:
    await _call("logout?scope=global", None, token)
