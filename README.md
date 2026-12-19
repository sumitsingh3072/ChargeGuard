# ChargeGuard

One inbox for payment disputes. ChargeGuard brings in disputes from your payment gateways, collects the proof, and writes the reply to the bank. You read it, change what you like, and slide to send.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dashboard-dark.webp">
  <img src="docs/screenshots/dashboard.webp" alt="Dashboard with the next reply due, results per month and the list of open disputes">
</picture>

When a customer disputes a payment, the store has a few days to answer with proof. Miss the date and the money is gone. Stores that sell in India and abroad often have this spread over several gateways, each with its own dashboard and deadlines.

## What it does

- **One list, nearest deadline first**, across gateways and currencies.
- **The right proof for each reason.** A missing parcel needs tracking. A double charge needs both payment records. Missing pieces are named, so you can add them.
- **A drafted reply.** Gemini writes it from the proof only. Drafts with quotes or numbers that aren't in the proof are thrown away, and a plain template is used instead.
- **Nothing leaves without you.** You approve each reply and have 10 seconds to undo. What was sent is kept exactly as it was.
- **A demo store** with sample disputes. No account needed.

| | Status |
|---|---|
| PayPal, Razorpay | Connect with test keys. So far checked with stand-ins, not with real accounts |
| Orders from a CSV file, or typed in | Works |
| Stripe, PhonePe, Shopify, WooCommerce, WhatsApp | Sample data only |

<p>
  <img src="docs/screenshots/dispute.webp" width="66%" alt="A dispute with the customer's claim, the drafted reply and the slider to send it">
  <img src="docs/screenshots/dispute-phone.webp" width="31%" alt="The same dispute on a phone">
</p>

## How it's built

![Architecture: the browser talks to one FastAPI service, which uses Supabase for data and sign-in](docs/architecture.svg)

| Part | Made with |
|---|---|
| Site | Next.js 15, React 19, Tailwind CSS 4 |
| API | Python, FastAPI, asyncpg |
| Data, files, job queue | PostgreSQL on Supabase |
| Sign-in | Supabase Auth, called by the API only |
| Replies | Gemini |

It is made to fit in free hosting, so it stays small:

- **No Redis or Celery.** Jobs, rate limits and duplicate checks are PostgreSQL tables. A job is saved in the same transaction as the change that needs it, so neither can get lost without the other.
- **One read per screen.** A screen names the blocks it needs in `POST /v1/read`, and only those come back.
- **Safe to repeat.** The same action or webhook arriving twice runs once.
- **Gateway keys are encrypted**, and sign-in tokens never reach the browser's code.
- **It can sleep.** The container uses about 90 MB of memory, and an hourly call picks up anything it missed.

More in [the backend design](docs/backend-plan.md).

## Try it on your computer

You need [uv](https://docs.astral.sh/uv/), Node.js 20 or newer, and PostgreSQL. With Docker, this starts a database:

```
docker run -d --name chargeguard-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=chargeguard -p 5432:5432 postgres:17
```

Start the API:

```
cd backend
uv sync
uv run uvicorn app.main:app --port 8000
```

In a second terminal, start the site:

```
cd frontend
npm install
npm run dev
```

Open http://localhost:3000 and choose **Open the demo store**. This works without any keys. For accounts, Gemini, real test gateways and hosting, follow [the setup guide](docs/setup.md).

## Tests

- **Backend:** 71 tests run against a real PostgreSQL, with stand-ins for PayPal, Razorpay, Supabase and Gemini. See [backend](backend/README.md#check-it).
- **Browser:** the built site and the real API together, on desktop and phone sizes. They cover signing up, setup, approving, undoing, uploads, settings and password reset, and check that every screen fits in light and dark. See [frontend](frontend/README.md#browser-tests).
- **GitHub Actions** runs both on every push to `main` and every pull request, and builds the Docker image.

## Folders

| Folder | What's inside |
|---|---|
| [`backend`](backend/README.md) | API, jobs, gateways |
| [`frontend`](frontend/README.md) | Site |
| [`docs`](docs) | Setup guide, backend design, checklist for adding a gateway |

Customers and orders in the pictures are made up.
