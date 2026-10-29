# Payout Automation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Automate creator payout disbursement via RazorpayX — admin approves, system calls `/v1/payouts`, a webhook reconciles paid/failed — gated behind `RAZORPAYX_*` so it ships at zero cost with manual settle as the permanent fallback.

**Architecture:** Fill the documented `settlePayout` hook. Add a `payout_methods` table (bank + UPI, PII encrypted with the existing `encryptSecret`), pure validators, a RazorpayX REST client mirroring the existing `rz()`, a `disbursePayout` admin action that lazily provisions the RazorpayX beneficiary and calls payouts, and a payout webhook that drives the existing state machine through shared `markPayoutPaid`/`markPayoutFailed` helpers extracted from `settlePayout`. Balance math (`computeWithdrawableBalancePaise`) is untouched.

**Tech Stack:** Next.js 16.2.6 (App Router, async params, route handlers), TypeScript, Supabase (service-role for sensitive writes), node:crypto (AES-256-GCM, HMAC), node:test + `tests/unit/fake-supabase.ts`, RazorpayX REST.

**Spec:** docs/superpowers/specs/2026-10-13-payout-automation-design.md

## Global Constraints

- INR only, amounts are paise integers. Never add free currency (Insight Points, credits) to withdrawable money — every balance path goes through `computeWithdrawableBalancePaise`.
- PII (`account_number`, `pan`) encrypted at rest via `encryptSecret` from `lib/crypto.ts`; never return raw PII to any client (mask last 4 only).
- All sensitive DB access (payout_methods, settlement) runs on the service-role client (`createServiceRoleClient`); identity/role via `createAdminClient` + role check (`requireAdmin` pattern).
- Automation is gated: `razorpayxConfigured()` must be true (all four `RAZORPAYX_*` set) or `disbursePayout` refuses and the admin UI shows manual settle only.
- Disburse is idempotent: idempotency key = `payout_request.id`; all status transitions are gated UPDATEs (`.in("status", [...])`).
- Before writing any Next.js route handler, read the relevant guide in `node_modules/next/dist/docs/` (per AGENTS.md).
- Test runner: single file `npx tsx --test --experimental-test-module-mocks tests/unit/<file>.test.ts`; full suite `pnpm test:unit`. `pnpm typecheck` = `tsc --noEmit`. `pnpm lint` = eslint (no `_`-prefix unused-var ignore — avoid unused bindings).
- Commits: normal prose, end with `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`.
- Migrations applied locally via: `cat supabase/migrations/<file>.sql | docker exec -i supabase_db_mycelium-next psql -U postgres -d postgres`.

## Review Focus

1. **Reversal webhook after `paid`** — `payout.reversed` can arrive post-settlement; the gated `processing->failed` transition must make it a no-op (no re-credit), and the handler must `alertOps` for a manual clawback. → Task 7.
2. **Double approve-and-disburse** — two clicks must yield exactly one RazorpayX payout: idempotency key + gated `requested->processing`. → Task 6.
3. **Beneficiary created but payout call fails** — contact/fund_account ids must be cached before the payout call so a retry never double-creates. → Task 6.
4. **Delete a payout method referenced by an open payout** — deletion blocked while a `requested`/`processing` payout references it. → Task 4.
5. **PII round-trip** — `account_number`/`pan` encrypted on write, decrypted only server-side for the RazorpayX call and masking, never returned raw. → Tasks 4, 6.

## File Structure

- `supabase/migrations/20261020000000_payout_methods.sql` — new table, column, indexes, RLS (Task 1).
- `lib/database.types.ts` — regenerated types (Task 1).
- `lib/payouts/validate.ts` — pure validators + masks (Task 2).
- `lib/razorpayx/client.ts` — RazorpayX REST client + config gate (Task 3).
- `actions/monetization/payout-methods.ts` — creator method CRUD (Task 4).
- `actions/monetization/payments.ts` — `requestPayout` accepts `payout_method_id` (Task 5).
- `actions/admin/payouts.ts` — extract `markPayoutPaid`/`markPayoutFailed`, add `disbursePayout` (Task 6).
- `app/api/webhooks/razorpayx/route.ts` — payout webhook (Task 7).
- `app/.../earnings` withdraw UI + payout-methods section (Task 8).
- `app/admin/moderation/*` payout admin approve-and-disburse (Task 9).
- `.env.example`, `docs/payouts-go-live.md` (Task 10).
- Tests: `tests/unit/payout-validate.test.ts`, `payout-methods.test.ts`, `disburse-payout.test.ts`, `razorpayx-webhook.test.ts`.

---

### Task 1: Migration — payout_methods table + payout_requests link

**Files:**
- Create: `supabase/migrations/20261020000000_payout_methods.sql`
- Modify: `lib/database.types.ts` (regenerate)

**Interfaces:**
- Produces: table `payout_methods` (columns per spec), `payout_requests.payout_method_id uuid` nullable FK. Consumed by Tasks 4, 5, 6.

- [ ] **Step 1: Write the migration**

```sql
-- Structured payout beneficiaries for RazorpayX disbursement. PII
-- (account_number, pan) is stored encrypted (enc:v1:...) by the app layer;
-- IFSC and VPA are not secret. RazorpayX contact/fund_account ids are cached
-- lazily on first disburse. No authenticated RLS policies: encrypted PII is
-- never read raw by the client — all access is via service-role server actions.
CREATE TABLE IF NOT EXISTS public.payout_methods (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  method_type text NOT NULL CHECK (method_type = ANY (ARRAY['bank_account'::text,'vpa'::text])),
  account_name text,
  account_number text,
  ifsc text,
  vpa text,
  pan text,
  razorpayx_contact_id text,
  razorpayx_fund_account_id text,
  status text NOT NULL DEFAULT 'unverified'
    CHECK (status = ANY (ARRAY['unverified'::text,'active'::text,'invalid'::text])),
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payout_methods_user_idx ON public.payout_methods (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS payout_methods_one_default_per_user
  ON public.payout_methods (user_id) WHERE (is_default);
ALTER TABLE public.payout_methods ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.payout_requests
  ADD COLUMN IF NOT EXISTS payout_method_id uuid REFERENCES public.payout_methods(id);
```

- [ ] **Step 2: Apply the migration locally**

Run: `cat supabase/migrations/20261020000000_payout_methods.sql | docker exec -i supabase_db_mycelium-next psql -U postgres -d postgres`
Expected: `CREATE TABLE`, `CREATE INDEX` ×2, `ALTER TABLE` ×2 (no error).

- [ ] **Step 3: Verify table + RLS**

Run: `docker exec -i supabase_db_mycelium-next psql -U postgres -d postgres -c "select relrowsecurity from pg_class where relname='payout_methods';"`
Expected: `t` (RLS enabled).

- [ ] **Step 4: Regenerate types**

Regenerate `lib/database.types.ts` the same way the DMCA migration did (project's type-gen command against the local DB), or hand-add the `payout_methods` Row/Insert/Update plus `payout_requests.payout_method_id: string | null` if the generator is unavailable. Keep the diff additive.

Run: `pnpm typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261020000000_payout_methods.sql lib/database.types.ts
git commit -m "feat(payouts): payout_methods table + payout_requests link"
```

---

### Task 2: Pure validators

**Files:**
- Create: `lib/payouts/validate.ts`
- Test: `tests/unit/payout-validate.test.ts`

**Interfaces:**
- Produces: `IFSC_RE`, `PAN_RE`, `VPA_RE`, `PayoutMethodInput` type, `validatePayoutMethod(input): Record<string,string>`, `maskAccountNumber(plain): string`, `maskPan(plain): string`. Consumed by Tasks 4, 8.

- [ ] **Step 1: Write the failing test**

```ts
import { test } from "node:test"
import assert from "node:assert/strict"
import {
  validatePayoutMethod, maskAccountNumber, maskPan, IFSC_RE, PAN_RE, VPA_RE,
} from "@/lib/payouts/validate"

test("accepts a valid bank method", () => {
  const e = validatePayoutMethod({
    method_type: "bank_account", account_name: "Alice",
    account_number: "12345678901", ifsc: "HDFC0001234", pan: "ABCDE1234F",
  })
  assert.deepEqual(e, {})
})
test("rejects bad IFSC, VPA, PAN", () => {
  assert.equal(IFSC_RE.test("hdfc0001234"), false)   // lower
  assert.equal(IFSC_RE.test("HDFC1001234"), false)   // 5th char not 0
  assert.equal(VPA_RE.test("alice"), false)          // no @
  assert.equal(PAN_RE.test("ABCDE12345"), false)     // last not letter
})
test("bank requires account fields; vpa requires vpa", () => {
  const b = validatePayoutMethod({ method_type: "bank_account", pan: "ABCDE1234F" })
  assert.ok(b.account_number && b.ifsc && b.account_name)
  const v = validatePayoutMethod({ method_type: "vpa", pan: "ABCDE1234F" })
  assert.ok(v.vpa)
})
test("pan always required", () => {
  const e = validatePayoutMethod({ method_type: "vpa", vpa: "alice@okhdfc" } as any)
  assert.ok(e.pan)
})
test("masks reveal only last 4", () => {
  assert.equal(maskAccountNumber("12345678901"), "•••••••1234")
  assert.equal(maskPan("ABCDE1234F"), "••••••234F")
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test --experimental-test-module-mocks tests/unit/payout-validate.test.ts`
Expected: FAIL — module `@/lib/payouts/validate` not found.

- [ ] **Step 3: Write the implementation**

```ts
export const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/
export const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/
export const VPA_RE = /^[a-zA-Z0-9.\-_]{2,}@[a-zA-Z]{2,}$/

export type PayoutMethodInput = {
  method_type: "bank_account" | "vpa"
  account_name?: string
  account_number?: string
  ifsc?: string
  vpa?: string
  pan: string
}

export function validatePayoutMethod(input: PayoutMethodInput): Record<string, string> {
  const e: Record<string, string> = {}
  const pan = (input.pan ?? "").trim().toUpperCase()
  if (!pan) e.pan = "PAN is required for payouts."
  else if (!PAN_RE.test(pan)) e.pan = "Enter a valid PAN (e.g. ABCDE1234F)."

  if (input.method_type === "bank_account") {
    if (!(input.account_name ?? "").trim()) e.account_name = "Account holder name is required."
    const acct = (input.account_number ?? "").trim()
    if (!/^[0-9]{9,18}$/.test(acct)) e.account_number = "Enter a valid account number."
    const ifsc = (input.ifsc ?? "").trim().toUpperCase()
    if (!IFSC_RE.test(ifsc)) e.ifsc = "Enter a valid IFSC code."
  } else if (input.method_type === "vpa") {
    if (!VPA_RE.test((input.vpa ?? "").trim())) e.vpa = "Enter a valid UPI ID (e.g. name@bank)."
  } else {
    e.method_type = "Choose bank account or UPI."
  }
  return e
}

export function maskAccountNumber(plain: string): string {
  const s = (plain ?? "").trim()
  return s.length <= 4 ? s : "•".repeat(s.length - 4) + s.slice(-4)
}
export function maskPan(plain: string): string {
  const s = (plain ?? "").trim()
  return s.length <= 4 ? s : "•".repeat(s.length - 4) + s.slice(-4)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx --test --experimental-test-module-mocks tests/unit/payout-validate.test.ts`
Expected: PASS (5/5).

- [ ] **Step 5: Commit**

```bash
git add lib/payouts/validate.ts tests/unit/payout-validate.test.ts
git commit -m "feat(payouts): pure validators for bank/UPI payout methods"
```

---

### Task 3: RazorpayX client

**Files:**
- Create: `lib/razorpayx/client.ts`
- Test: `tests/unit/razorpayx-client.test.ts`

**Interfaces:**
- Produces: `razorpayxConfigured(): boolean`, `rzx(path, init?): Promise<any>`, `createContact(args): Promise<{id:string}>`, `createFundAccount(args): Promise<{id:string}>`, `createPayout(args): Promise<{id:string;status:string}>`, `payoutModeFor(methodType): "IMPS"|"UPI"`. Consumed by Tasks 6, 9.

- [ ] **Step 1: Write the failing test**

```ts
import { test } from "node:test"
import assert from "node:assert/strict"
import { razorpayxConfigured, payoutModeFor } from "@/lib/razorpayx/client"

test("razorpayxConfigured false when any var missing", () => {
  delete process.env.RAZORPAYX_KEY_ID
  assert.equal(razorpayxConfigured(), false)
})
test("razorpayxConfigured true when all four set", () => {
  process.env.RAZORPAYX_KEY_ID = "k"
  process.env.RAZORPAYX_KEY_SECRET = "s"
  process.env.RAZORPAYX_ACCOUNT_NUMBER = "2323230000000000"
  process.env.RAZORPAYX_WEBHOOK_SECRET = "w"
  assert.equal(razorpayxConfigured(), true)
})
test("mode maps bank->IMPS, vpa->UPI", () => {
  assert.equal(payoutModeFor("bank_account"), "IMPS")
  assert.equal(payoutModeFor("vpa"), "UPI")
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test --experimental-test-module-mocks tests/unit/razorpayx-client.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write the implementation**

```ts
const RZX_BASE = "https://api.razorpay.com/v1"

const RZX_VARS = [
  "RAZORPAYX_KEY_ID", "RAZORPAYX_KEY_SECRET",
  "RAZORPAYX_ACCOUNT_NUMBER", "RAZORPAYX_WEBHOOK_SECRET",
] as const

export function razorpayxConfigured(): boolean {
  return RZX_VARS.every((k) => !!process.env[k])
}

function rzxAuth(): string {
  const id = process.env.RAZORPAYX_KEY_ID
  const secret = process.env.RAZORPAYX_KEY_SECRET
  if (!id || !secret) throw new Error("RazorpayX not configured")
  return "Basic " + Buffer.from(`${id}:${secret}`).toString("base64")
}

export async function rzx(path: string, init: RequestInit = {}) {
  const res = await fetch(`${RZX_BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: rzxAuth(), ...(init.headers ?? {}) },
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    const msg = (body as { error?: { description?: string } })?.error?.description ?? `RazorpayX ${res.status}`
    throw new Error(msg)
  }
  return body
}

export function payoutModeFor(methodType: "bank_account" | "vpa"): "IMPS" | "UPI" {
  return methodType === "vpa" ? "UPI" : "IMPS"
}

export async function createContact(args: { name: string; referenceId: string }): Promise<{ id: string }> {
  return rzx("/contacts", {
    method: "POST",
    body: JSON.stringify({ name: args.name, type: "customer", reference_id: args.referenceId }),
  })
}

export async function createFundAccount(args: {
  contactId: string
  methodType: "bank_account" | "vpa"
  bank?: { name: string; ifsc: string; accountNumber: string }
  vpa?: string
}): Promise<{ id: string }> {
  const payload =
    args.methodType === "vpa"
      ? { contact_id: args.contactId, account_type: "vpa", vpa: { address: args.vpa } }
      : {
          contact_id: args.contactId, account_type: "bank_account",
          bank_account: { name: args.bank!.name, ifsc: args.bank!.ifsc, account_number: args.bank!.accountNumber },
        }
  return rzx("/fund_accounts", { method: "POST", body: JSON.stringify(payload) })
}

export async function createPayout(args: {
  fundAccountId: string
  amountPaise: number
  idempotencyKey: string
  mode: "IMPS" | "UPI"
  referenceId: string
}): Promise<{ id: string; status: string }> {
  return rzx("/payouts", {
    method: "POST",
    headers: { "X-Payout-Idempotency": args.idempotencyKey },
    body: JSON.stringify({
      account_number: process.env.RAZORPAYX_ACCOUNT_NUMBER,
      fund_account_id: args.fundAccountId,
      amount: args.amountPaise,
      currency: "INR",
      mode: args.mode,
      purpose: "payout",
      reference_id: args.referenceId,
      queue_if_low_balance: true,
    }),
  })
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx --test --experimental-test-module-mocks tests/unit/razorpayx-client.test.ts`
Expected: PASS (3/3).

- [ ] **Step 5: Commit**

```bash
git add lib/razorpayx/client.ts tests/unit/razorpayx-client.test.ts
git commit -m "feat(payouts): RazorpayX REST client + config gate"
```

---

### Task 4: Creator payout-method actions

**Files:**
- Create: `actions/monetization/payout-methods.ts`
- Test: `tests/unit/payout-methods.test.ts`

**Interfaces:**
- Consumes: `validatePayoutMethod`, `maskAccountNumber`, `maskPan` (Task 2); `encryptSecret`/`decryptSecret` (`lib/crypto`); supabase factories; `checkRateLimit`.
- Produces: `addPayoutMethod({data})`, `listMyPayoutMethods()`, `deletePayoutMethod({data:{id}})`, `setDefaultPayoutMethod({data:{id}})`, type `MaskedPayoutMethod`. Consumed by Tasks 5 (reads method), 8 (UI).

- [ ] **Step 1: Write the failing test**

```ts
import { test, before, mock } from "node:test"
import assert from "node:assert/strict"
import { makeFakeClient, ResolveCtx } from "./fake-supabase"

let currentFake: ReturnType<typeof makeFakeClient>
mock.module("@/lib/supabase/server", {
  namedExports: {
    createAdminClient: async () => currentFake,
    createClient: async () => currentFake,
    createServiceRoleClient: async () => currentFake,
  },
})
mock.module("@/lib/rate-limit.server", {
  namedExports: { checkRateLimit: async () => ({ ok: true, remaining: 9, resetAt: new Date() }) },
})
// Real lib/crypto with no key configured would pass through plaintext, which
// defeats the encryption assertion. Force a key so enc:v1: prefix is produced.
process.env.BYOK_ENCRYPTION_KEY = "45db38c4fa670bf1abdd26c4a8f75d234c236e0415ed149b4e14a231b04e79db"

let pm: typeof import("@/actions/monetization/payout-methods")
before(async () => { pm = await import("@/actions/monetization/payout-methods") })

test("addPayoutMethod encrypts account_number and pan before insert", async () => {
  currentFake = makeFakeClient((): any => ({ data: null, error: null }))
  const r = await pm.addPayoutMethod({ data: {
    method_type: "bank_account", account_name: "Alice",
    account_number: "12345678901", ifsc: "HDFC0001234", pan: "ABCDE1234F",
  } })
  assert.equal(r.success, true)
  const ins = currentFake.calls.find((c) => c.table === "payout_methods" && c.op === "insert") as any
  assert.ok(ins.rows.account_number.startsWith("enc:v1:"), "account_number encrypted")
  assert.ok(ins.rows.pan.startsWith("enc:v1:"), "pan encrypted")
  assert.equal(ins.rows.ifsc, "HDFC0001234", "ifsc plain")
})

test("addPayoutMethod rejects invalid input, no insert", async () => {
  currentFake = makeFakeClient((): any => ({ data: null }))
  const r = await pm.addPayoutMethod({ data: { method_type: "vpa", vpa: "nope", pan: "ABCDE1234F" } })
  assert.equal(r.success, false)
  assert.equal(currentFake.calls.length, 0)
})

test("listMyPayoutMethods returns masked only, never raw", async () => {
  const { encryptSecret } = await import("@/lib/crypto")
  currentFake = makeFakeClient(({ table, op }: ResolveCtx): any => {
    if (table === "payout_methods" && op === "select")
      return { data: [{
        id: "pm1", method_type: "bank_account", account_name: "Alice",
        account_number: encryptSecret("12345678901"), ifsc: "HDFC0001234",
        vpa: null, pan: encryptSecret("ABCDE1234F"), status: "unverified", is_default: true,
      }] }
    return { data: null }
  })
  const list = await pm.listMyPayoutMethods()
  assert.equal(list[0].pan_last4, "234F")
  assert.equal((list[0] as any).account_number, undefined, "no raw account_number leaked")
})

test("deletePayoutMethod blocked while an open payout references it", async () => {
  currentFake = makeFakeClient(({ table, op }: ResolveCtx): any => {
    if (table === "payout_requests" && op === "select")
      return { data: [{ id: "p1", status: "requested" }] }
    return { data: null }
  })
  const r = await pm.deletePayoutMethod({ data: { id: "pm1" } })
  assert.equal(r.success, false)
  assert.equal(currentFake.calls.find((c) => c.op === "delete"), undefined, "no delete issued")
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test --experimental-test-module-mocks tests/unit/payout-methods.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write the implementation**

```ts
"use server"
import { createAdminClient, createServiceRoleClient } from "@/lib/supabase/server"
import { encryptSecret, decryptSecret } from "@/lib/crypto"
import { checkRateLimit } from "@/lib/rate-limit.server"
import {
  validatePayoutMethod, maskAccountNumber, maskPan, type PayoutMethodInput,
} from "@/lib/payouts/validate"

export type MaskedPayoutMethod = {
  id: string
  method_type: "bank_account" | "vpa"
  label: string
  account_last4: string | null
  pan_last4: string
  status: string
  is_default: boolean
}

async function currentUserId(): Promise<string | null> {
  const auth = await createAdminClient()
  const { data } = await auth.auth.getUser()
  return data?.user?.id ?? null
}

export async function addPayoutMethod(args: { data: PayoutMethodInput }) {
  const userId = await currentUserId()
  if (!userId) return { success: false, error: "Unauthorized" }
  const rl = await checkRateLimit("payout_method_add", userId, 10, 3600)
  if (!rl.ok) return { success: false, error: "Too many attempts. Please wait." }

  const errors = validatePayoutMethod(args.data)
  if (Object.keys(errors).length) return { success: false, error: Object.values(errors)[0] }

  const svc = await createServiceRoleClient()
  const pan = args.data.pan.trim().toUpperCase()
  const row: Record<string, unknown> = {
    user_id: userId,
    method_type: args.data.method_type,
    pan: encryptSecret(pan),
    status: "unverified",
  }
  if (args.data.method_type === "bank_account") {
    row.account_name = args.data.account_name!.trim()
    row.account_number = encryptSecret(args.data.account_number!.trim())
    row.ifsc = args.data.ifsc!.trim().toUpperCase()
  } else {
    row.vpa = args.data.vpa!.trim()
  }
  const { error } = await svc.from("payout_methods").insert(row)
  if (error) {
    console.error("[server] addPayoutMethod:", error)
    return { success: false, error: "Could not save payout method." }
  }
  return { success: true }
}

export async function listMyPayoutMethods(): Promise<MaskedPayoutMethod[]> {
  const userId = await currentUserId()
  if (!userId) return []
  const svc = await createServiceRoleClient()
  const { data } = await svc
    .from("payout_methods")
    .select("id, method_type, account_name, account_number, ifsc, vpa, pan, status, is_default")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
  return (data ?? []).map((m: any) => {
    const acct = m.account_number ? decryptSecret(m.account_number) : null
    const label =
      m.method_type === "vpa"
        ? `UPI ${m.vpa}`
        : `${m.account_name} ${acct ? maskAccountNumber(acct) : ""}`.trim()
    return {
      id: m.id, method_type: m.method_type, label,
      account_last4: acct ? acct.slice(-4) : null,
      pan_last4: maskPan(decryptSecret(m.pan)).slice(-4),
      status: m.status, is_default: m.is_default,
    }
  })
}

export async function deletePayoutMethod(args: { data: { id: string } }) {
  const userId = await currentUserId()
  if (!userId) return { success: false, error: "Unauthorized" }
  const svc = await createServiceRoleClient()
  // Block deletion while an open payout references this method.
  const { data: open } = await svc
    .from("payout_requests")
    .select("id, status")
    .eq("payout_method_id", args.data.id)
    .in("status", ["requested", "processing"])
  if ((open ?? []).length)
    return { success: false, error: "A payout is in progress on this method." }
  await svc.from("payout_methods").delete().eq("id", args.data.id).eq("user_id", userId)
  return { success: true }
}

export async function setDefaultPayoutMethod(args: { data: { id: string } }) {
  const userId = await currentUserId()
  if (!userId) return { success: false, error: "Unauthorized" }
  const svc = await createServiceRoleClient()
  await svc.from("payout_methods").update({ is_default: false }).eq("user_id", userId)
  await svc.from("payout_methods").update({ is_default: true }).eq("id", args.data.id).eq("user_id", userId)
  return { success: true }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx --test --experimental-test-module-mocks tests/unit/payout-methods.test.ts`
Expected: PASS (4/4).

- [ ] **Step 5: Run the full suite + commit**

Run: `pnpm test:unit`
Expected: PASS (all).

```bash
git add actions/monetization/payout-methods.ts tests/unit/payout-methods.test.ts
git commit -m "feat(payouts): creator payout-method CRUD with encrypted PII"
```

---

### Task 5: requestPayout accepts a payout method

**Files:**
- Modify: `actions/monetization/payments.ts` (`requestPayout`, line 616-679)
- Test: `tests/unit/payments-request-payout.test.ts` (new) OR extend existing payout test if present

**Interfaces:**
- Consumes: `payout_methods` row (Task 1/4).
- Produces: `requestPayout` accepting `data.payout_method_id?: string`; sets `payout_requests.payout_method_id` + derived `destination`. Consumed by Task 8.

- [ ] **Step 1: Write the failing test**

```ts
import { test, before, mock } from "node:test"
import assert from "node:assert/strict"
import { makeFakeClient, ResolveCtx } from "./fake-supabase"

let currentFake: ReturnType<typeof makeFakeClient>
mock.module("@/lib/supabase/server", {
  namedExports: {
    createAdminClient: async () => currentFake,
    createClient: async () => currentFake,
    createServiceRoleClient: async () => currentFake,
  },
})
mock.module("@/lib/rate-limit.server", {
  namedExports: { checkRateLimit: async () => ({ ok: true, remaining: 9, resetAt: new Date() }) },
})
mock.module("@/lib/restrictions", { namedExports: { assertNotRestricted: async () => {} } })

let pay: typeof import("@/actions/monetization/payments")
before(async () => { pay = await import("@/actions/monetization/payments") })

test("requestPayout with a method sets payout_method_id + derived destination", async () => {
  currentFake = makeFakeClient(({ table, op }: ResolveCtx): any => {
    if (table === "payout_methods" && op === "select")
      return { data: { id: "pm1", user_id: "u1", method_type: "vpa", vpa: "alice@okhdfc", pan: "enc:v1:x" } }
    if (table === "tips" && op === "select") return { data: [{ net_paise: 100000, created_at: null }] }
    if (table === "earnings_ledger" && op === "select") return { data: [] }
    if (table === "payout_requests" && op === "select") return { data: [] }
    return { data: null, error: null }
  })
  const r = await pay.requestPayout({ data: { amountPaise: 50000, payout_method_id: "pm1" } })
  assert.equal(r.success, true)
  const ins = currentFake.calls.find((c) => c.table === "payout_requests" && c.op === "insert") as any
  assert.equal(ins.rows.payout_method_id, "pm1")
  assert.match(ins.rows.destination, /alice@okhdfc/)
})

test("requestPayout rejects a method with no PAN", async () => {
  currentFake = makeFakeClient(({ table, op }: ResolveCtx): any => {
    if (table === "payout_methods" && op === "select")
      return { data: { id: "pm1", user_id: "u1", method_type: "vpa", vpa: "a@b", pan: null } }
    if (table === "tips" && op === "select") return { data: [{ net_paise: 100000, created_at: null }] }
    if (table === "earnings_ledger" && op === "select") return { data: [] }
    if (table === "payout_requests" && op === "select") return { data: [] }
    return { data: null, error: null }
  })
  const r = await pay.requestPayout({ data: { amountPaise: 50000, payout_method_id: "pm1" } })
  assert.equal(r.success ?? false, false)
})
```

Note: `requestPayout` currently throws on error. If the test harness needs a `{success:false}` shape, wrap the new method-validation errors in the same `throw new Error(...)` style the function already uses and assert via `assert.rejects`. Match the existing return/throw convention of `requestPayout` — do not change its error contract for the legacy path.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test --experimental-test-module-mocks tests/unit/payments-request-payout.test.ts`
Expected: FAIL — `payout_method_id` ignored, insert has no such field (or legacy "destination required" throws).

- [ ] **Step 3: Modify requestPayout**

In the `__handler` data type, add `payout_method_id?: string`. After the balance/amount checks and before the insert, replace the free-text destination block with:

```ts
let destination = typeof data.destination === "string" ? data.destination.trim() : ""
let payoutMethodId: string | null = null
if (data.payout_method_id) {
  const svc = await createServiceRoleClient()
  const { data: method } = await svc
    .from("payout_methods")
    .select("id, user_id, method_type, account_name, ifsc, vpa, pan")
    .eq("id", data.payout_method_id)
    .maybeSingle()
  if (!method || method.user_id !== context.userId)
    throw new Error("Payout method not found.")
  if (!method.pan)
    throw new Error("Add your PAN to this payout method before withdrawing.")
  payoutMethodId = method.id
  destination =
    method.method_type === "vpa"
      ? `UPI ${method.vpa}`
      : `${method.account_name} (${method.ifsc})`
}
if (!destination)
  throw new Error("Add a UPI ID or bank account to receive the payout.")
```

Then add `payout_method_id: payoutMethodId` to the `.insert({...})` object.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx --test --experimental-test-module-mocks tests/unit/payments-request-payout.test.ts`
Expected: PASS.

- [ ] **Step 5: Full suite + commit**

Run: `pnpm test:unit`
Expected: PASS (all).

```bash
git add actions/monetization/payments.ts tests/unit/payments-request-payout.test.ts
git commit -m "feat(payouts): requestPayout links a structured payout method"
```

---

### Task 6: Extract settle helpers + disbursePayout

**Files:**
- Modify: `actions/admin/payouts.ts`
- Test: `tests/unit/disburse-payout.test.ts`

**Interfaces:**
- Consumes: `razorpayxConfigured`, `createContact`, `createFundAccount`, `createPayout`, `payoutModeFor` (Task 3); `decryptSecret`; `payout_methods` + `payout_requests` (Task 1); `tdsOnPayoutPaise`/`indianFyQuarter` (`lib/tax`).
- Produces: exported `markPayoutPaid(svc, id, reference)`, `markPayoutFailed(svc, id, reason)` (idempotent, service-role client param); `disbursePayout({data:{id}})`. Consumed by Task 7 (webhook), Task 9 (admin UI).

- [ ] **Step 1: Write the failing test**

```ts
import { test, before, mock } from "node:test"
import assert from "node:assert/strict"
import { makeFakeClient, ResolveCtx } from "./fake-supabase"

let currentFake: ReturnType<typeof makeFakeClient>
mock.module("@/lib/supabase/server", {
  namedExports: {
    createAdminClient: async () => currentFake,
    createClient: async () => currentFake,
    createServiceRoleClient: async () => currentFake,
  },
})
// user_roles must contain admin for requireAdmin.
function adminFake(resolve: (c: ResolveCtx) => any) {
  return makeFakeClient((ctx: ResolveCtx) => {
    if (ctx.table === "user_roles") return { data: [{ role: "admin" }] }
    return resolve(ctx)
  }, "admin1")
}

let created: any[] = []
mock.module("@/lib/razorpayx/client", {
  namedExports: {
    razorpayxConfigured: () => rzxOn,
    payoutModeFor: (t: string) => (t === "vpa" ? "UPI" : "IMPS"),
    createContact: async () => { created.push("contact"); return { id: "cont_1" } },
    createFundAccount: async () => { created.push("fund"); return { id: "fa_1" } },
    createPayout: async (a: any) => { created.push(a); return { id: "pout_1", status: "processing" } },
  },
})
let rzxOn = true

let adm: typeof import("@/actions/admin/payouts")
before(async () => { adm = await import("@/actions/admin/payouts") })

test("disbursePayout refuses when RazorpayX unconfigured", async () => {
  rzxOn = false
  currentFake = adminFake(() => ({ data: null }))
  const r = await adm.disbursePayout({ data: { id: "p1" } })
  assert.equal(r.success, false)
  assert.match(r.error!, /not configured/i)
  rzxOn = true
})

test("disbursePayout creates beneficiary, calls payout with idempotency key, sets processing", async () => {
  created = []
  currentFake = adminFake(({ table, op }: ResolveCtx): any => {
    if (table === "payout_requests" && op === "select")
      return { data: { id: "p1", user_id: "u1", amount_paise: 50000, status: "requested", payout_method_id: "pm1" } }
    if (table === "payout_methods" && op === "select")
      return { data: { id: "pm1", method_type: "vpa", vpa: "alice@okhdfc", account_name: null, ifsc: null, account_number: null, pan: "enc:v1:x", razorpayx_contact_id: null, razorpayx_fund_account_id: null } }
    if (table === "payout_requests" && op === "update") return { data: { id: "p1" } }
    return { data: null, error: null }
  })
  const r = await adm.disbursePayout({ data: { id: "p1" } })
  assert.equal(r.success, true)
  const payoutCall = created.find((c) => c && c.idempotencyKey)
  assert.equal(payoutCall.idempotencyKey, "p1", "idempotency key = request id")
  const upd = currentFake.calls.find((c) => c.table === "payout_requests" && c.op === "update") as any
  assert.equal(upd.vals.status, "processing")
  assert.equal(upd.vals.reference, "pout_1")
})

test("disbursePayout skips beneficiary creation when ids are cached", async () => {
  created = []
  currentFake = adminFake(({ table, op }: ResolveCtx): any => {
    if (table === "payout_requests" && op === "select")
      return { data: { id: "p1", user_id: "u1", amount_paise: 50000, status: "requested", payout_method_id: "pm1" } }
    if (table === "payout_methods" && op === "select")
      return { data: { id: "pm1", method_type: "vpa", vpa: "a@b", pan: "enc:v1:x", razorpayx_contact_id: "cont_1", razorpayx_fund_account_id: "fa_1" } }
    return { data: null, error: null }
  })
  await adm.disbursePayout({ data: { id: "p1" } })
  assert.equal(created.includes("contact"), false, "no contact re-created")
  assert.equal(created.includes("fund"), false, "no fund_account re-created")
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test --experimental-test-module-mocks tests/unit/disburse-payout.test.ts`
Expected: FAIL — `disbursePayout` is not exported.

- [ ] **Step 3: Refactor settle + add disburse**

First extract the paid/failed bodies from `settlePayout` into module-level exported helpers that take the service-role client, so `settlePayout`, `disbursePayout`, and the webhook share them. `settlePayout` keeps its signature and calls the helpers (behaviour-preserving).

```ts
// Gated processing/requested -> paid. Records TDS + emails net. Idempotent:
// only an open row transitions, so a webhook retry or manual double-settle is a
// no-op. `reference` is the RazorpayX payout id (or manual UTR).
export async function markPayoutPaid(
  svc: Awaited<ReturnType<typeof createServiceRoleClient>>,
  id: string,
  reference: string,
  processedBy?: string | null
) {
  const { data: row } = await svc
    .from("payout_requests")
    .update({
      status: "paid", reference: reference.trim(),
      processed_by: processedBy ?? null, processed_at: new Date().toISOString(),
    })
    .eq("id", id)
    .in("status", ["requested", "processing"])
    .select("user_id, amount_paise")
    .maybeSingle()
  if (!row) return { settled: false }
  const gross = row.amount_paise ?? 0
  const tds = tdsOnPayoutPaise(gross)
  const netToCreator = gross - tds
  if (tds > 0) {
    const { error: tdsErr } = await svc.from("tds_withholdings").insert({
      user_id: row.user_id, payout_id: id, gross_paise: gross,
      tds_paise: tds, net_paise: netToCreator, quarter: indianFyQuarter(new Date()),
    })
    if (tdsErr && tdsErr.code !== "23505")
      console.error("[server] TDS record failed:", tdsErr)
  }
  // ... existing creator paid-email block, moved here verbatim ...
  return { settled: true }
}

// Gated processing/requested -> failed. Reserve returns via balance math.
export async function markPayoutFailed(
  svc: Awaited<ReturnType<typeof createServiceRoleClient>>,
  id: string,
  reason: string | null,
  processedBy?: string | null
) {
  const { data: row } = await svc
    .from("payout_requests")
    .update({
      status: "failed", failure_reason: reason?.trim() || null,
      processed_by: processedBy ?? null, processed_at: new Date().toISOString(),
    })
    .eq("id", id)
    .in("status", ["requested", "processing"])
    .select("user_id, amount_paise")
    .maybeSingle()
  if (!row) return { settled: false }
  // ... existing creator failed-email block, moved here verbatim ...
  return { settled: true }
}
```

Rewrite `settlePayout`'s body (after validation) to call `markPayoutPaid`/`markPayoutFailed` with `userId` as `processedBy`, preserving the "A payment reference is required" guard and the "not found or already settled" error when `settled` is false.

Then add `disbursePayout`:

```ts
import { decryptSecret } from "@/lib/crypto"
import {
  razorpayxConfigured, createContact, createFundAccount, createPayout, payoutModeFor,
} from "@/lib/razorpayx/client"

export async function disbursePayout(args: { data: { id: string } }) {
  const { supabaseAdmin } = await requireAdmin()
  if (!razorpayxConfigured())
    return { success: false, error: "RazorpayX is not configured. Settle this payout manually." }

  const { data: req } = await supabaseAdmin
    .from("payout_requests")
    .select("id, user_id, amount_paise, status, payout_method_id")
    .eq("id", args.data.id)
    .maybeSingle()
  if (!req || req.status !== "requested")
    return { success: false, error: "Payout is not awaiting disbursement." }
  if (!req.payout_method_id)
    return { success: false, error: "This payout has no structured method; settle it manually." }

  const { data: m } = await supabaseAdmin
    .from("payout_methods")
    .select("id, method_type, account_name, account_number, ifsc, vpa, pan, razorpayx_contact_id, razorpayx_fund_account_id")
    .eq("id", req.payout_method_id)
    .maybeSingle()
  if (!m) return { success: false, error: "Payout method not found." }

  try {
    let contactId = m.razorpayx_contact_id
    let fundAccountId = m.razorpayx_fund_account_id
    if (!contactId) {
      const c = await createContact({ name: m.account_name || "Creator", referenceId: m.id })
      contactId = c.id
      await supabaseAdmin.from("payout_methods").update({ razorpayx_contact_id: contactId }).eq("id", m.id)
    }
    if (!fundAccountId) {
      const fa = await createFundAccount({
        contactId: contactId!, methodType: m.method_type,
        bank: m.method_type === "bank_account"
          ? { name: m.account_name!, ifsc: m.ifsc!, accountNumber: decryptSecret(m.account_number!) }
          : undefined,
        vpa: m.method_type === "vpa" ? m.vpa! : undefined,
      })
      fundAccountId = fa.id
      await supabaseAdmin.from("payout_methods").update({ razorpayx_fund_account_id: fundAccountId }).eq("id", m.id)
    }
    const pout = await createPayout({
      fundAccountId: fundAccountId!, amountPaise: req.amount_paise ?? 0,
      idempotencyKey: req.id, mode: payoutModeFor(m.method_type), referenceId: req.id,
    })
    const { data: upd } = await supabaseAdmin
      .from("payout_requests")
      .update({ status: "processing", reference: pout.id, processed_by: null, processed_at: new Date().toISOString() })
      .eq("id", req.id)
      .in("status", ["requested"])
      .select("id")
      .maybeSingle()
    if (!upd) return { success: false, error: "Payout already being processed." }
    return { success: true }
  } catch (e) {
    // Row stays 'requested', reserve still held; admin retries or settles manually.
    console.error("[server] disbursePayout:", e)
    return { success: false, error: (e as Error).message }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx --test --experimental-test-module-mocks tests/unit/disburse-payout.test.ts`
Expected: PASS (3/3).

- [ ] **Step 5: Full suite (settle behaviour preserved) + commit**

Run: `pnpm test:unit`
Expected: PASS (all, including existing `admin-payouts.test.ts`).

```bash
git add actions/admin/payouts.ts tests/unit/disburse-payout.test.ts
git commit -m "feat(payouts): disbursePayout via RazorpayX; shared settle helpers"
```

---

### Task 7: RazorpayX payout webhook

**Files:**
- Create: `app/api/webhooks/razorpayx/route.ts`
- Test: `tests/unit/razorpayx-webhook.test.ts`

**Interfaces:**
- Consumes: `verifyRazorpaySignature` (`lib/razorpay/verify`); `markPayoutPaid`/`markPayoutFailed` (Task 6); `createServiceRoleClient`; `alertOps`.
- Produces: `POST` route handler mapping `payout.processed`/`payout.failed`/`payout.reversed` to settle helpers by `reference`.

- [ ] **Step 0: Read the Next.js route-handler guide**

Read the route-handler / webhook guidance in `node_modules/next/dist/docs/` before writing the handler (per AGENTS.md). Mirror the existing `app/api/webhooks/razorpay/route.ts` signature exactly.

- [ ] **Step 1: Write the failing test**

Factor the handler so the signature-verified dispatch is a pure `handleRazorpayxEvent(svc, event, entity)` that the test drives directly (the existing webhook test convention), plus the thin `POST` wrapper.

```ts
import { test, before, mock } from "node:test"
import assert from "node:assert/strict"
import { makeFakeClient, ResolveCtx } from "./fake-supabase"

const paid: string[] = []
const failed: string[] = []
mock.module("@/actions/admin/payouts", {
  namedExports: {
    markPayoutPaid: async (_s: any, id: string) => { paid.push(id); return { settled: true } },
    markPayoutFailed: async (_s: any, id: string) => { failed.push(id); return { settled: true } },
  },
})
const alerts: string[] = []
mock.module("@/lib/alerts", { namedExports: { alertOps: async (m: string) => { alerts.push(m) } } })

let wh: typeof import("@/app/api/webhooks/razorpayx/route")
before(async () => { wh = await import("@/app/api/webhooks/razorpayx/route") })

function fakeFindingRow(status: string) {
  return makeFakeClient(({ table, op }: ResolveCtx): any => {
    if (table === "payout_requests" && op === "select") return { data: { id: "p1", status } }
    return { data: null }
  })
}

test("payout.processed settles paid", async () => {
  paid.length = 0
  await wh.handleRazorpayxEvent(fakeFindingRow("processing") as any, "payout.processed", { id: "pout_1", reference_id: "p1", status: "processed" })
  assert.deepEqual(paid, ["p1"])
})
test("payout.failed settles failed", async () => {
  failed.length = 0
  await wh.handleRazorpayxEvent(fakeFindingRow("processing") as any, "payout.failed", { id: "pout_1", reference_id: "p1", status: "failed" })
  assert.deepEqual(failed, ["p1"])
})
test("payout.reversed after paid alerts, does not re-settle", async () => {
  failed.length = 0; alerts.length = 0
  // helper reports settled:false because the row is already 'paid' (gated transition no-op)
  mock.module("@/actions/admin/payouts", {
    namedExports: {
      markPayoutPaid: async () => ({ settled: false }),
      markPayoutFailed: async () => ({ settled: false }),
    },
  })
  const wh2 = await import("@/app/api/webhooks/razorpayx/route")
  await wh2.handleRazorpayxEvent(fakeFindingRow("paid") as any, "payout.reversed", { id: "pout_1", reference_id: "p1", status: "reversed" })
  assert.ok(alerts.length >= 1, "ops alerted for manual clawback")
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test --experimental-test-module-mocks tests/unit/razorpayx-webhook.test.ts`
Expected: FAIL — module/route not found.

- [ ] **Step 3: Write the route**

```ts
import { NextRequest } from "next/server"
import { createServiceRoleClient } from "@/lib/supabase/server"
import { verifyRazorpaySignature } from "@/lib/razorpay/verify"
import { markPayoutPaid, markPayoutFailed } from "@/actions/admin/payouts"
import { alertOps } from "@/lib/alerts"

type PayoutEntity = { id: string; reference_id?: string; status: string; failure_reason?: string }

export async function handleRazorpayxEvent(
  svc: Awaited<ReturnType<typeof createServiceRoleClient>>,
  event: string,
  entity: PayoutEntity
) {
  // reference_id is the payout_requests.id we set on disburse.
  const id = entity.reference_id
  if (!id) {
    await alertOps(`razorpayx ${event} without reference_id`, { event })
    return
  }
  if (event === "payout.processed") {
    await markPayoutPaid(svc, id, entity.id)
  } else if (event === "payout.failed" || event === "payout.reversed") {
    const res = await markPayoutFailed(svc, id, entity.failure_reason ?? event)
    // A reversal arriving after the row is already 'paid' can't transition
    // (gated), so settled:false on a reversal means money left and came back —
    // needs a manual clawback.
    if (!res.settled && event === "payout.reversed")
      await alertOps(`razorpayx payout.reversed on already-settled payout ${id} — manual clawback`, { id })
  }
  // other events ignored
}

export async function POST(request: NextRequest) {
  const signature = request.headers.get("x-razorpay-signature")
  const body = await request.text()
  const secret = process.env.RAZORPAYX_WEBHOOK_SECRET
  if (!secret) return new Response("Webhook not configured", { status: 500 })
  if (!signature) return new Response("Missing signature", { status: 401 })
  if (!verifyRazorpaySignature(body, signature, secret))
    return new Response("Invalid signature", { status: 401 })

  let payload: { event: string; payload: { payout?: { entity: PayoutEntity } } }
  try { payload = JSON.parse(body) } catch { return new Response("Bad JSON", { status: 400 }) }

  const entity = payload.payload?.payout?.entity
  if (!entity) return new Response("ok", { status: 200 })
  try {
    const svc = await createServiceRoleClient()
    await handleRazorpayxEvent(svc, payload.event, entity)
  } catch (e) {
    console.error("razorpayx webhook handler error", e)
    await alertOps(`razorpayx webhook handler error for ${payload.event}`, { error: String(e) })
    return new Response("Handler error", { status: 500 })
  }
  return new Response("ok", { status: 200 })
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx --test --experimental-test-module-mocks tests/unit/razorpayx-webhook.test.ts`
Expected: PASS (3/3).

- [ ] **Step 5: typecheck + full suite + commit**

Run: `pnpm typecheck && pnpm test:unit`
Expected: PASS.

```bash
git add app/api/webhooks/razorpayx/route.ts tests/unit/razorpayx-webhook.test.ts
git commit -m "feat(payouts): RazorpayX payout webhook reconciles paid/failed"
```

---

### Task 8: Creator payout-methods UI

**Files:**
- Modify: the creator earnings/withdraw surface (locate via `requestPayout` / `getMyEarnings` usage; likely `app/(main)/studio` or a dashboard earnings page). Add a payout-methods section component, e.g. `app/.../payout-methods.tsx`.

**Interfaces:**
- Consumes: `addPayoutMethod`, `listMyPayoutMethods`, `deletePayoutMethod`, `setDefaultPayoutMethod` (Task 4); `requestPayout` with `payout_method_id` (Task 5); validators for client-side hints (Task 2).

No component unit-test harness exists in this repo (DMCA UI tasks verified via typecheck+lint+browser); follow that convention.

- [ ] **Step 1: Build the section**

shadcn `Card`/`Input`/`Label`/`Select`/`Button`, controlled state (match the DMCA forms). Method-type select (Bank / UPI); conditional fields; PAN field (always); client-side validation via `validatePayoutMethod` before submit; list existing methods by `label` + `status` badge with Set-default / Delete. On the withdraw form, when methods exist, render a Select of saved methods and pass `payout_method_id` to `requestPayout`; otherwise keep the free-text destination field.

- [ ] **Step 2: typecheck + lint**

Run: `pnpm typecheck && pnpm lint`
Expected: 0 errors (no unused bindings).

- [ ] **Step 3: Browser verify**

Preview (`mycelium-dev`), sign in as a creator, add a UPI method, confirm it lists masked, set default, confirm the withdraw form offers it. Confirm no raw PII in the rendered HTML / network response (`read_network_requests`).

- [ ] **Step 4: Commit**

```bash
git add app/
git commit -m "feat(payouts): creator payout-methods UI + method-aware withdraw"
```

---

### Task 9: Admin approve-and-disburse

**Files:**
- Modify: `app/admin/moderation/page.tsx` (pass a `razorpayxConfigured()` prop), the payout admin surface / queue component that renders `listPendingPayouts()` with settle controls.

**Interfaces:**
- Consumes: `disbursePayout` (Task 6); `razorpayxConfigured` (Task 3); existing `settlePayout`/`listPendingPayouts`.

- [ ] **Step 1: Wire the gate + button**

Read `razorpayxConfigured()` server-side, pass as prop. When true: each `requested` payout shows an **Approve & disburse** button (calls `disbursePayout`), `processing` rows show a "disbursing" badge; keep manual settle controls available as fallback. When false: manual settle controls only (unchanged).

- [ ] **Step 2: typecheck + lint**

Run: `pnpm typecheck && pnpm lint`
Expected: 0 errors.

- [ ] **Step 3: Browser verify (gate only — no live keys)**

With `RAZORPAYX_*` unset locally, confirm the admin payout surface shows manual settle only and no disburse button (the gate). Live disbursement is not testable here; covered by the go-live checklist.

- [ ] **Step 4: Commit**

```bash
git add app/
git commit -m "feat(payouts): admin approve-and-disburse, gated on RazorpayX config"
```

---

### Task 10: Env + go-live checklist

**Files:**
- Modify: `.env.example`
- Create: `docs/payouts-go-live.md`

- [ ] **Step 1: Add env vars**

Append to `.env.example`:

```
# RazorpayX payout automation (leave unset to keep payouts manual)
RAZORPAYX_KEY_ID=
RAZORPAYX_KEY_SECRET=
RAZORPAYX_ACCOUNT_NUMBER=
RAZORPAYX_WEBHOOK_SECRET=
```

- [ ] **Step 2: Write the checklist**

`docs/payouts-go-live.md`: provision RazorpayX account + KYC; set the four `RAZORPAYX_*` vars in prod + confirm `BYOK_ENCRYPTION_KEY` is set (PII encryption); register the payout webhook URL (`/api/webhooks/razorpayx`) with events `payout.processed`, `payout.failed`, `payout.reversed` and the webhook secret; run one low-value end-to-end payout to a test beneficiary; confirm `paid` + TDS row + creator email; document the manual-settle fallback for failures.

- [ ] **Step 3: Commit**

```bash
git add .env.example docs/payouts-go-live.md
git commit -m "docs(payouts): env vars + RazorpayX go-live checklist"
```

---

## Notes for the executor

- `requestPayout` currently signals errors by `throw`; keep that contract for the legacy path and match it for the new method-validation errors (tests use `assert.rejects` where appropriate).
- When moving the email blocks into `markPayoutPaid`/`markPayoutFailed`, move them verbatim — the only change is the client source (passed-in `svc`) and that `processedBy` may be null (webhook path).
- `fake-supabase.ts` does not enforce CHECK constraints or RLS; after the unit suite is green, the gate-only browser checks in Tasks 8-9 are the E2E layer. Live RazorpayX paths are proven only by the go-live checklist, not from this environment.
