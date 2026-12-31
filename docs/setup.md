# Setup

What to do by hand, in order. Use test keys only. Never paste a key into a chat or commit it.

## 1. Neon (database and sign-in)

1. console.neon.tech: create a project named `chargeguard` in **AWS Asia Pacific (Singapore)**, with **Postgres database** and **Better Auth** (Neon Auth) turned on.
2. **Connect**: copy the connection string. This is `DATABASE_URL`. With or without "Pooled connection" both work, as the API always uses the direct address.
3. **Auth**: copy the Auth URL (it ends in `/auth`). This is `NEON_AUTH_BASE_URL`.
4. In the Auth settings, turn on email verification at sign-up, by **verification code**, not link.
5. Under trusted domains, add the site's address, for example `https://chargeguard.sumitsingh.org`, with no slash at the end. Sign-in fails without it.
6. For **Continue with Google**, turn on the Google provider in the Auth settings. Neon's shared keys work, but Google's screen then says "Neon Auth". To show your own name, make an OAuth client (type **Web application**) in Google Cloud with `NEON_AUTH_BASE_URL` followed by `/callback/google` as the redirect address, and paste its ID and secret into Neon.

ChargeGuard keeps its tables in its own schema, `chargeguard`. The deploy creates them.

## 2. AWS (once per account)

Sign in to the AWS console, pick the region **Singapore (ap-southeast-1)**, open **CloudShell**, and paste:

```bash
curl -fsSL https://raw.githubusercontent.com/sumitsingh3072/ChargeGuard/main/infra/bootstrap.yaml -o chargeguard.yaml && aws cloudformation deploy --stack-name chargeguard-bootstrap --template-file chargeguard.yaml --capabilities CAPABILITY_NAMED_IAM --parameter-overrides GitHubOwner=sumitsingh3072 GitHubRepo=ChargeGuard CreateGitHubProvider=false && aws cloudformation describe-stacks --stack-name chargeguard-bootstrap --query "Stacks[0].Outputs[0].OutputValue" --output text
```

The last line printed is `AWS_ROLE_ARN`. Only this repository's `main` branch can use that role, and no AWS keys are stored anywhere.

`CreateGitHubProvider=false` is for an account where another project has already connected GitHub. In a new account, leave it out.

## 3. GitHub (Settings, Secrets and variables, Actions)

| Secrets tab | Value |
|---|---|
| `DATABASE_URL` | from step 1 |
| `NEON_AUTH_BASE_URL` | from step 1 |
| `SECRET_KEY` | a random string of 32 characters or more. Keep it safe: if it changes, saved gateway keys can’t be read and everyone has to connect again |
| `GEMINI_API_KEY` | from https://aistudio.google.com/apikey. Without it, replies come from a template |
| `RESEND_API_KEY` | optional, for alert emails. See step 7 |

| Variables tab | Value |
|---|---|
| `AWS_ROLE_ARN` | from step 2 |
| `SITE_URL` | the site's address, for example `https://chargeguard.sumitsingh.org`. Requests from any other site are refused |
| `MAIL_FROM`, `AWS_REGION`, `PROJECT_NAME` | optional |

Then **Actions, Backend, Run workflow**. The finished run's summary shows the API address.

On the free tier Google may use what you send to Gemini to improve its products, so keep to test data. The sample disputes never go to Gemini.

## 4. Vercel

1. Import the repository with root directory `frontend`.
2. Add `API_URL` with the API address from step 3, then deploy. After changing it, deploy again, as it is read when the site is built.
3. **Settings, Domains**: add the site's address, and create the DNS record Vercel shows.

## 5. Run it on your computer

Copy `backend/.env.example` to `backend/.env`, then in two terminals:

```
cd backend
uv run uvicorn app.main:app --port 8000
```

```
cd frontend
npm run dev
```

Open http://localhost:3000. Jobs run inside the API here, so no queue is needed. To run the hourly check by hand, use `uv run python -m app.hourly`.

## 6. Connect a gateway

Do this in the app, with your own account. A demo store only takes demo details.

- **PayPal:** developer.paypal.com, **Sandbox, Apps & Credentials**. Copy the client ID and secret. Updates are set up for you once the site is online. To make a dispute, pay with a sandbox buyer account, then open one in the sandbox Resolution Centre.
- **Razorpay:** dashboard in test mode, **Account & Settings, API Keys**. After connecting, press **Get updates the moment they happen** in ChargeGuard and copy the two values into Razorpay’s webhook page.

## 7. Alert emails (optional)

Create a key at resend.com and set `RESEND_API_KEY`. Without your own domain, Resend only delivers to your own address. With one, also set `MAIL_FROM`.

## Moving to another AWS account

Repeat step 2 there, change `AWS_ROLE_ARN` in GitHub, run the workflow, and set the new API address in Vercel. The data stays in Neon. Webhook addresses don't change, because they go through the site. Then delete the `chargeguard` stack in the old account, so its hourly check stops.
