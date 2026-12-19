"""The real API with stand-ins for every outside service, for the browser tests and for trying the app without keys.

Run it with: uv run python -m tests.stand_in
It works in a schema of its own and empties it at each start.
"""

import asyncio
import os
import re

import asyncpg

SCHEMA = "chargeguard_browser"
DATABASE = os.environ.get("TEST_DATABASE_URL", "postgresql://postgres@127.0.0.1:55432/chargeguard_test")
SITE = os.environ.get("STAND_IN_SITE", "http://localhost:3300")

os.environ.update(
    DATABASE_URL=DATABASE,
    DATABASE_SCHEMA=SCHEMA,
    SITE_URL=SITE,
    PUBLIC_URL="https://api.example.com",
    SUPABASE_URL="https://test.supabase.co",
    SUPABASE_ANON_KEY="test-anon",
    GEMINI_API_KEY="test-gemini",
    RESEND_API_KEY="",
)

import httpx
import uvicorn

from app import auth, supabase, writer
from app.gateways import base
from app.main import app
from tests.fakes import FakeGemini, FakePayPal, FakeRazorpay, FakeSupabase

accounts, razorpay, paypal = FakeSupabase(), FakeRazorpay(), FakePayPal()


class Gemini(FakeGemini):
    """Quotes the first proof it is given, so the API's own checks on the answer accept it."""

    def __call__(self, request: httpx.Request) -> httpx.Response:
        case = httpx.Response(200, content=request.content).json()["input"][-1]["text"]
        proof = re.search(r'<proof id="([^"]+)"[^>]*>\n(.+)', case)
        self.draft = {
            "reply": "The order was paid for and sent. The attached proof shows each step.",
            "quotes": [{"proof_id": proof[1], "words": proof[2]}] if proof else [],
            "missing": [],
        }
        return super().__call__(request)


supabase.transport = httpx.MockTransport(accounts)
writer.transport = httpx.MockTransport(Gemini())
base.transport = httpx.MockTransport(lambda request: (paypal if "paypal" in request.url.host else razorpay)(request))


async def no_limit(*_) -> None:
    """Every browser test comes from one address. The limits have tests of their own."""


auth.limit = no_limit


@app.get("/stand-in/code")
async def code(email: str) -> dict:
    """What the email would have said."""
    return {"code": accounts.inbox[email][1]}


async def empty() -> None:
    conn = await asyncpg.connect(DATABASE)
    name = await conn.fetchval("select current_database()")
    if "test" not in name:
        raise SystemExit(f"The database is called {name}. Use one with “test” in its name.")
    await conn.execute(f"drop schema if exists {SCHEMA} cascade")
    await conn.close()


if __name__ == "__main__":
    asyncio.run(empty())
    uvicorn.run(app, host="127.0.0.1", port=8000, log_level="warning")
