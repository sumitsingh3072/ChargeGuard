"""Accounts and sessions. POST /v1/auth. Neon Auth checks who someone is, then this API gives the browser its own cookie."""

from base64 import urlsafe_b64decode, urlsafe_b64encode
from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal
from uuid import UUID

from fastapi import Request, Response
from pydantic import Field, StringConstraints

from app import demo, neon_auth
from app.actions import Email, Short
from app.config import settings
from app.db import Conn, connect, transaction
from app.errors import Problem
from app.read import Block
from app.security import limit, new_token, token_hash

COOKIE = "cg_session"
STAY = timedelta(days=30)
GOOGLE_COOKIE = "cg_google"  # Ties a trip to Google to the browser that started it.
Password = Annotated[str, StringConstraints(min_length=8, max_length=72)]
Code = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^\d{6,10}$")]

CHECK_EMAIL = {"status": "check_email"}


class SignUp(Block):
    type: Literal["sign_up"]
    name: Short
    email: Email
    password: Password


class ConfirmEmail(Block):
    type: Literal["confirm_email"]
    email: Email
    code: Code


class ResendEmail(Block):
    type: Literal["resend_email"]
    email: Email


class LogIn(Block):
    type: Literal["log_in"]
    email: Email
    password: Annotated[str, StringConstraints(max_length=200)]


class LogOut(Block):
    type: Literal["log_out"]


class AskReset(Block):
    type: Literal["ask_reset"]
    email: Email


class SetPassword(Block):
    type: Literal["set_password"]
    email: Email
    code: Code
    password: Password


class Google(Block):
    type: Literal["google"]


class GoogleBack(Block):
    type: Literal["google_back"]
    verifier: Annotated[str, StringConstraints(min_length=1, max_length=500)]


class OpenDemo(Block):
    type: Literal["open_demo"]


AuthRequest = Annotated[
    SignUp | ConfirmEmail | ResendEmail | LogIn | LogOut | AskReset | SetPassword | Google | GoogleBack | OpenDemo,
    Field(discriminator="type"),
]


async def session_of(conn: Conn, request: Request) -> dict | None:
    token = request.cookies.get(COOKIE)
    if not token:
        return None
    row = await conn.fetchrow(
        """select s.store_id, st.demo from sessions s join stores st on st.id = s.store_id
           where s.token_hash = $1 and s.expires_at > now() and (st.expires_at is null or st.expires_at > now())""",
        token_hash(token),
    )
    return dict(row) if row else None


async def current_store(request: Request) -> str:
    """The store this request may touch. Every query after this is limited to it."""
    async with connect() as conn:
        session = await session_of(conn, request)
    if not session:
        raise Problem(401, "signed_out", "Log in to continue.")
    return session["store_id"]


async def _start(conn: Conn, request: Request, response: Response, store: str, user: UUID | None, stay: timedelta = STAY) -> None:
    """Gives the browser a new session and ends the one it had."""
    await _end(conn, request)
    token = new_token()
    await conn.execute(
        "insert into sessions (token_hash, store_id, user_id, expires_at) values ($1, $2, $3, $4)",
        token_hash(token),
        store,
        user,
        datetime.now(UTC) + stay,
    )
    response.set_cookie(COOKIE, token, max_age=int(stay.total_seconds()), httponly=True, secure=settings().live, samesite="lax", path="/")


async def _end(conn: Conn, request: Request) -> None:
    if token := request.cookies.get(COOKIE):
        await conn.execute("delete from sessions where token_hash = $1", token_hash(token))


async def _enter(request: Request, response: Response, signed_in: dict, end_others: bool = False) -> dict:
    """Signs in the person Neon Auth confirmed. Their store is made the first time they come here."""
    person = signed_in["user"]
    user, email = UUID(person["id"]), person["email"]
    async with transaction() as conn:
        await conn.execute("select pg_advisory_xact_lock(hashtext($1))", person["id"])  # Two tabs must not make two stores.
        store = await conn.fetchval("select store_id from users where id = $1", user)
        if not store:
            name = str(person.get("name") or email.split("@")[0]).strip()[:100]
            store = await demo.new_store(conn, f"{name}’s store", name, email)
            await conn.execute("insert into users (id, store_id) values ($1, $2)", user, store)
        if end_others:
            await conn.execute("delete from sessions where user_id = $1", user)
        await _start(conn, request, response, store, user)
        done = await conn.fetchval("select setup_done from stores where id = $1", store)
    return {"status": "signed_in", "next": "/dashboard" if done else "/setup"}


async def _limit(*rules: tuple[str, int, int]) -> None:
    """Counted on their own, so a refused try still counts."""
    async with connect() as conn:
        for key, most, seconds in rules:
            await limit(conn, key, most, seconds)


def _weak() -> Problem:
    return Problem(422, "invalid", "Choose a stronger password.", {"password": "Choose a stronger password"})


async def run(ask, request: Request, response: Response, ip: str) -> dict:
    email = ask.email.lower() if hasattr(ask, "email") else ""
    match ask:
        case SignUp():
            await _limit((f"signup:{ip}", 10, 3600))
            try:
                answer = await neon_auth.sign_up(email, ask.password, ask.name)
            except neon_auth.Refused as e:
                if e.code.startswith("PASSWORD_"):
                    raise _weak() from e
                if e.code.startswith("USER_ALREADY_EXISTS"):
                    raise Problem(
                        409, "taken", "This email already has an account.", {"email": "This email already has an account. Log in instead."}
                    ) from e
                raise Problem(422, "invalid", "This email can’t be used.", {"email": "Try a different email address"}) from e
            # Neon Auth signs people in at once when its email check is turned off.
            return await _enter(request, response, answer) if answer.get("token") else CHECK_EMAIL

        case ConfirmEmail():
            await _limit((f"code:{ip}", 30, 3600), (f"code:{email}", 10, 3600))
            return await _enter(request, response, await _with_code(neon_auth.confirm(email, ask.code)))

        case ResendEmail():
            await _limit((f"resend:{ip}", 10, 3600), (f"resend:{email}", 5, 3600))
            return await _same_answer(neon_auth.resend(email))

        case LogIn():
            await _limit((f"login:{ip}", 30, 900), (f"login:{email}", 10, 900))
            try:
                answer = await neon_auth.log_in(email, ask.password)
            except neon_auth.Refused as e:
                if e.code == "EMAIL_NOT_VERIFIED":
                    return await _same_answer(neon_auth.resend(email))
                raise Problem(401, "wrong", "That email and password don’t match.") from e
            return await _enter(request, response, answer)

        case LogOut():
            async with connect() as conn:
                await _end(conn, request)
            response.delete_cookie(COOKIE, path="/", httponly=True, secure=settings().live, samesite="lax")
            return {"status": "done"}

        case AskReset():
            await _limit((f"reset:{ip}", 10, 3600), (f"reset:{email}", 5, 3600))
            return await _same_answer(neon_auth.ask_reset(email))

        case SetPassword():
            await _limit((f"code:{ip}", 30, 3600), (f"code:{email}", 10, 3600))
            await _with_code(neon_auth.reset(email, ask.code, ask.password))
            try:
                answer = await neon_auth.log_in(email, ask.password)
            except neon_auth.Refused as e:
                raise Problem(401, "wrong", "Your password is changed. Log in with it.") from e
            return await _enter(request, response, answer, end_others=True)

        case Google():
            await _limit((f"google:{ip}", 30, 900))
            try:
                url, proof = await neon_auth.google_start()
            except neon_auth.Refused as e:
                raise Problem(503, "no_google", "Google sign-in isn’t available right now. Use your email instead.") from e
            kept = urlsafe_b64encode(proof.encode()).decode()
            response.set_cookie(GOOGLE_COOKIE, kept, max_age=600, httponly=True, secure=settings().live, samesite="lax", path="/")
            return {"status": "go", "url": url}

        case GoogleBack():
            await _limit((f"google:{ip}", 30, 900))
            failed = Problem(401, "google_failed", "Signing in with Google didn’t work. Try again.")
            try:
                proof = urlsafe_b64decode(request.cookies.get(GOOGLE_COOKIE, "")).decode()
                if not proof:
                    raise failed
                answer = await neon_auth.google_finish(ask.verifier, proof)
            except (neon_auth.Refused, ValueError) as e:
                raise failed from e
            if answer["user"].get("emailVerified") is not True:
                raise failed
            response.delete_cookie(GOOGLE_COOKIE, path="/", httponly=True, secure=settings().live, samesite="lax")
            return await _enter(request, response, answer)

        case OpenDemo():
            async with connect() as conn:
                session = await session_of(conn, request)
            if not session or not session["demo"]:
                await _limit((f"demo:{ip}", 20, 3600), ("demo:all", 300, 3600))
                async with transaction() as conn:
                    store = await demo.open_demo(conn)
                    await _start(conn, request, response, store, None, timedelta(hours=demo.DEMO_HOURS))
            return {"status": "signed_in", "next": "/dashboard"}


async def _with_code(checking):
    try:
        return await checking
    except neon_auth.Refused as e:
        if e.code.startswith("PASSWORD_"):
            raise _weak() from e
        raise Problem(410, "code_expired", "That code is wrong or has expired.", {"code": "Wrong or expired. Ask for a new one."}) from e


async def _same_answer(sending) -> dict:
    """Says the same thing whether or not the account exists, so nobody can find out who has one."""
    try:
        await sending
    except neon_auth.Refused:
        pass
    return CHECK_EMAIL
