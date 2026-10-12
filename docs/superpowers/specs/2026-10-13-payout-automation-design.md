# Payout Automation Design

**Date:** 2026-10-13
**Status:** Draft for review
**Author:** Omkar Palika (with Claude Code)

## Goal

Automate the disbursement step of creator payouts via RazorpayX, so an admin
*approves* a payout and the system sends the money and reconciles the outcome
from a webhook — replacing today's fully-manual out-of-band settlement. The
whole feature ships gated behind `RAZORPAYX_*` environment variables: with no
keys set it is inert and admins keep using the existing manual `settlePayout`,
so the branch merges and runs at zero added cost until RazorpayX is live.

## Background: what already exists

The payout flow is already built and only the final disbursement is manual.
Reuse it; do not rebuild it.

- `actions/monetization/payments.ts`
  - `requestPayout({ data: { amountPaise, destination } })` (line 616) — creator
    requests a payout. Validates reputation gate, `MIN_PAYOUT_PAISE = 40_000`,
    available balance, one-open-payout rule; inserts a `payout_requests` row at
    status `requested`. `destination` is today free text (line 649-655).
  - `computeWithdrawableBalancePaise(supabaseAdmin, userId)` (line 795) — derived
    balance: matured earnings minus funds reserved by non-`failed` payouts, 7-day
    `HOLD_MS` chargeback hold. A `failed` payout returns its reserve automatically
    because this function excludes it (line 844-849). **The automation must not
    change this math.**
  - `rzAuth()` / `rz(path, init)` (line 19-42) — Razorpay REST client against
    `https://api.razorpay.com/v1`, Basic auth from `RAZORPAY_KEY_ID`/`_SECRET`.
    RazorpayX uses the same host and Basic-auth scheme, so the automation adds a
    sibling client, not a new transport.
- `actions/admin/payouts.ts`
  - `requireAdmin()` (line 18) — identity from cookie client, role check + all
    work on a true service-role client.
  - `settlePayout({ data: { id, status, reference?, failureReason? } })` (line 85)
    — the entire state machine `requested|processing -> paid|failed`. Gated
    UPDATE (`.in("status", ["requested","processing"])`, line 113) makes it
    idempotent. On `paid`: records 1% TDS into `tds_withholdings` (idempotent via
    unique `payout_id`), emails the creator net. On `failed`: reserve returns via
    the balance math above. **This stays as the manual fallback, unchanged.**
  - `listPendingPayouts()` (line 46), `getTaxSummary()` (line 183).
- `lib/razorpay/verify.ts` — `verifyRazorpaySignature(rawBody, signature, secret)`,
  pure HMAC-SHA256 constant-time compare. RazorpayX webhooks sign identically;
  reuse verbatim.
- `app/api/webhooks/razorpay/route.ts` — the pay-in webhook: read raw body, verify
  signature, parse, dispatch by `event`, gated idempotent DB updates, `alertOps`
  on anomaly. The payout webhook mirrors this shape in its own route.
- `lib/crypto.ts` — `encryptSecret(plain)` / `decryptSecret(stored)`, AES-256-GCM
  keyed on `BYOK_ENCRYPTION_KEY`, stored as `enc:v1:iv:tag:ct`, transparent
  pass-through of legacy plaintext and when no key is set. Reuse for PII at rest.
- Schema: `payout_requests` (schema.sql:893) has `id, user_id, amount_paise,
  status default 'requested', destination, reference, processed_by, processed_at,
  failure_reason`; partial unique index `payout_requests_one_open_per_user`
  (requested|processing). RLS: owner INSERT + SELECT only; no UPDATE/DELETE policy,
  so settlement runs service-role. `tds_withholdings` (schema.sql:1245) keyed
  unique on `payout_id`.
- Cron/webhook secrets live in env; `vercel.json` drives Vercel Cron. No
  `RAZORPAYX_*` vars exist yet.

### The documented hook

`actions/admin/payouts.ts:82-84` already states the plan:

> ponytail: manual settle. To automate, swap the body for a RazorpayX
> /v1/payouts call and let its webhook drive paid/failed — the state machine and
> admin surface stay the same.

This spec fills exactly that hook and adds the structured beneficiary + webhook
RazorpayX needs, nothing more.

## Scope

**In scope:** structured payout methods (bank + UPI) with encrypted PII; a
RazorpayX client; a `disbursePayout` admin action that lazily provisions the
RazorpayX beneficiary and calls `/v1/payouts`; a RazorpayX payout webhook that
flips `processing -> paid|failed`; env gating; unit tests with mocked RazorpayX;
a go-live checklist.

**Out of scope:** changing the balance math, the reputation gate, the
request/approve human checkpoint, or the manual fallback; any live disbursement
from the dev environment; KYC document upload (PAN *number* capture only); payout
method verification flows (penny-drop) — methods are `unverified` until RazorpayX
accepts them on first payout.

## Key decisions (locked with user)

1. **Gating.** Automation-ready but gated behind `RAZORPAYX_*`. Unset → disburse
   path refuses and the manual `settlePayout` is the only path. Both coexist
   permanently; manual is the fallback for failures and edge cases.
2. **Destinations.** Bank (account number + IFSC) and UPI/VPA, each mapped to a
   RazorpayX `fund_account` type (`bank_account` / `vpa`). PAN captured once per
   creator, required before the first payout (TDS/compliance).
3. **Trigger.** Admin approves → system calls `/v1/payouts` → webhook flips the
   row to paid/failed. The human approval checkpoint is preserved (fraud control).
4. **PII at rest.** `account_number` and `pan` are encrypted with
   `encryptSecret`/`decryptSecret` (AES-256-GCM, `BYOK_ENCRYPTION_KEY`). IFSC and
   VPA are not secret and stored plain. Owner never reads raw PII back; a server
   action returns masked values (last 4).

## Architecture

```
Creator ──add method──▶ addPayoutMethod (server action)
                          │ validate (pure) + encrypt PII + service-role insert
                          ▼
                     payout_methods (encrypted PII, no RazorpayX ids yet)
Creator ──request──▶ requestPayout (payout_method_id) ──▶ payout_requests[requested]
                                                            │
Admin ──approve──▶ disbursePayout(payoutRequestId)          │
   requireAdmin → gate on RAZORPAYX_* set                   │
   lazy-create RazorpayX contact + fund_account, cache ids  │
   POST /v1/payouts (idempotency = payout_request id)       │
   UPDATE requested→processing, reference = rzx payout id ──┘
                                                            │
RazorpayX ──webhook──▶ /api/webhooks/razorpayx             ▼
   verify sig → payout.processed  → settle 'paid'  (TDS + email, reuse path)
                payout.failed/reversed → settle 'failed' (reserve returns)
```

When `RAZORPAYX_*` is unset: creators can still add methods and request payouts,
but `disbursePayout` refuses; the admin queue shows the manual settle controls
(today's behaviour) instead of an Approve-&-disburse button.

## Data model

New table `payout_methods`:

```sql
CREATE TABLE IF NOT EXISTS public.payout_methods (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  method_type text NOT NULL CHECK (method_type = ANY (ARRAY['bank_account','vpa'])),
  -- bank_account:
  account_name text,          -- beneficiary name (plain)
  account_number text,        -- ENCRYPTED (enc:v1:...)
  ifsc text,                  -- plain (not secret)
  -- vpa:
  vpa text,                   -- plain (not secret)
  -- compliance (both types):
  pan text,                   -- ENCRYPTED (enc:v1:...)
  -- RazorpayX beneficiary cache (filled lazily on first disburse):
  razorpayx_contact_id text,
  razorpayx_fund_account_id text,
  status text NOT NULL DEFAULT 'unverified'
    CHECK (status = ANY (ARRAY['unverified','active','invalid'])),
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payout_methods_user_idx ON public.payout_methods (user_id);
-- At most one default per user.
CREATE UNIQUE INDEX payout_methods_one_default_per_user
  ON public.payout_methods (user_id) WHERE (is_default);
ALTER TABLE public.payout_methods ENABLE ROW LEVEL SECURITY;
-- No authenticated policies: encrypted PII is never read raw by the client.
-- All access goes through server actions on the service-role client, which
-- bypasses RLS. (Same hardening posture as payout_requests' service-role writes.)
```

`payout_requests` gains one nullable column (old free-text rows keep working):

```sql
ALTER TABLE public.payout_requests
  ADD COLUMN IF NOT EXISTS payout_method_id uuid REFERENCES public.payout_methods(id);
```

`moderation_actions`-style audit is not needed; `payout_requests` already records
`processed_by`/`processed_at`/`reference`.

Migration file: `supabase/migrations/20261020000000_payout_methods.sql` (table +
column + indexes + RLS). Regenerate `lib/database.types.ts` after applying.

## Components

### 1. Validators — `lib/payouts/validate.ts` (pure, no "use server")

Extracted pure functions so they unit-test without DB or network, matching the
`lib/dmca/validate.ts` convention.

```ts
export const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/
export const PAN_RE  = /^[A-Z]{5}[0-9]{4}[A-Z]$/
export const VPA_RE  = /^[a-zA-Z0-9.\-_]{2,}@[a-zA-Z]{2,}$/

export type PayoutMethodInput = {
  method_type: "bank_account" | "vpa"
  account_name?: string
  account_number?: string
  ifsc?: string
  vpa?: string
  pan: string
}
// Returns a field->message map; empty = valid. Normalizes case (IFSC/PAN upper).
export function validatePayoutMethod(input: PayoutMethodInput): Record<string, string>
// "XXXXXX1234" style mask for display.
export function maskAccountNumber(plain: string): string
export function maskPan(plain: string): string
```

Rules: `bank_account` requires `account_name`, `account_number` (9-18 digits),
`ifsc` matching `IFSC_RE`; `vpa` requires `vpa` matching `VPA_RE`; `pan` always
required and matching `PAN_RE`.

### 2. RazorpayX client — `lib/razorpayx/client.ts`

```ts
export function razorpayxConfigured(): boolean   // all RAZORPAYX_* present
export async function rzx(path, init): Promise<any>  // Basic auth, X base url
export async function createContact(args): Promise<{ id: string }>
export async function createFundAccount(args): Promise<{ id: string }>
export async function createPayout(args: {
  fundAccountId: string
  amountPaise: number
  idempotencyKey: string   // = payout_request id, sent as X-Payout-Idempotency
  mode: "IMPS" | "UPI"     // derived from method_type
  referenceId: string
}): Promise<{ id: string; status: string }>
```

Base URL `https://api.razorpay.com/v1`; auth Basic from `RAZORPAYX_KEY_ID` /
`RAZORPAYX_KEY_SECRET`; payouts debit `RAZORPAYX_ACCOUNT_NUMBER` (the business's
RazorpayX virtual account). `razorpayxConfigured()` is the single gate used by
both the admin action and the admin UI. Network errors surface the RazorpayX
`error.description` like the existing `rz()`.

### 3. Payout-method actions — `actions/monetization/payout-methods.ts`

```ts
"use server"
addPayoutMethod({ data: PayoutMethodInput }): Promise<{ success: boolean; error?: string }>
listMyPayoutMethods(): Promise<MaskedPayoutMethod[]>   // last4 only, never raw PII
deletePayoutMethod({ data: { id } }): Promise<{ success: boolean }>
setDefaultPayoutMethod({ data: { id } }): Promise<{ success: boolean }>
```

`addPayoutMethod`: auth, rate-limit (reuse `checkRateLimit`), `validatePayoutMethod`,
encrypt `account_number` + `pan` with `encryptSecret`, insert via service-role
client. `listMyPayoutMethods` decrypts server-side only to mask (last 4), returns
`{ id, method_type, label, pan_last4, status, is_default }`.

### 4. `requestPayout` change — `actions/monetization/payments.ts`

Accept `payout_method_id` in `data`. Load the method (service role), assert it
belongs to the caller and PAN present; set `payout_requests.payout_method_id` and
a human-readable `destination` derived from the method (e.g. `"UPI alice@okhdfc"`
or `"HDFC ••1234"`) for display/back-compat. Keep the free-text `destination`
path working when no `payout_method_id` is supplied (legacy/manual).

### 5. `disbursePayout` — `actions/admin/payouts.ts`

```ts
disbursePayout({ data: { id: string } }): Promise<{ success: boolean; error?: string }>
```

- `requireAdmin()`.
- If `!razorpayxConfigured()` → `{ success: false, error: "RazorpayX is not configured. Settle this payout manually." }`.
- Load the `payout_requests` row (must be `requested`) and its `payout_method_id`
  → method. Error if missing/not requested/no method.
- Lazy beneficiary: if `razorpayx_contact_id` absent, `createContact`; if
  `razorpayx_fund_account_id` absent, `createFundAccount` (decrypt
  `account_number` for bank; `vpa` for UPI). Cache both ids back on the method
  (service-role update) before calling payout, so a retry never double-creates.
- `createPayout` with `idempotencyKey = payout_request.id` (RazorpayX dedupes a
  retried disburse of the same request), `mode` from `method_type`.
- Gated UPDATE `requested -> processing`, `reference = rzx payout id`,
  `processed_by`, `processed_at` (same `.in(["requested"])` idempotency shape as
  `settlePayout`). The webhook finishes the transition; TDS/email happen at
  `paid`, not here.
- On a RazorpayX error, leave the row `requested` (reserve still held) and return
  the error for the admin to retry or settle manually.

### 6. RazorpayX webhook — `app/api/webhooks/razorpayx/route.ts`

Mirror `app/api/webhooks/razorpay/route.ts`:

- Read raw body, require `x-razorpay-signature`, verify with
  `verifyRazorpaySignature(body, sig, process.env.RAZORPAYX_WEBHOOK_SECRET)`;
  500 if the secret is unset, 401 on missing/invalid signature.
- Parse; dispatch by `event`. Map the RazorpayX payout entity's `reference_id` /
  payout id to the `payout_requests` row via `reference`.
  - `payout.processed` → call the existing paid path: reuse `settlePayout`'s
    paid branch by extracting a shared `markPayoutPaid(supabaseAdmin, id, rzxPayoutId)`
    helper (TDS + email + gated `processing->paid`), so the webhook and a manual
    settle share one idempotent implementation.
  - `payout.failed` / `payout.reversed` → shared `markPayoutFailed(supabaseAdmin,
    id, reason)` (gated `processing|requested -> failed`; reserve returns via
    balance math). `payout.reversed` can arrive after `paid`; the gated transition
    makes a post-paid reversal a no-op here — handle reversal-after-paid as a
    manual clawback + `alertOps`, same posture as `reversePaidPurchase`.
- Unknown events → 200 ignore. Handler error → `alertOps` + 500 (RazorpayX
  retries), matching the pay-in route.

Refactor note: `settlePayout`'s paid/failed bodies are extracted into
`markPayoutPaid` / `markPayoutFailed` pure-ish helpers (take the service-role
client as a param, like `settlePaidPurchase`) so manual settle, disburse-failure,
and the webhook all route through the same idempotent transitions. This is the
only change to existing settle behaviour and it is behaviour-preserving.

### 7. Creator UI

A payout-methods section (add bank/UPI form + list with masked values, set
default, delete) on the existing earnings/withdraw surface. The withdraw form
selects a saved method instead of typing free text when `RAZORPAYX_*` is live;
falls back to the free-text field otherwise. shadcn components, matching existing
forms (Card/Input/Label/Select/Button), controlled state like the DMCA forms.

### 8. Admin UI

In the moderation/payout admin surface, when `razorpayxConfigured()`: each
`requested` payout shows **Approve & disburse** (calls `disbursePayout`) alongside
the manual settle controls; `processing` rows show a "disbursing" badge. When not
configured: only the manual settle controls (today). The config flag is read
server-side and passed as a prop.

## Environment

New vars (all required together for automation; absent = manual-only):

- `RAZORPAYX_KEY_ID`
- `RAZORPAYX_KEY_SECRET`
- `RAZORPAYX_ACCOUNT_NUMBER` — business RazorpayX virtual account the payouts debit
- `RAZORPAYX_WEBHOOK_SECRET` — for payout webhook signature verification

`BYOK_ENCRYPTION_KEY` (already specified for prod) is reused to encrypt payout PII;
no new encryption key. Document all four in `.env.example` and the go-live doc.

## Error handling

- Missing/invalid config at disburse → clean refusal, row stays `requested`.
- RazorpayX API error mid-disburse → ids cached if created, row stays `requested`,
  reserve held; admin retries (idempotency key prevents a double payout) or settles
  manually.
- Webhook signature failure → 401, no state change.
- Duplicate webhook delivery → gated transitions make it a no-op.
- Reversal after paid → no silent balance change; `alertOps` for manual clawback.
- Invalid beneficiary (bad IFSC/VPA) → RazorpayX rejects at fund_account or payout
  creation; surfaced as the disburse error and/or a `payout.failed` webhook →
  `failed`, reserve returns, creator emailed.

## Testing

No RazorpayX test keys in this environment, so RazorpayX calls are mocked.

- `tests/unit/payout-validate.test.ts` — IFSC/PAN/VPA accept+reject, bank vs vpa
  required-field matrix, masking.
- `tests/unit/payout-methods.test.ts` — `addPayoutMethod` encrypts
  account_number+pan before insert (assert stored value starts `enc:v1:` via the
  fake client's recorded payload), validation rejection, `listMyPayoutMethods`
  returns masked only.
- `tests/unit/disburse-payout.test.ts` — gate refuses when unconfigured; happy
  path builds the correct `/v1/payouts` payload with `idempotencyKey = request id`,
  caches contact+fund_account ids, sets `processing`; lazy-create skipped when ids
  present; RazorpayX error leaves row `requested`.
- `tests/unit/razorpayx-webhook.test.ts` (or `tests/webhook/`) — signature verify
  via `verifyRazorpaySignature`; `payout.processed` → paid + TDS row + email;
  `payout.failed` → failed; duplicate delivery idempotent; reversal-after-paid
  alerts, no balance change.
- Mock RazorpayX by injecting the client or stubbing `rzx` (module mock, as the
  DMCA tests mock the supabase clients).

**Go-live checklist** (`docs/payouts-go-live.md`, run once keys exist): provision
RazorpayX account + KYC; set the four `RAZORPAYX_*` vars + confirm
`BYOK_ENCRYPTION_KEY` in prod; register the payout webhook URL + events
(`payout.processed`, `payout.failed`, `payout.reversed`) with the webhook secret;
one real low-value end-to-end payout to a test beneficiary; confirm TDS row + email
+ `paid`.

## Review focus (inputs no test fully exercises)

1. Reversal webhook arriving after `paid` — must not silently re-credit or
   double-debit; manual clawback + alert.
2. Double **Approve & disburse** click — idempotency key + gated `requested->
   processing` must yield exactly one RazorpayX payout.
3. Beneficiary created but payout call fails — cached ids must prevent a second
   contact/fund_account on retry.
4. Creator edits/deletes a payout method that a `processing` payout references —
   disburse already captured the fund_account id on the request's method; deletion
   should be blocked or soft while an open payout references it.
5. `account_number`/`pan` round-trip — encrypted on write, decrypted only
   server-side for the RazorpayX call and masking, never returned raw to any client.
```
