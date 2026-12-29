# ChargeGuard API

One FastAPI service and one PostgreSQL schema. It collects disputes from PayPal and Razorpay, gathers proof, drafts a reply with Gemini and sends it after the owner approves.

## Run it

```
uv sync
copy .env.example .env
uv run uvicorn app.main:app --reload
```

Any PostgreSQL works for local use. Tables are created on first start. Without a Neon Auth address only the demo store opens, and without a Gemini key replies come from a template.

## Check it

```
uv run ruff check .
uv run ruff format --check .
```

## Where things are

| Path | What it does |
|---|---|
| `app/main.py` | Addresses, sessions, size limits |
| `app/auth.py`, `app/neon_auth.py` | Sign-in steps, calls to Neon Auth |
| `app/read.py` | Blocks a screen can ask for |
| `app/actions.py` | Every change, and protection against repeated requests |
| `app/cases.py`, `app/service.py` | Bringing disputes in, matching orders, drafting |
| `app/playbook.py` | Proof needed for each reason, template replies |
| `app/writer.py` | Gemini, and the checks on its answer |
| `app/replies.py`, `app/packet.py` | Approve, undo, send, and the PDF for the bank |
| `app/gateways/` | One file per gateway, same interface |
| `app/jobs.py`, `app/hourly.py` | Job queue in PostgreSQL, hourly check |
| `app/aws.py` | The two AWS Lambda functions: API and worker |
| `migrations/` | Numbered SQL files, run once each: at start on your computer, before each deploy online |

## Adding a gateway

Write a class like the ones in `app/gateways/` and add it to `REAL`. The steps to check first are in [the checklist](../docs/gateway-integration-checklist.md).

Setup and deployment: [docs/setup.md](../docs/setup.md). Design: [docs/backend-plan.md](../docs/backend-plan.md).
