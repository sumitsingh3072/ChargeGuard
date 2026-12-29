# ChargeGuard backend

> The hosting has changed since this was written: the API and a worker run on AWS Lambda, and the database and sign-in are on Neon, in a project of their own. Where this page says Railway, Supabase, cron-job.org or `POST /v1/jobs/run`, see [setup.md](setup.md) for what is used now. Uploads are 4 MB at most.

Status: built and tested with stand-ins for the outside services. No real PayPal, Razorpay, Supabase or Gemini call has been made yet. To run it, see [setup.md](setup.md).

## In short

Every screen opens with **one read call or none**. Screens use two flexible endpoints: `POST /v1/read` returns only the blocks named in the request, and `POST /v1/actions` does what its `type` says. Sign-in and files keep their own endpoints, because they need different limits and formats.

The whole backend is **one small service and one database**, sized for free hosting. The database and sign-in share a Supabase project with Proofed.

![Architecture](architecture.svg)

## Endpoints

| Endpoint | Used by | How it works |
| --- | --- | --- |
| `POST /v1/read` | Every screen | Name the blocks you need. Only those come back. |
| `POST /v1/actions` | Every change | `type` picks the action. Add `read` to get fresh blocks in the same answer. |
| `POST /v1/auth` | Account screens | `type` picks the step. Separate because it works without a session and has strict limits. |
| `POST /v1/files` | Uploads, 5 MB at most | `purpose` is proof or orders. Proof comes back attached to its dispute, orders as a column check. |
| `GET /v1/files/{id}` | Opening a file | Streams the file to its own store only. |
| `POST /v1/webhooks/{service}/{connection}` | Gateways only | Checks the signature, saves the event and answers. |
| `POST /v1/jobs/run` | The scheduler only | Called once an hour with a secret. Runs whatever is due. |
| `GET /health` | Landing page, deploys | Says the service is up. The landing page calls it in the background, so the API is awake before the visitor opens the demo. |

## Where it runs

Limits read on 17 December 2026. Use is an estimate until it is measured.

| Part | Service | Free limit | Our use |
| --- | --- | --- | --- |
| Screens | Vercel | Free for personal projects | Pages are built ahead of time, so they never wait for the backend |
| API and jobs | Railway | 512 MB memory and $5 of use each month, no card. Sleeps when idle | One container |
| Database, files and queue | Supabase, shared with Proofed | 500 MB in total. Pauses after about a week without use | Own schema. Files capped at 150 MB in total, 25 MB per store |
| Sign-in | Supabase Auth, shared with Proofed | 50,000 users a month | One account works in both apps |
| Replies | Gemini | Free tier with a daily limit. Google may use what is sent to improve its products | 25 drafts a day in all. Test data only |
| Scheduler | cron-job.org | Free | One call an hour. It also keeps Supabase from pausing |
| Email | Resend | 100 a day, 3,000 a month | Dispute alerts. Off until a key is set |

Sources: [Railway free plan](https://docs.railway.com/pricing/free-plan), [Railway sleeping](https://docs.railway.com/deployments/serverless), [Resend limits](https://resend.com/docs/knowledge-base/account-quotas-and-limits), [cron-job.org FAQ](https://cron-job.org/faq/).

- **To keep it always on:** Railway’s Hobby plan is $5 a month and needs no code changes.
- **To move later:** it is a plain Docker container, and PostgreSQL, so another host can run it.

## What was left out

| Left out | Used instead | Why |
| --- | --- | --- |
| Separate file storage | Files in PostgreSQL | They are small and capped, and one service fewer to set up |
| Supabase and Gemini libraries | Plain HTTP calls | A handful of calls each, and less memory |
| Celery | A `jobs` table and one small runner | No second service to host |
| Redis | PostgreSQL | Queue, limits and duplicate checks fit in tables |
| Procrastinate | The same `jobs` table | Its worker stays connected, so nothing could sleep and the monthly $5 would drain all day |
| Live updates connection | Short re-reads while a case is working | Nothing held open on a small server |
| LangGraph and MCP | One Gemini call with a fixed answer shape | The steps never change order, so there is nothing for an agent to decide |
| Docling and Tesseract | Gemini reads the PDF or photo | They need far more than 512 MB |
| WeasyPrint | fpdf2 | Pure Python, no system libraries |

## Skills this shows

- **Reliable jobs.** Row locking, retries with growing waits, scheduled sends and undo, built on plain PostgreSQL.
- **Safe money actions.** Idempotency, version checks, and an approval the AI cannot skip.
- **Real integrations.** Signed webhooks, duplicate handling, and two gateways behind one interface.
- **Careful API design.** Typed requests that shape their answer, checked by Pydantic.
- **Security.** Encrypted keys, data kept apart per store, rate limits, sign-in tokens kept away from the browser.
- **Useful AI.** Answers in a fixed shape, with sources and numbers checked against the proof.

## Calls per page

| Page | Calls to open | Blocks | Held back until asked for |
| --- | --- | --- | --- |
| Dashboard (/dashboard) | 1 | `me`, `disputes`, `results` | Replies, proof, history and the other two tabs |
| Dispute (/disputes/[id]) | 1 | `dispute` | The bank’s copy and the content of each proof |
| Activity (/activity) | 1 | `activity` | Older entries |
| Policies (/policies) | 1 | `policies` | The text of the other policies |
| Connections (/connections) | 1 | `connections` | Nothing. Keys are never sent back to the browser |
| Settings (/settings) | 1 | `settings` | Nothing. Appearance stays in the browser |
| Search (Ctrl K, any screen) | 0 | None | Everything, until the first letter is typed |
| Setup (/setup) | 1 | `me` | Disputes, until the last step |
| Account (/signup /verify /login /reset) | 0 | None | Everything. These screens open with no call |
| Landing (/) | 0 | None | Everything. The page is built ahead of time with samples, and only sends a wake-up call in the background |

## Read blocks

Request: `{ "<block>": { filters, "with": [extras] } }`. The answer has the same keys.

| Block | Filters | Short form | Extras in `with` |
| --- | --- | --- | --- |
| `me` | None | Name, store name, whether setup is done, whether this is a demo store | `connected`: Connected services<br>`open_count`: Number on the Disputes badge |
| `disputes` | `stage`, `search`, `after`, `limit` | One row each: customer, order number, reason, gateway, amount, stage, reply date, outcome, flag, note, proof found and needed | `counts`: Number in each tab<br>`totals`: Money per currency |
| `dispute` | `id` | One row plus the customer’s claim, date opened and version | `draft`: The reply<br>`proof`: Checklist of proof, names and sources only<br>`history`: What happened<br>`reasons`: Reasons to pick from. Filled only when the case has no clear reason<br>`packet`: Everything the bank receives, in order |
| `proof_item` | `id` | Content of one piece of proof. Its shape follows its kind: tracking, policy, messages, image, record or file | None |
| `results` | `months` | Won and lost per month | None |
| `activity` | `kinds`, `after`, `limit` | Entries with time, text, who, and the customer and amount they belong to | None |
| `policies` | `open` | Names and dates of all policies. Full text and use count only for the one named in `open`, or for `first` or `all` | None |
| `connections` | None | Each connected service, its state and last check | `active_disputes`: Open cases per gateway<br>`orders_file`: File name and number of orders<br>`webhook`: Razorpay’s webhook address and secret, to paste into its dashboard |
| `settings` | None | Store details and alert choices | None |

A failed block returns `{ "error": { "code": "…" } }` in its place. The others are not affected.

## Actions

Request: `{ "type": "…", …fields, "read": { blocks } }`. `read` is optional, and its blocks come back in the same answer.

| Type | Fields | Answer |
| --- | --- | --- |
| `connect` | service, then keys or a file id | `connected` |
| `disconnect` | service | `done` |
| `test_connection` | service | `working`, or what is wrong |
| `copy_policies` | service | Policy texts found in the store, not saved yet |
| `save_policies` | one or more policies: id, text | `done` |
| `send_test_alert` | channel, phone | `sent`, or `shown` with the text when email is off |
| `finish_setup` | nothing | `working` while real disputes are read, `done` with samples only |
| `save_draft` | dispute, text | `done` |
| `set_reason` | dispute, reason | `working`. Re-read the dispute until the reply is there |
| `add_order` | dispute, item, date, courier, tracking | `working`. Re-read the dispute until the reply is there |
| `shrink_files` | dispute | `done` with the new size, or `failed` if it is still too large |
| `send_reply` | dispute, text, version | `scheduled` with the time undo ends, or `blocked` with the reason |
| `accept_loss` | dispute, version | `scheduled` with the time undo ends |
| `mark_sent` | dispute | `done` with the time undo ends |
| `undo` | action id | `undone`, or `too_late` |
| `save_settings` | only the fields that changed | `done` |
| `reset_demo` | nothing | `done`. Demo stores only |

### Same endpoint, different answers

- connect with Razorpay keys: `{"status":"connected","service":"Razorpay","sample":false}`
- connect with an orders file: `{"status":"connected","service":"Spreadsheet","orders":9}`
- connect with a wrong key: `{"error":{"code":"invalid","fields":{"key_secret":"Razorpay didn’t accept this."}}}`
- send_reply, all good: `{"status":"scheduled","action":"act_71","undo_until":"2026-12-15T10:00:10Z"}`
- send_reply, file over the gateway’s limit: `{"status":"blocked","reason":"file_too_large","limit_mb":4}`

## Sign-in steps

| Type | Fields |
| --- | --- |
| `sign_up` | name, email, password |
| `confirm_email` | email, code from the email |
| `resend_email` | email |
| `log_in` | email, password |
| `log_out` | nothing |
| `ask_reset` | email. The answer is the same whether or not the account exists |
| `set_password` | email, code from the email, new password |
| `open_demo` | nothing. Copies the sample disputes into a private store that is deleted after 24 hours |

## Page by page

### Dashboard, /dashboard

To open: `POST /v1/read`

```json
{
  "me": {
    "with": ["connected", "open_count"]
  },
  "disputes": {
    "stage": "open",
    "limit": 50,
    "with": ["counts", "totals"]
  },
  "results": {
    "months": 6
  }
}
```

Answer, shortened:

```json
{
  "me": {
    "name": "Demo owner",
    "store": "Tamarind Home",
    "setup_done": true,
    "demo": true,
    "connected": ["Razorpay", "Stripe", "PayPal", "Shopify", "WhatsApp"],
    "open_count": 9
  },
  "disputes": {
    "items": [
      {
        "id": "dsp_1048",
        "order": "1048",
        "customer": "Ananya Rao",
        "reason": "Item not received",
        "gateway": "Razorpay",
        "amount": 429900,
        "currency": "INR",
        "stage": "open",
        "reply_by": "2026-12-16",
        "flag": null,
        "proof_found": 4,
        "proof_needed": 4
      },
      "8 more"
    ],
    "counts": {
      "open": 9,
      "bank": 2,
      "closed": 3
    },
    "totals": {
      "INR": 2254800,
      "USD": 54300
    },
    "after": null
  },
  "results": [
    {
      "month": "2026-12",
      "won": 2,
      "lost": 0
    },
    "5 more"
  ]
}
```

Held back: Replies, proof, history and the other two tabs.

| When the owner | Endpoint | Request |
| --- | --- | --- |
| Opens another tab | `/v1/read` | `{"disputes":{"stage":"closed","limit":50,"with":["totals"]}}` |
| Opens the quick review | `/v1/read` | `{"dispute":{"id":"dsp_1048","with":["draft","proof"]}}` |
| Approves a reply | `/v1/actions` | `{"type":"send_reply","dispute":"dsp_1048","text":"Order #1048 was delivered…","version":3,"read":{"disputes":{"stage":"open","limit":50,"with":["counts","totals"]}}}` |
| Accepts the loss | `/v1/actions` | `{"type":"accept_loss","dispute":"dsp_1048","version":3,"read":{"disputes":{"stage":"open","limit":50,"with":["counts","totals"]},"results":{"months":6}}}` |
| Presses undo | `/v1/actions` | `{"type":"undo","action":"act_71","read":{"disputes":{"stage":"open","limit":50,"with":["counts","totals"]}}}` |

### Dispute, /disputes/[id]

To open: `POST /v1/read`

```json
{
  "dispute": {
    "id": "dsp_1048",
    "with": ["draft", "proof", "history", "reasons"]
  }
}
```

Answer, shortened:

```json
{
  "dispute": {
    "id": "dsp_1048",
    "order": "1048",
    "customer": "Ananya Rao",
    "reason": "Item not received",
    "gateway": "Razorpay",
    "amount": 429900,
    "currency": "INR",
    "stage": "open",
    "reply_by": "2026-12-16",
    "flag": null,
    "proof_found": 4,
    "proof_needed": 4,
    "claim": "I never got my parcel.",
    "opened": "2026-12-09",
    "version": 3,
    "draft": "Order #1048 was delivered on 2 December at 14:12…",
    "proof": [
      {
        "id": "prf_1",
        "name": "Invoice",
        "source": "Shopify",
        "found": true
      },
      "3 more"
    ],
    "history": [
      {
        "at": "2026-12-15T08:00",
        "kind": "warn",
        "text": "Reminder sent, reply due tomorrow",
        "who": "ChargeGuard"
      },
      "2 more"
    ],
    "reasons": null
  }
}
```

Held back: The bank’s copy and the content of each proof.

| When the owner | Endpoint | Request |
| --- | --- | --- |
| Comes from the quick review | `/v1/read` | `{"dispute":{"id":"dsp_1048","with":["history"]}}` |
| Opens one piece of proof | `/v1/read` | `{"proof_item":{"id":"prf_2"}}` |
| Presses “See what the bank gets” | `/v1/read` | `{"dispute":{"id":"dsp_1048","with":["packet"]}}` |
| Picks the reason | `/v1/actions` | `{"type":"set_reason","dispute":"dsp_1063","reason":"Item not received"}` |
| Types in the order | `/v1/actions` | `{"type":"add_order","dispute":"dsp_1048","item":"a brass table lamp","date":"2026-11-28","courier":"Delhivery","tracking":"AWB123"}` |
| Edits the reply, then leaves the box | `/v1/actions` | `{"type":"save_draft","dispute":"dsp_1048","text":"Order #1048 was delivered…"}` |
| Adds a photo | `/v1/files` | `{"purpose":"proof","dispute":"dsp_1039","name":"Photo of the packed item","file":"(the file)"}` |
| Makes a rejected file smaller | `/v1/actions` | `{"type":"shrink_files","dispute":"dsp_1051","read":{"dispute":{"id":"dsp_1051","with":["proof","history"]}}}` |
| Sent it on the gateway’s site | `/v1/actions` | `{"type":"mark_sent","dispute":"dsp_1051","read":{"dispute":{"id":"dsp_1051","with":["history"]}}}` |

### Activity, /activity

To open: `POST /v1/read`

```json
{
  "activity": {
    "limit": 30
  }
}
```

Answer, shortened:

```json
{
  "activity": {
    "items": [
      {
        "at": "2026-12-15T08:00",
        "kind": "warn",
        "text": "Reminder sent, reply due tomorrow",
        "who": "ChargeGuard",
        "dispute": {
          "id": "dsp_1048",
          "customer": "Ananya Rao",
          "amount": 429900,
          "currency": "INR"
        }
      },
      "29 more"
    ],
    "after": 30
  }
}
```

Held back: Older entries.

| When the owner | Endpoint | Request |
| --- | --- | --- |
| Picks a filter | `/v1/read` | `{"activity":{"kinds":["won","lost"],"limit":30}}` |
| Asks for older entries | `/v1/read` | `{"activity":{"limit":30,"after":30}}` |

### Policies, /policies

To open: `POST /v1/read`

```json
{
  "policies": {
    "open": "first"
  }
}
```

Answer, shortened:

```json
{
  "policies": [
    {
      "id": "refunds",
      "name": "Refunds and returns",
      "updated": "2026-11-02",
      "text": "You can return any item within 30 days…",
      "uses": 2
    },
    {
      "id": "shipping",
      "name": "Shipping",
      "updated": "2026-11-02"
    },
    "2 more"
  ]
}
```

Held back: The text of the other policies.

| When the owner | Endpoint | Request |
| --- | --- | --- |
| Picks another policy | `/v1/read` | `{"policies":{"open":"shipping"}}` |
| Saves | `/v1/actions` | `{"type":"save_policies","policies":[{"id":"refunds","text":"You can return any item within 45 days…"}],"read":{"policies":{"open":"refunds"}}}` |

### Connections, /connections

To open: `POST /v1/read`

```json
{
  "connections": {
    "with": ["active_disputes", "orders_file"]
  }
}
```

Answer, shortened:

```json
{
  "connections": [
    {
      "service": "Razorpay",
      "state": "working",
      "checked": "2026-12-15T07:45",
      "active_disputes": 5
    },
    "4 more"
  ]
}
```

Held back: Nothing. Keys are never sent back to the browser.

| When the owner | Endpoint | Request |
| --- | --- | --- |
| Connects with keys | `/v1/actions` | `{"type":"connect","service":"Razorpay","keys":{"key_id":"rzp_test_…","key_secret":"…"},"read":{"connections":{"with":["active_disputes"]}}}` |
| Opens the webhook details | `/v1/read` | `{"connections":{"with":["webhook"]}}` |
| Chooses an orders file | `/v1/files` | `{"purpose":"orders","file":"(the CSV)"}` |
| Uses that file | `/v1/actions` | `{"type":"connect","service":"Spreadsheet","file":"fil_9","read":{"connections":{"with":["orders_file"]}}}` |
| Tests a connection | `/v1/actions` | `{"type":"test_connection","service":"Razorpay"}` |
| Disconnects | `/v1/actions` | `{"type":"disconnect","service":"PayPal","read":{"connections":{"with":["active_disputes","orders_file"]}}}` |

### Settings, /settings

To open: `POST /v1/read`

```json
{
  "settings": {}
}
```

Answer, shortened:

```json
{
  "settings": {
    "profile": {
      "name": "Demo owner",
      "store": "Tamarind Home",
      "email": "owner@example.com",
      "phone": "+91 98765 43210"
    },
    "alerts": {
      "whatsapp": true,
      "email": true,
      "opened": true,
      "three_days": true,
      "one_day": true,
      "result": true
    }
  }
}
```

Held back: Nothing. Appearance stays in the browser.

| When the owner | Endpoint | Request |
| --- | --- | --- |
| Saves store details | `/v1/actions` | `{"type":"save_settings","profile":{"store":"Tamarind Living"}}` |
| Flips one alert | `/v1/actions` | `{"type":"save_settings","alerts":{"one_day":false}}` |
| Sends a test alert | `/v1/actions` | `{"type":"send_test_alert","channel":"whatsapp"}` |
| Resets the demo store | `/v1/actions` | `{"type":"reset_demo","read":{"me":{"with":["connected","open_count"]},"settings":{}}}` |
| Logs out | `/v1/auth` | `{"type":"log_out"}` |

### Search, Ctrl K, any screen

Opens with no call.

Held back: Everything, until the first letter is typed.

| When the owner | Endpoint | Request |
| --- | --- | --- |
| Types, then pauses for a quarter second | `/v1/read` | `{"disputes":{"search":"ananya","limit":8}}` |

### Setup, /setup

To open: `POST /v1/read`

```json
{
  "me": {
    "with": ["connected", "open_count"]
  }
}
```

Answer, shortened:

```json
{
  "me": {
    "name": "Demo owner",
    "store": "Tamarind Home",
    "setup_done": false,
    "demo": false,
    "connected": [],
    "open_count": 0
  }
}
```

Held back: Disputes, until the last step.

| When the owner | Endpoint | Request |
| --- | --- | --- |
| Connects a gateway or store | `/v1/actions` | `{"type":"connect","service":"PayPal","keys":{"client_id":"…","secret":"…"}}` |
| Copies policies from the store | `/v1/actions` | `{"type":"copy_policies","service":"Shopify"}` |
| Continues past policies | `/v1/actions` | `{"type":"save_policies","policies":[{"id":"refunds","text":"…"},{"id":"shipping","text":"…"}]}` |
| Reaches alerts | `/v1/read` | `{"settings":{}}` |
| Sends a test alert | `/v1/actions` | `{"type":"send_test_alert","channel":"email","phone":"+91 98765 43210"}` |
| Reaches the last step | `/v1/actions` | `{"type":"finish_setup"}` |
| Disputes arrive | `/v1/read` | `{"disputes":{"stage":"open","limit":50}}` |

### Account, /signup /verify /login /reset

Opens with no call.

Held back: Everything. These screens open with no call.

| When the owner | Endpoint | Request |
| --- | --- | --- |
| Signs up | `/v1/auth` | `{"type":"sign_up","name":"Demo owner","email":"owner@example.com","password":"…"}` |
| Types the code | `/v1/auth` | `{"type":"confirm_email","email":"owner@example.com","code":"482913"}` |
| Asks for the email again | `/v1/auth` | `{"type":"resend_email","email":"owner@example.com"}` |
| Logs in | `/v1/auth` | `{"type":"log_in","email":"owner@example.com","password":"…"}` |
| Asks for a reset code | `/v1/auth` | `{"type":"ask_reset","email":"owner@example.com"}` |
| Sets a new password | `/v1/auth` | `{"type":"set_password","email":"owner@example.com","code":"482913","password":"…"}` |

### Landing, /

Opens with no call.

Held back: Everything. The page is built ahead of time with samples, and only sends a wake-up call in the background.

| When the owner | Endpoint | Request |
| --- | --- | --- |
| Opens the demo store | `/v1/auth` | `{"type":"open_demo"}` |

## Rules for every call

- **One call opens a page.** Parts of a screen ask for their own blocks, and one request carries them all. Known data shows at once while it refreshes.
- **Small by default.** A block returns its short form. Anything heavy must be named in `with`.
- **A closed list.** Unknown blocks, extras or action types are refused. At most 6 blocks and 50 rows per call.
- **One failure stays small.** If one block fails, the others still come back, and the failed one carries an error.
- **No double sends.** Every action has an `Idempotency-Key`, so a repeated click or retry runs once.
- **No silent overwrites.** `send_reply` and `accept_loss` carry the version seen. If the case changed since, the API answers 409.
- **The AI cannot send.** It gets the proof as text and returns a draft in a fixed shape. Submitting runs in normal code, after the owner approves.
- **Let it sleep.** Database connections close when idle. One left open would keep the API awake.
- **One address.** Vercel passes `/api` on to Railway, so sign-in cookies stay on the site’s own address and no cross-site rules are needed.
- **Re-read only while waiting.** Every 2 seconds while a case is working, and when the tab comes back into view. No open connection.
- **Plain values.** Amounts in the smallest unit and dates in ISO form. The screen formats them.

## How the main jobs run

### Opening a page

1. The screen lists the blocks it needs in one call to `/read`.
2. The core checks the session and limits every query to that store.
3. Only those blocks come back. Blocks already in the browser are not asked for again.

### A new dispute

1. The gateway calls our webhook. The event and its job are saved together, then we answer at once.
2. In the background, the same service fetches the dispute, order and tracking.
3. Gemini drafts a reply from that proof. A draft with a number or source that isn’t in the proof is thrown away, and a plain reply is written instead.
4. The owner gets an alert. An open screen picks the case up on its next read.

### Approving a reply

1. `send_reply` checks the deadline, version and file sizes, then saves a job due in 10 seconds.
2. Undo within 10 seconds cancels it. Nothing has left yet, because gateways treat a sent reply as final.
3. The PDF is built and submitted through that gateway. A check on past submissions stops a second send.
4. The screen re-reads every 2 seconds until it says sent, or “Not sent” with the reason.

### The hourly check

1. A free scheduler calls `/jobs/run` once an hour. No worker has to stay on.
2. It retries failed jobs, looks for disputes whose webhook was lost, and deletes expired demo stores.
3. It sends reminders three days and one day before the reply date, if no reply was sent.

## Tables

Every table except `users` and `sessions` carries a store id, and every query filters on it.

| Table | Holds |
| --- | --- |
| `users`, `sessions` | Links a Supabase user to a store. Passwords stay in Supabase, and our sessions can be ended |
| `stores` | Store details, alert choices, setup state, demo expiry |
| `connections` | Service, encrypted keys, state, last check |
| `orders` | Orders from a spreadsheet, typed in, or copied when a case needs one |
| `disputes` | One shape for every gateway, with stage, flag, reply date, current reply and version |
| `proof`, `files` | The checklist, and the files behind it |
| `policies` | Current texts |
| `submissions` | Exact copy of each reply, its policies and files as sent. Never changed afterwards |
| `activity` | Who did what. Rows are only added |
| `webhook_events` | Every event received, its id, and whether it was handled. Stops duplicates |
| `jobs` | Work to do: type, due time, tries, last error. Saved in the same transaction as the change that needs it |

## Not built yet

- **Stripe and PhonePe.** Sample data only. Stripe comes next.
- **Shopify and WooCommerce.** Sample data only. Real orders come from a CSV file or are typed in.
- **WhatsApp alerts.** Shown as a preview. Real alerts go by email.
- **Live courier tracking.** The tracking number from the order is used. Courier history is in sample cases only.

## Where it stands

1. **Built.** Database, demo store, sign-in, `/read`, `/actions`, jobs, replies, bank PDF, send with undo, hourly check, PayPal and Razorpay in test mode, and every screen connected.
2. **Your keys.** Supabase, Gemini, PayPal sandbox and Razorpay test keys. Steps are in `docs/setup.md`.
3. **Online.** API on Railway, site on Vercel, hourly call on cron-job.org.
4. **First real test.** One PayPal sandbox dispute from start to result, then Razorpay’s test disputes.
5. **Then the others.** Stripe next, then Shopify, PhonePe, WooCommerce and WhatsApp.

## Why not GraphQL

It would also let a screen ask for exactly what it needs. But it lets any query shape through, so it needs depth and cost limits, and it adds a second schema next to the Pydantic models. A closed list of 9 blocks covers every screen. Revisit if other companies need to write their own queries.

## Not confirmed

- Gateway behaviour comes from the published documentation. See [gateway-integration-checklist.md](gateway-integration-checklist.md). Test keys are needed to confirm it.
- Razorpay test mode does not send dispute webhooks, so those events must be replayed from recorded samples.
- The Docker image runs in about 90 MB with a 512 MB limit and one demo store. It has not been measured on Railway.
- How long Railway takes to wake has not been measured.
- Railway’s $5 free plan started on 4 December 2026 and may change.
- Emailing strangers needs a domain you own. Supabase’s built-in sender only reaches members of your own team.
- The connection to Supabase through its session pooler has not been tried.
- It is not known whether PhonePe test credentials need an approved business.
