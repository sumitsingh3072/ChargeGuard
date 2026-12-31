"""Neon Auth: it keeps the passwords and sends the codes. Only this server talks to it, so the website never holds its tokens."""

import httpx

from app.config import settings
from app.errors import Problem

# Tests swap this for a stand-in.
transport: httpx.AsyncBaseTransport | None = None

DOWN = "Signing in isn’t working right now. Try again in a minute."


class Refused(Exception):
    """Neon Auth said no. `code` is its name for the reason."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


async def _call(path: str, body: dict) -> dict:
    return (await _ask("POST", path, json=body))[0]


async def _ask(method: str, path: str, cookie: str = "", **sent) -> tuple[dict, httpx.Response]:
    base = settings().neon_auth_base_url
    if not base:
        raise Problem(503, "no_accounts", "Accounts aren’t set up here yet. You can still open the demo store.")
    try:
        async with httpx.AsyncClient(timeout=12, transport=transport) as http:
            # Neon only answers sites on its list of trusted domains.
            headers = {"Origin": settings().site_url} | ({"Cookie": cookie} if cookie else {})
            answer = await http.request(method, f"{base.rstrip('/')}/{path}", headers=headers, **sent)
        data = answer.json() if answer.content else {}
    except (httpx.HTTPError, ValueError) as e:
        raise Problem(503, "unreachable", DOWN) from e
    code = str((data or {}).get("code") or answer.status_code)
    if answer.status_code == 429:
        raise Problem(429, "slow_down", "Too many tries. Wait a few minutes and try again.")
    if answer.status_code >= 500 or code == "INVALID_ORIGIN":
        raise Problem(503, "unreachable", DOWN)
    if answer.is_error:
        raise Refused(code)
    return data or {}, answer


async def sign_up(email: str, password: str, name: str) -> dict:
    """The answer holds a token only when Neon's email check is turned off."""
    return await _call("sign-up/email", {"email": email, "password": password, "name": name})


async def log_in(email: str, password: str) -> dict:
    return await _call("sign-in/email", {"email": email, "password": password})


async def confirm(email: str, code: str) -> dict:
    """Checks the code from a sign-up. Answers with the person."""
    return await _call("email-otp/verify-email", {"email": email, "otp": code})


async def resend(email: str) -> None:
    await _call("email-otp/send-verification-otp", {"email": email, "type": "email-verification"})


async def ask_reset(email: str) -> None:
    await _call("email-otp/request-password-reset", {"email": email})


async def reset(email: str, code: str, password: str) -> None:
    await _call("email-otp/reset-password", {"email": email, "otp": code, "password": password})


async def google_start() -> tuple[str, str]:
    """Google's address to send the browser to, and the cookies that prove the same browser came back."""
    back = f"{settings().site_url}/google"
    body = {"provider": "google", "callbackURL": back, "errorCallbackURL": back, "disableRedirect": True}
    data, answer = await _ask("POST", "sign-in/social", json=body)
    pairs = [c.split(";", 1)[0].strip() for c in answer.headers.get_list("set-cookie")]
    proof = "; ".join(p for p in pairs if p.startswith("__Secure-neon-auth."))
    url = str(data.get("url") or "")
    if not proof or not url.startswith("https://"):
        raise Refused("NO_GOOGLE")
    return url, proof


async def google_finish(verifier: str, proof: str) -> dict:
    """Swaps the one-time code from the address for the person. It only works with the cookies from the start."""
    data, _ = await _ask("GET", "get-session", cookie=proof, params={"neon_auth_session_verifier": verifier})
    if not data.get("user"):
        raise Refused("NO_SESSION")
    return data
