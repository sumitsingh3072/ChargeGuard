# Setup

What to do by hand, in order. Use test keys only. Never paste a key into a chat or commit it.

For local work, put the values in `backend/.env` (copy `backend/.env.example`). Online, add them as variables in Railway.

## 1. Supabase, shared with Proofed

Yes, one project works for both. ChargeGuard keeps its tables in its own schema, `chargeguard`, and creates them on first start.

1. Open your Proofed project in Supabase.
2. **Connect**, then **Session pooler** (port 5432). Copy the address into `DATABASE_URL` and fill in the database password. Port 6543 will not work.
3. **Project Settings, API keys.** Copy the project URL into `SUPABASE_URL` and the `anon` (or publishable) key into `SUPABASE_ANON_KEY`. The `service_role` key is not needed.
4. **Authentication, Emails.** Both the **Confirm signup** and **Reset password** templates must contain `{{ .Token }}`. Proofed already changed the first one. Change the second one now, for example: `Your code is {{ .Token }}`.
5. Keep **Confirm email** turned on.
6. Do not add `chargeguard` to the exposed schemas under **Data API**. Only the API should reach it.

What sharing means:

- One account works in both apps. Changing the password in one changes it in the other.
- Someone who already has a Proofed account should press **Log in** in ChargeGuard, not sign up.
- Pausing sign-ups in Proofed pauses them in ChargeGuard too.
- Deleting a login in Supabase removes it from both apps.
- Email templates, the 500 MB of space and the 15 pooled connections are shared. ChargeGuard uses at most 4 connections and 150 MB of files.
- Supabase’s built-in email only reaches members of your own Supabase team, a few per hour. For other people, add your own sender under **Authentication, Emails, SMTP Settings**. The demo store needs no email.

## 2. Gemini

1. Create a key at https://aistudio.google.com/apikey and put it in `GEMINI_API_KEY`.
2. The daily limit belongs to the Google project. Use a different Google project from Proofed’s if they should not share it.

On the free tier Google may use what you send to improve its products, so keep to test data. The sample disputes never go to Gemini.

## 3. Secrets

Make two different values for `SECRET_KEY` and `JOB_SECRET`. Run this twice:

```
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Keep `SECRET_KEY` safe. If it changes, saved gateway keys can’t be read and everyone has to connect again.

## 4. Run it on your computer

Set `SITE_URL=http://localhost:3000` in `backend/.env`, then in two terminals:

```
cd backend
uv run uvicorn app.main:app --port 8000
```

```
cd frontend
npm run dev
```

Open http://localhost:3000.

## 5. Put it online

**API on Railway**

1. New project from your GitHub repository, with root directory `backend`. It picks up the Dockerfile and `railway.json`.
2. Choose the region closest to your Supabase project.
3. Add the variables from `.env.example`. Set `SITE_URL` to the Vercel address without a slash at the end, and `PUBLIC_URL` to the address Railway gives you.

**Site on Vercel**

1. Import the repository with root directory `frontend`.
2. Add `API_URL` with the Railway address, then deploy. After changing it, deploy again, as it is read when the site is built.

If you add your own domain later, change `SITE_URL` to match. Requests from any other address are refused.

**Hourly check on cron-job.org**

1. New job, every hour, method `POST`, address `https://<railway address>/v1/jobs/run`.
2. Add a header: `Authorization` with the value `Bearer <JOB_SECRET>`.

It finds missed disputes, sends reminders and deletes old demo stores. It also keeps the Supabase project from pausing.

## 6. Connect a gateway

Do this in the app, with your own account. A demo store only takes demo details.

- **PayPal:** developer.paypal.com, **Sandbox, Apps & Credentials**. Copy the client ID and secret. Updates are set up for you once `PUBLIC_URL` is online. To make a dispute, pay with a sandbox buyer account, then open one in the sandbox Resolution Centre.
- **Razorpay:** dashboard in test mode, **Account & Settings, API Keys**. After connecting, press **Get updates the moment they happen** in ChargeGuard and copy the two values into Razorpay’s webhook page.

## 7. Alert emails (optional)

Create a key at resend.com and set `RESEND_API_KEY`. Without your own domain, Resend only delivers to your own address. With one, also set `MAIL_FROM`.
