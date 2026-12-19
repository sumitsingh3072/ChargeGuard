# Gateway integration checklist

Checked on 2026-12-15 against official documentation. No sandbox account was created and no API call was made, so "Yes" means "documented", not "tested by us".

## Decision

| Region | Gateway | Decision | Why |
| - | - | - | - |
| Global | Stripe | Build after PayPal and Razorpay | Full dispute lifecycle can be simulated, including win and loss |
| Global | PayPal | Build first | Full dispute lifecycle can be simulated through sandbox-only endpoints |
| India | Razorpay | Build first for India | Test accounts come with disputes already in them |
| India | PhonePe | Build second, after an access check | Dispute sandbox exists, but returns predefined responses; how to get credentials is not confirmed |
| India | Cashfree | Build with a local mock, or postpone | Good dispute API, but no documented way to create a sandbox dispute |
| India | PayU | Postpone | Test host exists; how to get a test dispute is not documented |
| India | Paytm | Postpone | Staging host exists; how to get a test dispute is not documented |
| India | Easebuzz, CCAvenue, Pine Labs | Skip | No public dispute API documentation found |

## The checklist

Reuse this for every new gateway. **Gate** items decide whether we integrate at all. The others affect effort and design.

| # | Item | Type | Pass means |
| - | - | - | - |
| 1 | Merchant availability | Gate | Merchants in the target region can open an account |
| 2 | Developer access | Gate | We can get test credentials without a live, KYC-approved business |
| 3 | Public dispute API docs | Gate | Endpoints, fields and errors are public |
| 4 | Sandbox dispute endpoints | Gate | Dispute calls work against a test host or test keys |
| 5 | Getting a test dispute | Gate | Documented way to create one, or they are pre-seeded |
| 6 | Fetch one dispute | Gate | Includes reason, amount, status and deadline |
| 7 | Contest with evidence | Gate | Files and text can be submitted by API |
| 8 | Accept the loss | Gate | Can be done by API |
| 9 | List all disputes | Should | Enables polling when a webhook is missed |
| 10 | Dispute webhooks | Should | Created, updated and closed events |
| 11 | Webhook authenticity | Should | Signature covers the request body |
| 12 | Win and loss simulation | Should | Both outcomes can be reached in test |
| 13 | Draft before final submit | Should | Evidence can be staged without sending |
| 14 | File limits | Record | Types and sizes are known |

## Results

Yes = documented. Partial = documented with a limit, see notes. No = documented as unavailable, or not found in the official docs. ? = not confirmed.

| # | Item | Stripe | PayPal | Razorpay | PhonePe | Cashfree | PayU | Paytm |
| - | - | - | - | - | - | - | - | - |
| 1 | Merchant availability | Partial | Partial | Yes | Yes | Yes | Yes | Yes |
| 2 | Developer access | Yes | Yes | Yes | ? | ? | ? | ? |
| 3 | Public dispute API docs | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| 4 | Sandbox dispute endpoints | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| 5 | Getting a test dispute | Yes | Yes | Yes | Partial | No | No | No |
| 6 | Fetch one dispute | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| 7 | Contest with evidence | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| 8 | Accept the loss | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| 9 | List all disputes | Yes | Yes | Yes | Yes | No | Yes | No |
| 10 | Dispute webhooks | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| 11 | Webhook authenticity | Yes | Yes | Yes | Partial | Yes | Partial | ? |
| 12 | Win and loss simulation | Yes | Yes | Partial | Partial | No | ? | ? |
| 13 | Draft before final submit | Yes | ? | Yes | ? | ? | ? | ? |
| 14 | File limits | Page limit | 10 MB per file, 50 MB per case | 50 MB | 2 MB | 20 MB | 5 MB (dashboard) | 5 MB |

## Notes per gateway

### Stripe

- **India:** new Indian accounts are invite-only. Existing Indian accounts are still supported. [Source](https://support.stripe.com/questions/stripe-accounts-are-invite-only-in-india)
- **This does not block development.** The Stripe CLI can create an anonymous sandbox with working keys and no account registration. [Source](https://docs.stripe.com/sandboxes.md)
- **Creating disputes:** test cards cover fraud, product not received, inquiry, multiple disputes and more. For example, `pm_card_createDispute` and `pm_card_createDisputeProductNotReceived`. [Source](https://docs.stripe.com/testing.md#disputes)
- **Outcomes:** submit `winning_evidence` or `losing_evidence` as `uncategorized_text`.
- **Draft:** `submit=false` stages evidence. Submitting is final. [Source](https://docs.stripe.com/disputes/api.md)

### PayPal

- **India:** Indian accounts can receive international payments but not domestic ones, so PayPal covers an Indian store's overseas customers only. [Source](https://www.paypal.com/in/cshelp/article/can-i-use-paypal-to-receive-payments-from-indian-customers-help1049)
- **Creating disputes:** `POST /v1/customer/disputes` is sandbox-only and acts as the buyer. Needs a personal (buyer) and a business (seller) sandbox account. [Source](https://developer.paypal.com/disputes/test-go-live.md)
- **Outcomes:** sandbox-only `require-evidence` and `adjudicate` calls move the case along and settle it for either side.
- **Available actions change by stage.** Read them from the `links` in the dispute response; do not hard-code them.
- **Separate Chargebacks API** is limited to selected partners. Use the Disputes API. [Source](https://developer.paypal.com/limited-release/chargebacks.md)

### Razorpay

- **Brief's open question, answered:** there is no create call, but none is needed. Test accounts already contain open, partial, pre-arbitration, expired and won disputes. [Source](https://razorpay.com/docs/payments/disputes/test-integration.md)
- **Access:** test mode is available as soon as sign-up is complete. [Source](https://razorpay.com/docs/payments/dashboard/test-live-modes.md)
- **Works in test mode:** fetch, list, upload, draft, submit, accept.
- **Live only:** the `created`, `action_required`, `won` and `closed` webhooks, and the bank's decision. Submitted disputes stay `under_review`. Mock these events from the published payloads.
- **Contest needs a document;** draft evidence is never submitted automatically.
- **Duplicates:** use the `x-razorpay-event-id` header.

### PhonePe

- **Sandbox:** the UAT sandbox has a `dispute` flow with templates for accept, won, lost, under review and invalid ID. Templates are set in the PhonePe Test App against a merchant ID. [Source](https://developer.phonepe.com/chargeback/uat-sandbox)
- **Limit:** responses are predefined samples, so do not expect a dispute to change state as we act on it. No contest template is listed.
- **Access:** the docs do not say whether test credentials need a KYC-approved merchant. Confirm before building.
- **Webhooks:** authenticated with `SHA256(username:password)` in the `Authorization` header. This does not sign the body, so fetch the dispute by ID before trusting a webhook. [Source](https://developer.phonepe.com/chargeback/webhook-handling)
- **Files:** 2 MB is the smallest limit here, so the evidence PDF needs compression. [Source](https://developer.phonepe.com/chargeback/upload-evidence)

### Cashfree

- **Gap:** the sandbox server is listed for dispute endpoints, but the simulation API documents payments, not disputes. A sandbox dispute may be obtainable through support; ask them. [Source](https://www.cashfree.com/docs/api-reference/payments/latest/simulation/simulate-payment.md)
- **No list-all endpoint:** disputes can be fetched only by dispute, order or payment ID. A missed webhook must be caught by checking recent orders. [Source](https://www.cashfree.com/docs/payments/manage/disputes/disputes-apis.md)
- **Arbitration** uses a separate endpoint and accepts no documents.

### PayU

- **Test host:** `https://chbuat.payu.in`. The token comes from the chargeback dashboard. [Source](https://docs.payu.in/reference/accept-contest-chargeback-api.md)
- **Webhook signatures** are off by default and must be enabled by PayU. [Source](https://docs.payu.in/docs/webhooks-for-chargeback.md)

### Paytm

- **Staging host:** `https://securestage.paytmpayments.com`, with action and status endpoints. [Source](https://www.paytmpayments.com/docs/api/dispute-action-api)
- **No list endpoint found.**

## Design consequences

1. Each connector declares its capabilities (`can_list`, `can_draft`, `signed_webhooks`, `max_file_mb`). The core checks these instead of the gateway name.
2. A webhook is only a trigger. Always fetch the dispute from the gateway before acting.
3. Build the evidence PDF per gateway limit, with 2 MB as the strictest target.
4. One local mock server replays published webhook payloads for events a sandbox cannot fire. Label its results as mocked in the demo.
5. Run one contract test suite against every connector: fetch, upload, contest, accept, and reject after the deadline.

## Confirm by hand before coding

- [ ] Razorpay: sign up, switch to test mode, and confirm `GET /v1/disputes` returns the seeded disputes
- [ ] Stripe: create a sandbox and trigger one dispute with a test payment method
- [ ] PayPal: create buyer and seller sandbox accounts and open one dispute
- [ ] PhonePe: ask whether UAT credentials are available without KYC
- [ ] Cashfree: ask support whether they can create a sandbox dispute
