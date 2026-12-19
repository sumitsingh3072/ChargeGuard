# ChargeGuard API

One FastAPI service and one PostgreSQL schema. It collects disputes from PayPal and Razorpay, gathers proof, drafts a reply with Gemini and sends it after the owner approves.

## Run it

```
uv sync
copy .env.example .env
uv run uvicorn app.main:app --reload
```

Any PostgreSQL works for local use. Tables are created on first start. Without Supabase keys only the demo store opens, and without a Gemini key replies come from a template.

## Check it

```
uv run ruff check .
uv run pytest
```

The tests need a PostgreSQL database with `test` in its name. **They empty it.** Set its address in `TEST_DATABASE_URL`. PayPal, Razorpay, Supabase and Gemini are replaced by stand-ins from `tests/fakes.py`.

To click through everything without any keys, run `uv run python -m tests.stand_in` instead of the API. It uses the same test database, in a schema of its own, and expects the site on port 3300.

## Where things are

| Path | What it does |
|---|---|
| `app/main.py` | Addresses, sessions, size limits |
| `app/auth.py`, `app/supabase.py` | Sign-in steps, calls to Supabase Auth |
| `app/read.py` | Blocks a screen can ask for |
| `app/actions.py` | Every change, and protection against repeated requests |
| `app/cases.py`, `app/service.py` | Bringing disputes in, matching orders, drafting |
| `app/playbook.py` | Proof needed for each reason, template replies |
| `app/writer.py` | Gemini, and the checks on its answer |
| `app/replies.py`, `app/packet.py` | Approve, undo, send, and the PDF for the bank |
| `app/gateways/` | One file per gateway, same interface |
| `app/jobs.py`, `app/hourly.py` | Job queue in PostgreSQL, hourly check |
| `migrations/` | Numbered SQL files, run once each at start |

## Adding a gateway

Write a class like the ones in `app/gateways/`, add it to `REAL`, and add it to the shared tests in `tests/test_gateways.py`. The steps to check first are in [the checklist](../docs/gateway-integration-checklist.md).

Setup and deployment: [docs/setup.md](../docs/setup.md). Design: [docs/backend-plan.md](../docs/backend-plan.md).
