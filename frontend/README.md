# ChargeGuard frontend

One inbox for payment disputes across Razorpay, Stripe, PayPal and PhonePe. All data comes from the API in [`../backend`](../backend/README.md). PayPal and Razorpay connect for real in test mode. The others have sample data.

## Run it

```
npm install
npm run dev
```

Start the API first, on port 8000. If it runs somewhere else, copy `.env.example` to `.env.local` and set `API_URL`.

Open http://localhost:3000. Before handing over changes, run `npm run typecheck`, `npm run lint` and `npm run build`.

## Screens

| Path | Screen |
|---|---|
| `/` | Landing page |
| `/signup`, `/verify`, `/login`, `/reset` | Account |
| `/setup` | First-time setup: payments, where you sell, policies, alerts |
| `/dashboard` | Disputes, results and quick review |
| `/disputes/[id]` | Full case: reply, proof, history |
| `/activity` | Who did what, and when |
| `/policies`, `/connections`, `/settings` | Store details |

## Where things are

- `components/ui`: basic controls, such as `Button` (with sizes and a `busy` state), `Switch`, dialog and sheet.
- `components/shared`: pieces used on several screens, such as `Page`, `Panel`, `SkyPanel`, `Segmented`, `Modal`, `FileDrop`, `Field`, `Pill`, `Note` and `Initials`. Look here before building something new.
- `components/app`, `components/auth`, `components/landing`: the screens.
- `lib/api.ts`: every read and change. `useBlock("disputes", { stage: "open" })` reads, `tryAct({ type: "mark_sent", dispute })` changes.
- `lib/data.ts`: how disputes look and are written, and the samples on the public pages.
- `lib/services.ts`, `lib/orders.ts`: what each service asks for, and the columns of an orders file.
- `app/globals.css`: colours for light and dark mode.

## Keeping it fast

- Blocks asked for in the same moment share one request, and an action brings back every block on screen. Don’t call `fetch` in a component.
- Keep the arguments of a block the same between renders, or it loads again.
- Pop-ups, search, the moving sky and the animation code load after the page. Use `m.div` from `motion/react-m`, never `motion.div`.
- Import Radix parts from their own package, not from `radix-ui`.
- Leave out `"use client"` where a component has no state or browser code.

## Browser tests

They run the built site against the real API, with stand-ins for PayPal, Razorpay, Supabase and Gemini. You need Google Chrome, `uv`, and a PostgreSQL database with `test` in its name. Put its address in `TEST_DATABASE_URL`. The tests work in a schema of their own, `chargeguard_browser`, and empty it at each start.

```
npm run build
npm run test:browser
```

Ports 8000 and 3300 have to be free, and the site has to be built without `API_URL` or with `http://localhost:8000`. If a test fails, the output names a trace file that replays every step.
