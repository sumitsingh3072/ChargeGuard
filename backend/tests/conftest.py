import os

os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL", "postgresql://postgres@127.0.0.1:55432/chargeguard_test")
os.environ["SITE_URL"] = "http://localhost:3000"
os.environ["JOB_SECRET"] = "test-job-secret"
os.environ["PUBLIC_URL"] = "https://api.example.com"
os.environ["SUPABASE_URL"] = "https://test.supabase.co"
os.environ["SUPABASE_ANON_KEY"] = "test-anon"
for name in ("GEMINI_API_KEY", "RESEND_API_KEY"):
    os.environ[name] = ""

import asyncpg
import httpx
import pytest
import pytest_asyncio

from app import db, jobs, supabase, writer
from app.config import settings
from app.gateways import base
from app.main import app
from tests.fakes import FakeGemini, FakePayPal, FakeRazorpay, FakeSupabase


@pytest_asyncio.fixture(scope="session", autouse=True)
async def database():
    conn = await asyncpg.connect(os.environ["DATABASE_URL"])
    assert "test" in await conn.fetchval("select current_database()")
    await conn.execute("drop schema if exists chargeguard cascade; drop schema public cascade; create schema public")
    await conn.close()
    await db.start()
    yield
    await db.stop()


@pytest_asyncio.fixture(autouse=True)
async def clean(monkeypatch):
    """Each test starts empty. Jobs only run when a test says so."""
    monkeypatch.setattr(jobs, "wake", lambda after=0: None)
    async with db.connect() as conn:
        await conn.execute("truncate stores, counters, jobs cascade")


def browser() -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")


@pytest_asyncio.fixture
async def demo():
    async with browser() as c:
        assert (await c.post("/v1/auth", json={"type": "open_demo"})).json()["status"] == "signed_in"
        yield c


@pytest.fixture
def accounts(monkeypatch):
    fake = FakeSupabase()
    monkeypatch.setattr(supabase, "transport", httpx.MockTransport(fake))
    return fake


@pytest_asyncio.fixture
async def owner(accounts):
    """A confirmed account that has not been set up."""
    async with browser() as c:
        await join(c, accounts, "owner@example.com")
        yield c


async def join(c: httpx.AsyncClient, accounts: FakeSupabase, email: str) -> None:
    await c.post("/v1/auth", json={"type": "sign_up", "name": "Asha", "email": email, "password": "long-enough-1"})
    answer = await c.post("/v1/auth", json={"type": "confirm_email", "email": email, "code": accounts.inbox[email][1]})
    assert answer.json()["status"] == "signed_in", answer.text


@pytest.fixture
def gemini(monkeypatch):
    fake = FakeGemini()
    monkeypatch.setattr(writer, "transport", httpx.MockTransport(fake))
    monkeypatch.setattr(settings(), "gemini_api_key", "test-gemini")
    return fake


@pytest.fixture
def razorpay(monkeypatch):
    fake = FakeRazorpay()
    monkeypatch.setattr(base, "transport", httpx.MockTransport(fake))
    return fake


@pytest.fixture
def paypal(monkeypatch):
    fake = FakePayPal()
    monkeypatch.setattr(base, "transport", httpx.MockTransport(fake))
    return fake
