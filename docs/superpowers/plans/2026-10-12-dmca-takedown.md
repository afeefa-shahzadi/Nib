# DMCA / Copyright-Grievance Takedown Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let rightsholders file a structured copyright notice; let an admin one-click disable the piece; let the author file a counter-notice that an admin can manually restore after a clock — all reusing the existing moderation backbone with zero new runtime dependencies.

**Architecture:** Two new evidence tables (`dmca_notices`, `dmca_counter_notices`). A piece is "disabled" by flipping `content_objects.status` to `archived` (the existing read-path RLS hides it) and "restored" to `published` — no new content state. Pure validation + business-day math live in `lib/dmca/`. Public/admin/author server actions live in `actions/dmca.ts` and reuse `requireAdmin`, `applyStrike`, `moderation_actions`, `checkRateLimit`, and `sendEmail`. Public pages and an admin-queue section are thin UI over those actions.

**Tech Stack:** Next.js 16.2.6 (App Router, React 19, async params), TypeScript, Supabase (`@supabase/ssr` + `supabase-js`, service-role client for admin writes), `node:test` + `tsx` for unit tests, existing `nodemailer` SMTP via `lib/email.ts`.

**Spec:** `docs/superpowers/specs/2026-10-12-dmca-design.md` — read it alongside this plan.

## Global Constraints

- **Next.js is modified** — AGENTS.md: "This is NOT the Next.js you know." Read the relevant guide in `node_modules/next/dist/docs/` before writing any page/route/server-action code. Follow existing repo patterns over training-data habits.
- **Zero new runtime dependencies.** Reuse only what is already installed. No paid services, no CAPTCHA.
- **Admin-gated disable.** A filed notice NEVER auto-removes content. Removal is an explicit admin action.
- **No cron / no scheduler.** The restore clock is surfaced in the admin queue; a human clicks Restore on/after the eligible date.
- **Admin DB access = `createServiceRoleClient()` (RLS-bypassing), authz enforced in code via `requireAdmin()`.** Identity comes from `createAdminClient().auth.getUser()`. This matches `actions/moderation.ts`.
- **New tables are service-role-only** (RLS enabled, no policies) — same convention as `rate_limits`. All reads/writes go through server actions.
- **Evidence retention:** notices/counter-notices are never hard-deleted.
- **Scope v1:** pieces + their embedded images only. Comments/profiles/collections deferred.
- **Legal copy is placeholder.** Every legally-worded string and the agent/officer contacts carry a `[human-legal-verify]` marker; counsel confirms before launch.
- **Tests:** `node:test` style with `tests/unit/fake-supabase.ts`. Run a single file with:
  `npx tsx --test --experimental-test-module-mocks tests/unit/<file>.test.ts`
- **Typecheck:** `pnpm typecheck` (`tsc --noEmit`). **Lint:** `pnpm lint`.
- **Commit attribution:** every commit message ends with
  `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`

## Review Focus

Inputs/failure modes the spec implies that are most likely to bite; each gets a test in the owning task.

1. **Counter-notice against a notice that was never actioned (piece not disabled)** must be rejected — otherwise a restore clock starts on live content. → Task 6.
2. **Restore invoked before `restore_eligible_at`** must be rejected — premature restore breaks the §512(g) window. → Task 5.
3. **Actioning the same notice twice** (double-click, re-open) must not double-archive or double-strike. → Task 5 (status guard).
4. **Missing or `false` sworn-statement booleans** on a notice/counter-notice must reject — a notice without the perjury/good-faith attestations is legally invalid. → Task 2 + Task 4.
5. **Duplicate counter-notice for one notice** must be idempotent (one row, no second complainant email). → Task 6.

---

## Task 1: Migration + regenerated types

**Files:**
- Create: `supabase/migrations/20261017000000_dmca.sql`
- Modify: `lib/database.types.ts` (regenerated)

**Interfaces:**
- Produces: tables `dmca_notices`, `dmca_counter_notices` (columns per spec §3); `content_objects` unchanged.

- [ ] **Step 1: Write the migration**

Create `supabase/migrations/20261017000000_dmca.sql`:

```sql
-- DMCA / copyright-grievance takedown. Two evidence tables; rows are never
-- hard-deleted. The actual disable/restore reuses content_objects
-- (archived <-> published) via actions/moderation.ts — no new content state.
--
-- Service-role only (RLS enabled, no policies), same convention as rate_limits:
-- every read/write goes through a server action on the service-role client,
-- which bypasses RLS; authz is enforced in code (requireAdmin / ownership).
CREATE TABLE IF NOT EXISTS public.dmca_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  notice_type text NOT NULL CHECK (notice_type IN ('dmca','grievance')),
  target_content_object_id uuid NOT NULL REFERENCES public.content_objects(id) ON DELETE CASCADE,
  complainant_name text NOT NULL,
  complainant_email text NOT NULL,
  complainant_address text NOT NULL,
  complainant_role text NOT NULL CHECK (complainant_role IN ('owner','agent')),
  work_identification text NOT NULL,
  infringing_urls text[] NOT NULL,
  good_faith_statement boolean NOT NULL,
  accuracy_statement boolean NOT NULL,
  signature text NOT NULL,
  status text NOT NULL DEFAULT 'received'
    CHECK (status IN ('received','actioned','rejected','withdrawn')),
  admin_note text,
  actioned_by uuid REFERENCES auth.users(id),
  actioned_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.dmca_counter_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  notice_id uuid NOT NULL REFERENCES public.dmca_notices(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  statement text NOT NULL,
  consent_jurisdiction boolean NOT NULL,
  good_faith boolean NOT NULL,
  signature text NOT NULL,
  contact text NOT NULL,
  restore_eligible_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'received'
    CHECK (status IN ('received','forwarded','restored','rejected')),
  restored_at timestamptz
);

CREATE INDEX IF NOT EXISTS dmca_notices_status_idx
  ON public.dmca_notices(status, created_at DESC);
CREATE INDEX IF NOT EXISTS dmca_counter_notices_notice_idx
  ON public.dmca_counter_notices(notice_id);

ALTER TABLE public.dmca_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dmca_counter_notices ENABLE ROW LEVEL SECURITY;
```

- [ ] **Step 2: Apply the migration locally**

Run:
```bash
cat supabase/migrations/20261017000000_dmca.sql | docker exec -i supabase_db_mycelium-next psql -U postgres -d postgres
```
Expected: `CREATE TABLE` / `CREATE INDEX` / `ALTER TABLE` with no error.

- [ ] **Step 3: Verify tables + RLS exist**

Run:
```bash
docker exec -i supabase_db_mycelium-next psql -U postgres -d postgres -c "SELECT relname, relrowsecurity FROM pg_class WHERE relname IN ('dmca_notices','dmca_counter_notices');"
```
Expected: two rows, both `relrowsecurity = t`.

- [ ] **Step 4: Regenerate types**

Run:
```bash
npx supabase gen types typescript --local > lib/database.types.ts
```
Then confirm the tables are present:
```bash
grep -c "dmca_notices\|dmca_counter_notices" lib/database.types.ts
```
Expected: a non-zero count (both table names appear).

- [ ] **Step 5: Typecheck**

Run: `pnpm typecheck`
Expected: PASS (regenerated types are consistent).

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20261017000000_dmca.sql lib/database.types.ts
git commit -m "feat(dmca): notices + counter-notices tables

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 2: Validation + business-day helper (pure)

**Files:**
- Create: `lib/dmca/validate.ts`
- Test: `tests/unit/dmca-validate.test.ts`

**Interfaces:**
- Produces:
  - `type NoticeInput` — `{ notice_type: "dmca"|"grievance"; target_content_object_id: string; complainant_name: string; complainant_email: string; complainant_address: string; complainant_role: "owner"|"agent"; work_identification: string; infringing_urls: string[]; good_faith_statement: boolean; accuracy_statement: boolean; signature: string }`
  - `type CounterNoticeInput` — `{ notice_id: string; statement: string; consent_jurisdiction: boolean; good_faith: boolean; signature: string; contact: string }`
  - `type ValidationResult` — `{ ok: true } | { ok: false; errors: Record<string,string> }`
  - `function validateNotice(input: Partial<NoticeInput>): ValidationResult`
  - `function validateCounterNotice(input: Partial<CounterNoticeInput>): ValidationResult`
  - `function addBusinessDays(from: Date, days: number): Date`
  - `function restoreEligibleAt(from: Date, businessDays?: number): string`

- [ ] **Step 1: Write the failing test**

Create `tests/unit/dmca-validate.test.ts`:

```ts
import { test } from "node:test"
import assert from "node:assert/strict"
import {
  validateNotice,
  validateCounterNotice,
  addBusinessDays,
  restoreEligibleAt,
  type NoticeInput,
  type CounterNoticeInput,
} from "@/lib/dmca/validate"

const goodNotice: NoticeInput = {
  notice_type: "dmca",
  target_content_object_id: "11111111-1111-1111-1111-111111111111",
  complainant_name: "Jane Rights",
  complainant_email: "jane@example.com",
  complainant_address: "1 Main St, City",
  complainant_role: "owner",
  work_identification: "My novel, 2024",
  infringing_urls: ["https://mycelium.test/u/bob/stolen"],
  good_faith_statement: true,
  accuracy_statement: true,
  signature: "Jane Rights",
}

test("validateNotice: a complete notice passes", () => {
  assert.deepEqual(validateNotice(goodNotice), { ok: true })
})

test("validateNotice: a false sworn statement is rejected", () => {
  const r = validateNotice({ ...goodNotice, accuracy_statement: false })
  assert.equal(r.ok, false)
  if (!r.ok) assert.ok(r.errors.accuracy_statement)
})

test("validateNotice: missing name/address/work/signature rejected", () => {
  const r = validateNotice({ ...goodNotice, complainant_name: "  ", complainant_address: "", work_identification: "", signature: "" })
  assert.equal(r.ok, false)
  if (!r.ok) {
    assert.ok(r.errors.complainant_name)
    assert.ok(r.errors.complainant_address)
    assert.ok(r.errors.work_identification)
    assert.ok(r.errors.signature)
  }
})

test("validateNotice: empty infringing_urls rejected", () => {
  const r = validateNotice({ ...goodNotice, infringing_urls: ["  "] })
  assert.equal(r.ok, false)
  if (!r.ok) assert.ok(r.errors.infringing_urls)
})

test("validateNotice: bad enum values rejected", () => {
  const r = validateNotice({ ...goodNotice, notice_type: "x" as any, complainant_role: "y" as any })
  assert.equal(r.ok, false)
})

const goodCounter: CounterNoticeInput = {
  notice_id: "22222222-2222-2222-2222-222222222222",
  statement: "I own this work.",
  consent_jurisdiction: true,
  good_faith: true,
  signature: "Bob Author",
  contact: "Bob, 2 Side St, phone 555",
}

test("validateCounterNotice: complete passes; false booleans rejected", () => {
  assert.deepEqual(validateCounterNotice(goodCounter), { ok: true })
  const r = validateCounterNotice({ ...goodCounter, consent_jurisdiction: false })
  assert.equal(r.ok, false)
})

test("addBusinessDays: skips weekends", () => {
  // 2026-01-01 is a Thursday; +10 business days = Thursday 2026-01-15.
  const from = new Date("2026-01-01T00:00:00.000Z")
  assert.equal(addBusinessDays(from, 10).toISOString().slice(0, 10), "2026-01-15")
})

test("restoreEligibleAt: default 10 business days, ISO string", () => {
  const iso = restoreEligibleAt(new Date("2026-01-01T00:00:00.000Z"))
  assert.equal(iso.slice(0, 10), "2026-01-15")
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx tsx --test --experimental-test-module-mocks tests/unit/dmca-validate.test.ts`
Expected: FAIL (module `@/lib/dmca/validate` not found).

- [ ] **Step 3: Write the implementation**

Create `lib/dmca/validate.ts`:

```ts
export type NoticeInput = {
  notice_type: "dmca" | "grievance"
  target_content_object_id: string
  complainant_name: string
  complainant_email: string
  complainant_address: string
  complainant_role: "owner" | "agent"
  work_identification: string
  infringing_urls: string[]
  good_faith_statement: boolean
  accuracy_statement: boolean
  signature: string
}

export type CounterNoticeInput = {
  notice_id: string
  statement: string
  consent_jurisdiction: boolean
  good_faith: boolean
  signature: string
  contact: string
}

export type ValidationResult = { ok: true } | { ok: false; errors: Record<string, string> }

const nonEmpty = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0

export function validateNotice(input: Partial<NoticeInput>): ValidationResult {
  const errors: Record<string, string> = {}
  if (input.notice_type !== "dmca" && input.notice_type !== "grievance")
    errors.notice_type = "Choose a notice type."
  if (!nonEmpty(input.target_content_object_id))
    errors.target_content_object_id = "Identify the content."
  if (!nonEmpty(input.complainant_name)) errors.complainant_name = "Your name is required."
  if (!nonEmpty(input.complainant_email)) errors.complainant_email = "A contact email is required."
  if (!nonEmpty(input.complainant_address)) errors.complainant_address = "A contact address is required."
  if (input.complainant_role !== "owner" && input.complainant_role !== "agent")
    errors.complainant_role = "State your relationship to the work."
  if (!nonEmpty(input.work_identification)) errors.work_identification = "Identify the copyrighted work."
  if (!Array.isArray(input.infringing_urls) || input.infringing_urls.filter(nonEmpty).length === 0)
    errors.infringing_urls = "Provide at least one infringing URL."
  if (input.good_faith_statement !== true) errors.good_faith_statement = "This statement is required."
  if (input.accuracy_statement !== true) errors.accuracy_statement = "This statement is required."
  if (!nonEmpty(input.signature)) errors.signature = "An electronic signature is required."
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true }
}

export function validateCounterNotice(input: Partial<CounterNoticeInput>): ValidationResult {
  const errors: Record<string, string> = {}
  if (!nonEmpty(input.notice_id)) errors.notice_id = "Missing the claim reference."
  if (!nonEmpty(input.statement)) errors.statement = "A statement is required."
  if (input.consent_jurisdiction !== true) errors.consent_jurisdiction = "This consent is required."
  if (input.good_faith !== true) errors.good_faith = "This statement is required."
  if (!nonEmpty(input.signature)) errors.signature = "An electronic signature is required."
  if (!nonEmpty(input.contact)) errors.contact = "Contact details are required."
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true }
}

// Add N business days (skip Sat/Sun) in UTC. ponytail: no holiday calendar —
// §512 counts business days; add a holiday table only if counsel requires it.
export function addBusinessDays(from: Date, days: number): Date {
  const d = new Date(from)
  let added = 0
  while (added < days) {
    d.setUTCDate(d.getUTCDate() + 1)
    const dow = d.getUTCDay()
    if (dow !== 0 && dow !== 6) added++
  }
  return d
}

export function restoreEligibleAt(from: Date, businessDays = 10): string {
  return addBusinessDays(from, businessDays).toISOString()
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx tsx --test --experimental-test-module-mocks tests/unit/dmca-validate.test.ts`
Expected: PASS (all tests).

- [ ] **Step 5: Commit**

```bash
git add lib/dmca/validate.ts tests/unit/dmca-validate.test.ts
git commit -m "feat(dmca): notice validation + business-day restore clock

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 3: Email body builders (pure)

**Files:**
- Create: `lib/dmca/emails.ts`

**Interfaces:**
- Consumes: `NoticeInput`, `CounterNoticeInput` shapes from Task 2 (only field reads).
- Produces:
  - `function authorDisabledEmail(opts: { pieceTitle: string; counterUrl: string }): { subject: string; html: string }`
  - `function complainantCounterEmail(opts: { pieceTitle: string; statement: string; contact: string }): { subject: string; html: string }`

- [ ] **Step 1: Write the implementation**

Create `lib/dmca/emails.ts`:

```ts
// Plain transactional HTML for the two DMCA notifications. [human-legal-verify]
// the wording before launch. Kept as pure builders so the actions stay testable.
const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

export function authorDisabledEmail(opts: { pieceTitle: string; counterUrl: string }) {
  return {
    subject: "Your piece was disabled following a copyright claim",
    html: `<p>We received a copyright notice concerning your piece
<strong>${esc(opts.pieceTitle)}</strong>, which we have disabled while we review it.</p>
<p>If you believe this was a mistake or misidentification, you may file a
counter-notice here:</p>
<p><a href="${esc(opts.counterUrl)}">${esc(opts.counterUrl)}</a></p>
<p>This is not legal advice. [human-legal-verify]</p>`,
  }
}

export function complainantCounterEmail(opts: { pieceTitle: string; statement: string; contact: string }) {
  return {
    subject: "A counter-notice was filed for your copyright claim",
    html: `<p>The author of <strong>${esc(opts.pieceTitle)}</strong> has filed a
counter-notice in response to your claim.</p>
<p><strong>Their statement:</strong><br>${esc(opts.statement)}</p>
<p><strong>Their contact details:</strong><br>${esc(opts.contact)}</p>
<p>Unless we receive notice that you have filed an action seeking a court order,
the content may be restored after the statutory period. [human-legal-verify]</p>`,
  }
}
```

- [ ] **Step 2: Typecheck**

Run: `pnpm typecheck`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add lib/dmca/emails.ts
git commit -m "feat(dmca): transactional email body builders

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 4: Public `fileDmcaNotice` action

**Files:**
- Create: `actions/dmca.ts`
- Test: `tests/unit/dmca-actions.test.ts`

**Interfaces:**
- Consumes: `validateNotice`, `NoticeInput` (Task 2); `checkRateLimit` (`lib/rate-limit.server.ts`); `createServiceRoleClient` (`lib/supabase/server.ts`).
- Produces: `function fileDmcaNotice(input: NoticeInput & { website?: string }): Promise<{ success: boolean; reference?: string | null; error?: string; errors?: Record<string,string> }>`

- [ ] **Step 1: Write the failing test**

Create `tests/unit/dmca-actions.test.ts`:

```ts
/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, before, mock } from "node:test"
import assert from "node:assert/strict"
import { makeFakeClient, ResolveCtx } from "./fake-supabase"

// Actions build clients via the supabase factories; intercept them. Also stub
// email + rate-limit so no network/SMTP is touched.
let currentFake: ReturnType<typeof makeFakeClient>
mock.module("@/lib/supabase/server", {
  namedExports: {
    createAdminClient: async () => currentFake,
    createClient: async () => currentFake,
    createServiceRoleClient: async () => currentFake,
  },
})
let rlOk = true
mock.module("@/lib/rate-limit.server", {
  namedExports: {
    checkRateLimit: async () => ({ ok: rlOk, remaining: 0, resetAt: new Date() }),
  },
})
const sent: { to: string; subject: string }[] = []
mock.module("@/lib/email", {
  namedExports: {
    sendEmail: async (to: string, subject: string) => {
      sent.push({ to, subject })
      return { ok: true }
    },
  },
})

let dmca: typeof import("@/actions/dmca")
before(async () => {
  dmca = await import("@/actions/dmca")
})

const goodNotice = {
  notice_type: "dmca" as const,
  target_content_object_id: "11111111-1111-1111-1111-111111111111",
  complainant_name: "Jane",
  complainant_email: "JANE@example.com",
  complainant_address: "1 Main St",
  complainant_role: "owner" as const,
  work_identification: "My work",
  infringing_urls: ["https://mycelium.test/x"],
  good_faith_statement: true,
  accuracy_statement: true,
  signature: "Jane",
}

test("fileDmcaNotice: inserts a received notice and returns a reference", async () => {
  rlOk = true
  currentFake = makeFakeClient(({ table, op }: ResolveCtx): any => {
    if (table === "dmca_notices" && op === "insert") return { data: { id: "n1" } }
    return { data: null, error: null }
  })
  const r = await dmca.fileDmcaNotice(goodNotice)
  assert.equal(r.success, true)
  assert.equal(r.reference, "n1")
  const ins = currentFake.calls.find((c) => c.table === "dmca_notices" && c.op === "insert") as any
  assert.equal(ins.rows.status, "received")
  assert.equal(ins.rows.complainant_email, "jane@example.com", "email lower-cased")
})

test("fileDmcaNotice: honeypot filled -> no insert, fake success", async () => {
  currentFake = makeFakeClient((): any => ({ data: null }))
  const r = await dmca.fileDmcaNotice({ ...goodNotice, website: "bot" })
  assert.equal(r.success, true)
  assert.equal(currentFake.calls.length, 0, "no DB write on honeypot hit")
})

test("fileDmcaNotice: invalid notice -> errors, no insert", async () => {
  currentFake = makeFakeClient((): any => ({ data: null }))
  const r = await dmca.fileDmcaNotice({ ...goodNotice, accuracy_statement: false })
  assert.equal(r.success, false)
  assert.ok(r.errors?.accuracy_statement)
  assert.equal(currentFake.calls.length, 0)
})

test("fileDmcaNotice: rate-limited -> rejected", async () => {
  rlOk = false
  currentFake = makeFakeClient((): any => ({ data: { id: "n1" } }))
  const r = await dmca.fileDmcaNotice(goodNotice)
  assert.equal(r.success, false)
  assert.match(r.error ?? "", /too many/i)
  rlOk = true
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx tsx --test --experimental-test-module-mocks tests/unit/dmca-actions.test.ts`
Expected: FAIL (`@/actions/dmca` not found).

- [ ] **Step 3: Write the implementation**

Create `actions/dmca.ts` (this task adds only the public action + file header; later tasks append to it):

```ts
"use server"

import { createServiceRoleClient } from "@/lib/supabase/server"
import { checkRateLimit } from "@/lib/rate-limit.server"
import { validateNotice, type NoticeInput } from "@/lib/dmca/validate"

// Public: a rightsholder (usually not a signed-in user) files a copyright notice
// or an India grievance. This NEVER disables content — it queues for an admin.
// ponytail: rate-limited by complainant email only (no request IP in a server
// action); honeypot + admin-gated disable cover the rest. Add IP limiting via a
// route handler only if email-rotation flooding becomes real.
export async function fileDmcaNotice(input: NoticeInput & { website?: string }) {
  // Honeypot: a hidden field real users never fill. Pretend success for bots.
  if (input.website && input.website.trim()) return { success: true, reference: null }

  const v = validateNotice(input)
  if (!v.ok) return { success: false, errors: v.errors }

  const email = input.complainant_email.trim().toLowerCase()
  const rl = await checkRateLimit("dmca_notice", email, 5, 86400)
  if (!rl.ok) return { success: false, error: "Too many notices filed. Please try again later." }

  const svc = await createServiceRoleClient()
  const { data, error } = await svc
    .from("dmca_notices")
    .insert({
      notice_type: input.notice_type,
      target_content_object_id: input.target_content_object_id,
      complainant_name: input.complainant_name.trim(),
      complainant_email: email,
      complainant_address: input.complainant_address.trim(),
      complainant_role: input.complainant_role,
      work_identification: input.work_identification.trim(),
      infringing_urls: input.infringing_urls.map((u) => u.trim()).filter(Boolean),
      good_faith_statement: input.good_faith_statement,
      accuracy_statement: input.accuracy_statement,
      signature: input.signature.trim(),
      status: "received",
    })
    .select("id")
    .single()

  if (error) {
    console.error("[server] fileDmcaNotice failed:", error)
    return { success: false, error: "Could not file your notice. Please try again." }
  }
  return { success: true, reference: data.id as string }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx tsx --test --experimental-test-module-mocks tests/unit/dmca-actions.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add actions/dmca.ts tests/unit/dmca-actions.test.ts
git commit -m "feat(dmca): public notice intake action

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 5: Admin actions — list, action (disable/reject), restore

**Files:**
- Modify: `actions/moderation.ts:11` (export `requireAdmin`)
- Modify: `actions/dmca.ts` (append admin actions)
- Modify: `tests/unit/dmca-actions.test.ts` (append admin tests)

**Interfaces:**
- Consumes: `requireAdmin` (from `actions/moderation.ts`); `applyStrike` (`lib/restrictions.ts`); `authorDisabledEmail` (Task 3); `sendEmail` (`lib/email.ts`).
- Produces:
  - `function listDmcaNotices(status?: string): Promise<Array<{ id: string; notice_type: string; status: string; created_at: string; complainant_name: string; complainant_email: string; work_identification: string; infringing_urls: string[]; target_content_object_id: string; piece: { title: string; slug: string | null; status: string; author_handle: string | null } | null }>>`
  - `function listDmcaCounterNotices(): Promise<Array<{ id: string; notice_id: string; status: string; restore_eligible_at: string; created_at: string; statement: string; piece_title: string | null }>>`
  - `function actionDmcaNotice(args: { id: string; decision: "disable" | "reject"; note?: string }): Promise<{ success: boolean; error?: string }>`
  - `function restoreFromCounterNotice(args: { counterNoticeId: string }): Promise<{ success: boolean; error?: string }>`

- [ ] **Step 1: Export `requireAdmin` from moderation.ts**

Modify `actions/moderation.ts:11` — change the function declaration to export it:

```ts
// Asserts the caller has the 'admin' role. Returns a service-role client + caller id.
export async function requireAdmin() {
```
(only the `async function requireAdmin()` line gains the `export` keyword; body unchanged.)

- [ ] **Step 2: Write the failing admin tests**

Append to `tests/unit/dmca-actions.test.ts`:

```ts
// ---------- admin actions ----------

// user_roles=['admin'] passes requireAdmin; notice/piece/counter rows are the
// resolver's canned reads. getUserById is stubbed on the fake for author email.
function adminFake(opts: {
  roles?: string[]
  notice?: any
  piece?: any
  counter?: any
}) {
  const fake = makeFakeClient(({ table, op }: ResolveCtx): any => {
    if (table === "user_roles") return { data: (opts.roles ?? ["admin"]).map((r) => ({ role: r })) }
    if (table === "dmca_notices" && op === "select") return { data: opts.notice ?? null }
    if (table === "content_objects" && op === "update") return { data: opts.piece ?? null }
    if (table === "content_objects" && op === "select") return { data: opts.piece ?? null }
    if (table === "dmca_counter_notices" && op === "select") return { data: opts.counter ?? null }
    return { data: null, error: null }
  }) as any
  fake.auth.admin = { getUserById: async () => ({ data: { user: { email: "author@x.test" } } }) }
  return fake as ReturnType<typeof makeFakeClient> & { auth: any }
}

test("actionDmcaNotice: non-admin rejected", async () => {
  currentFake = adminFake({ roles: [], notice: { id: "n1", status: "received", target_content_object_id: "c1" } })
  await assert.rejects(() => dmca.actionDmcaNotice({ id: "n1", decision: "disable" }), /Unauthorized/)
})

test("actionDmcaNotice: disable archives the piece, audits, strikes, emails", async () => {
  sent.length = 0
  currentFake = adminFake({
    notice: { id: "n1", status: "received", target_content_object_id: "c1", complainant_email: "jane@x.test" },
    piece: { author_id: "a1", title: "Stolen", slug: "stolen" },
  })
  const r = await dmca.actionDmcaNotice({ id: "n1", decision: "disable" })
  assert.equal(r.success, true)
  const upd = currentFake.calls.find((c) => c.table === "content_objects" && c.op === "update") as any
  assert.equal(upd.vals.status, "archived")
  const audit = currentFake.calls.find((c) => c.table === "moderation_actions" && c.op === "insert") as any
  assert.equal(audit.rows.action, "dmca_disable")
  assert.equal(sent.length, 1, "author emailed")
})

test("actionDmcaNotice: already-actioned notice is a no-op reject", async () => {
  currentFake = adminFake({ notice: { id: "n1", status: "actioned", target_content_object_id: "c1" } })
  const r = await dmca.actionDmcaNotice({ id: "n1", decision: "disable" })
  assert.equal(r.success, false)
  assert.equal(currentFake.calls.find((c) => c.table === "content_objects" && c.op === "update"), undefined)
})

test("actionDmcaNotice: reject sets status, no content change", async () => {
  currentFake = adminFake({ notice: { id: "n1", status: "received", target_content_object_id: "c1" } })
  const r = await dmca.actionDmcaNotice({ id: "n1", decision: "reject", note: "invalid" })
  assert.equal(r.success, true)
  assert.equal(currentFake.calls.find((c) => c.table === "content_objects" && c.op === "update"), undefined)
  const upd = currentFake.calls.find((c) => c.table === "dmca_notices" && c.op === "update") as any
  assert.equal(upd.vals.status, "rejected")
})

test("restoreFromCounterNotice: before eligible date rejected", async () => {
  const future = new Date(Date.now() + 5 * 86400_000).toISOString()
  currentFake = adminFake({ counter: { id: "cn1", notice_id: "n1", status: "forwarded", restore_eligible_at: future } })
  const r = await dmca.restoreFromCounterNotice({ counterNoticeId: "cn1" })
  assert.equal(r.success, false)
  assert.match(r.error ?? "", /not yet eligible/i)
})

test("restoreFromCounterNotice: eligible -> republishes + audits", async () => {
  const past = new Date(Date.now() - 86400_000).toISOString()
  currentFake = adminFake({
    counter: { id: "cn1", notice_id: "n1", status: "forwarded", restore_eligible_at: past },
    notice: { target_content_object_id: "c1" },
  })
  const r = await dmca.restoreFromCounterNotice({ counterNoticeId: "cn1" })
  assert.equal(r.success, true)
  const upd = currentFake.calls.find((c) => c.table === "content_objects" && c.op === "update") as any
  assert.equal(upd.vals.status, "published")
  const audit = currentFake.calls.find((c) => c.table === "moderation_actions" && c.op === "insert") as any
  assert.equal(audit.rows.action, "dmca_restore")
})
```

Note on the fake: `adminFake` resolves `dmca_notices` selects to the single canned `notice` row for both the notice lookup and (in restore) the linked-notice lookup; keep the canned `notice` shaped to satisfy whichever action is under test.

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx tsx --test --experimental-test-module-mocks tests/unit/dmca-actions.test.ts`
Expected: FAIL (`actionDmcaNotice` / `restoreFromCounterNotice` / `listDmcaNotices` not defined).

- [ ] **Step 4: Write the implementation**

Append to `actions/dmca.ts` (and add imports at top):

```ts
import { requireAdmin } from "@/actions/moderation"
import { applyStrike } from "@/lib/restrictions"
import { sendEmail } from "@/lib/email"
import { authorDisabledEmail } from "@/lib/dmca/emails"

// Base URL for links in emails. NEXT_PUBLIC_SITE_URL is already used elsewhere;
// fall back to the production host.
function siteUrl() {
  return process.env.NEXT_PUBLIC_SITE_URL ?? "https://mycelium.social"
}

export async function listDmcaNotices(status?: string) {
  const { supabaseAdmin } = await requireAdmin()
  const { data: notices, error } = await supabaseAdmin
    .from("dmca_notices")
    .select("id, notice_type, status, created_at, complainant_name, complainant_email, work_identification, infringing_urls, target_content_object_id")
    .eq("status", status ?? "received")
    .order("created_at", { ascending: true })
  if (error) {
    console.error("[server] listDmcaNotices failed:", error)
    throw new Error("Request failed. Please try again.")
  }
  const pieceIds = [...new Set((notices ?? []).map((n: any) => n.target_content_object_id).filter(Boolean))]
  const pieceMap = new Map<string, { title: string; slug: string | null; status: string; author_handle: string | null }>()
  if (pieceIds.length) {
    const { data: pieces } = await supabaseAdmin
      .from("content_objects")
      .select("id, title, slug, status, author_id")
      .in("id", pieceIds)
    const authorIds = [...new Set((pieces ?? []).map((p: any) => p.author_id))]
    const { data: authors } = authorIds.length
      ? await supabaseAdmin.from("profiles").select("id, handle").in("id", authorIds)
      : { data: [] as any[] }
    const handleById = new Map((authors ?? []).map((a: any) => [a.id, a.handle]))
    for (const p of pieces ?? [])
      pieceMap.set(p.id, { title: p.title, slug: p.slug, status: p.status, author_handle: handleById.get(p.author_id) ?? null })
  }
  return (notices ?? []).map((n: any) => ({ ...n, piece: pieceMap.get(n.target_content_object_id) ?? null }))
}

export async function listDmcaCounterNotices() {
  const { supabaseAdmin } = await requireAdmin()
  const { data: counters, error } = await supabaseAdmin
    .from("dmca_counter_notices")
    .select("id, notice_id, status, restore_eligible_at, created_at, statement")
    .in("status", ["received", "forwarded"])
    .order("restore_eligible_at", { ascending: true })
  if (error) {
    console.error("[server] listDmcaCounterNotices failed:", error)
    throw new Error("Request failed. Please try again.")
  }
  const noticeIds = [...new Set((counters ?? []).map((c: any) => c.notice_id))]
  const titleByNotice = new Map<string, string | null>()
  if (noticeIds.length) {
    const { data: notices } = await supabaseAdmin
      .from("dmca_notices")
      .select("id, target_content_object_id")
      .in("id", noticeIds)
    const pieceIds = [...new Set((notices ?? []).map((n: any) => n.target_content_object_id))]
    const { data: pieces } = pieceIds.length
      ? await supabaseAdmin.from("content_objects").select("id, title").in("id", pieceIds)
      : { data: [] as any[] }
    const titleById = new Map((pieces ?? []).map((p: any) => [p.id, p.title]))
    for (const n of notices ?? []) titleByNotice.set(n.id, titleById.get(n.target_content_object_id) ?? null)
  }
  return (counters ?? []).map((c: any) => ({ ...c, piece_title: titleByNotice.get(c.notice_id) ?? null }))
}

// ponytail: not transactional, matching takedownContent. Wrap in an RPC only if
// audit/email atomicity ever matters.
export async function actionDmcaNotice(args: { id: string; decision: "disable" | "reject"; note?: string }) {
  const { supabaseAdmin, userId } = await requireAdmin()
  const { id, decision, note } = args

  const { data: notice } = await supabaseAdmin
    .from("dmca_notices")
    .select("id, status, target_content_object_id, complainant_email")
    .eq("id", id)
    .maybeSingle()
  if (!notice) return { success: false, error: "Notice not found." }
  if ((notice as any).status !== "received") return { success: false, error: "This notice was already actioned." }

  const now = new Date().toISOString()

  if (decision === "reject") {
    await supabaseAdmin.from("dmca_notices")
      .update({ status: "rejected", admin_note: note ?? null, actioned_by: userId, actioned_at: now })
      .eq("id", id)
    return { success: true }
  }

  // disable: archive the piece (reversible), audit, mark actioned, strike, notify.
  const { data: piece } = await supabaseAdmin
    .from("content_objects")
    .update({ status: "archived" })
    .eq("id", (notice as any).target_content_object_id)
    .select("author_id, title, slug")
    .maybeSingle()

  await supabaseAdmin.from("moderation_actions").insert({
    moderator_id: userId,
    content_object_id: (notice as any).target_content_object_id,
    action: "dmca_disable",
  })
  await supabaseAdmin.from("dmca_notices")
    .update({ status: "actioned", admin_note: note ?? null, actioned_by: userId, actioned_at: now })
    .eq("id", id)

  const authorId = (piece as any)?.author_id
  if (authorId) {
    await applyStrike(supabaseAdmin, {
      authorId,
      moderatorId: userId,
      contentObjectId: (notice as any).target_content_object_id,
      reason: "dmca",
    })
    const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(authorId)
    const email = authUser?.user?.email
    if (email) {
      const mail = authorDisabledEmail({
        pieceTitle: (piece as any)?.title ?? "your piece",
        counterUrl: `${siteUrl()}/dmca/counter/${id}`,
      })
      await sendEmail(email, mail.subject, mail.html)
    }
  }
  return { success: true }
}

export async function restoreFromCounterNotice(args: { counterNoticeId: string }) {
  const { supabaseAdmin, userId } = await requireAdmin()
  const { data: cn } = await supabaseAdmin
    .from("dmca_counter_notices")
    .select("id, notice_id, status, restore_eligible_at")
    .eq("id", args.counterNoticeId)
    .maybeSingle()
  if (!cn) return { success: false, error: "Counter-notice not found." }
  if ((cn as any).status === "restored") return { success: true }
  if (new Date() < new Date((cn as any).restore_eligible_at))
    return { success: false, error: "Not yet eligible to restore." }

  const { data: notice } = await supabaseAdmin
    .from("dmca_notices")
    .select("target_content_object_id")
    .eq("id", (cn as any).notice_id)
    .maybeSingle()
  if (!notice) return { success: false, error: "Linked notice is missing." }

  await supabaseAdmin.from("content_objects")
    .update({ status: "published" })
    .eq("id", (notice as any).target_content_object_id)
  await supabaseAdmin.from("moderation_actions").insert({
    moderator_id: userId,
    content_object_id: (notice as any).target_content_object_id,
    action: "dmca_restore",
  })
  await supabaseAdmin.from("dmca_counter_notices")
    .update({ status: "restored", restored_at: new Date().toISOString() })
    .eq("id", args.counterNoticeId)
  return { success: true }
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx tsx --test --experimental-test-module-mocks tests/unit/dmca-actions.test.ts`
Expected: PASS (public + admin tests).

- [ ] **Step 6: Typecheck**

Run: `pnpm typecheck`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add actions/dmca.ts actions/moderation.ts tests/unit/dmca-actions.test.ts
git commit -m "feat(dmca): admin list/disable/reject/restore actions

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 6: Author `fileCounterNotice` action

**Files:**
- Modify: `actions/dmca.ts` (append)
- Modify: `tests/unit/dmca-actions.test.ts` (append)

**Interfaces:**
- Consumes: `validateCounterNotice`, `restoreEligibleAt`, `CounterNoticeInput` (Task 2); `complainantCounterEmail` (Task 3); `createAdminClient` (identity) + `createServiceRoleClient` (writes).
- Produces: `function fileCounterNotice(input: CounterNoticeInput): Promise<{ success: boolean; error?: string; errors?: Record<string,string> }>`

- [ ] **Step 1: Write the failing tests**

Append to `tests/unit/dmca-actions.test.ts`:

```ts
// ---------- fileCounterNotice (author) ----------

// authorFake: getUser() returns the given uid; canned notice/piece/existing rows.
function authorFake(opts: { uid?: string | null; notice?: any; piece?: any; existing?: any }) {
  const fake = makeFakeClient(({ table, op }: ResolveCtx): any => {
    if (table === "dmca_notices" && op === "select") return { data: opts.notice ?? null }
    if (table === "content_objects" && op === "select") return { data: opts.piece ?? null }
    if (table === "dmca_counter_notices" && op === "select") return { data: opts.existing ?? null }
    return { data: null, error: null }
  }, opts.uid === undefined ? "a1" : opts.uid)
  return fake
}

const goodCounter = {
  notice_id: "n1",
  statement: "I own it.",
  consent_jurisdiction: true,
  good_faith: true,
  signature: "Bob",
  contact: "Bob, 2 Side St",
}

test("fileCounterNotice: signed-out rejected", async () => {
  currentFake = authorFake({ uid: null })
  const r = await dmca.fileCounterNotice(goodCounter)
  assert.equal(r.success, false)
  assert.match(r.error ?? "", /sign in/i)
})

test("fileCounterNotice: notice not actioned -> rejected (no live-content clock)", async () => {
  currentFake = authorFake({ notice: { id: "n1", status: "received", target_content_object_id: "c1", complainant_email: "j@x.test" } })
  const r = await dmca.fileCounterNotice(goodCounter)
  assert.equal(r.success, false)
  assert.match(r.error ?? "", /no active claim/i)
})

test("fileCounterNotice: not the owner -> rejected", async () => {
  currentFake = authorFake({
    uid: "someone-else",
    notice: { id: "n1", status: "actioned", target_content_object_id: "c1", complainant_email: "j@x.test" },
    piece: { author_id: "a1", status: "archived" },
  })
  const r = await dmca.fileCounterNotice(goodCounter)
  assert.equal(r.success, false)
  assert.match(r.error ?? "", /not your/i)
})

test("fileCounterNotice: owner files -> inserts, sets clock, emails complainant", async () => {
  sent.length = 0
  currentFake = authorFake({
    uid: "a1",
    notice: { id: "n1", status: "actioned", target_content_object_id: "c1", complainant_email: "jane@x.test" },
    piece: { author_id: "a1", status: "archived" },
  })
  const r = await dmca.fileCounterNotice(goodCounter)
  assert.equal(r.success, true)
  const ins = currentFake.calls.find((c) => c.table === "dmca_counter_notices" && c.op === "insert") as any
  assert.equal(ins.rows.author_id, "a1")
  assert.ok(ins.rows.restore_eligible_at, "restore clock set")
  assert.equal(sent.length, 1, "complainant forwarded the counter-notice")
})

test("fileCounterNotice: duplicate -> idempotent success, no second insert/email", async () => {
  sent.length = 0
  currentFake = authorFake({
    uid: "a1",
    notice: { id: "n1", status: "actioned", target_content_object_id: "c1", complainant_email: "jane@x.test" },
    piece: { author_id: "a1", status: "archived" },
    existing: { id: "cn-existing" },
  })
  const r = await dmca.fileCounterNotice(goodCounter)
  assert.equal(r.success, true)
  assert.equal(currentFake.calls.find((c) => c.table === "dmca_counter_notices" && c.op === "insert"), undefined)
  assert.equal(sent.length, 0)
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx tsx --test --experimental-test-module-mocks tests/unit/dmca-actions.test.ts`
Expected: FAIL (`fileCounterNotice` not defined).

- [ ] **Step 3: Write the implementation**

Append to `actions/dmca.ts` (add `createAdminClient` to the supabase import; add the validate + emails imports):

```ts
import { createAdminClient } from "@/lib/supabase/server"
import { validateCounterNotice, restoreEligibleAt, type CounterNoticeInput } from "@/lib/dmca/validate"
import { complainantCounterEmail } from "@/lib/dmca/emails"

export async function fileCounterNotice(input: CounterNoticeInput) {
  const auth = await createAdminClient()
  const { data: a } = await auth.auth.getUser()
  const userId = a?.user?.id
  if (!userId) return { success: false, error: "Sign in to file a counter-notice." }

  const v = validateCounterNotice(input)
  if (!v.ok) return { success: false, errors: v.errors }

  const svc = await createServiceRoleClient()
  const { data: notice } = await svc
    .from("dmca_notices")
    .select("id, status, target_content_object_id, complainant_email")
    .eq("id", input.notice_id)
    .maybeSingle()
  if (!notice || (notice as any).status !== "actioned")
    return { success: false, error: "There is no active claim to counter." }

  const { data: piece } = await svc
    .from("content_objects")
    .select("author_id, title, status")
    .eq("id", (notice as any).target_content_object_id)
    .maybeSingle()
  if (!piece || (piece as any).author_id !== userId)
    return { success: false, error: "That is not your content." }

  // One counter-notice per notice.
  const { data: existing } = await svc
    .from("dmca_counter_notices")
    .select("id")
    .eq("notice_id", input.notice_id)
    .maybeSingle()
  if (existing) return { success: true }

  const { error } = await svc.from("dmca_counter_notices").insert({
    notice_id: input.notice_id,
    author_id: userId,
    statement: input.statement.trim(),
    consent_jurisdiction: input.consent_jurisdiction,
    good_faith: input.good_faith,
    signature: input.signature.trim(),
    contact: input.contact.trim(),
    restore_eligible_at: restoreEligibleAt(new Date()),
    status: "received",
  })
  if (error) {
    console.error("[server] fileCounterNotice failed:", error)
    return { success: false, error: "Could not file your counter-notice. Please try again." }
  }

  // §512(g)(2): forward the counter-notice to the complainant.
  const complainantEmail = (notice as any).complainant_email
  if (complainantEmail) {
    const mail = complainantCounterEmail({
      pieceTitle: (piece as any).title ?? "the content",
      statement: input.statement.trim(),
      contact: input.contact.trim(),
    })
    await sendEmail(complainantEmail, mail.subject, mail.html)
    await svc.from("dmca_counter_notices").update({ status: "forwarded" }).eq("notice_id", input.notice_id)
  }
  return { success: true }
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx tsx --test --experimental-test-module-mocks tests/unit/dmca-actions.test.ts`
Expected: PASS (all action tests).

- [ ] **Step 5: Typecheck**

Run: `pnpm typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add actions/dmca.ts tests/unit/dmca-actions.test.ts
git commit -m "feat(dmca): author counter-notice action with §512(g) forwarding

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 7: Legal contacts config + public `/dmca` page and form

**Files:**
- Create: `lib/legal/contacts.ts`
- Create: `app/(main)/dmca/page.tsx` (server component)
- Create: `app/(main)/dmca/notice-form.tsx` (client component)

**Interfaces:**
- Consumes: `fileDmcaNotice` (Task 4); `DMCA_AGENT`, `GRIEVANCE_OFFICER` (this task).
- Produces: a public page at `/dmca` rendering the agent + grievance-officer contacts and the notice form.

> **Before coding:** read `node_modules/next/dist/docs/` for this version's App Router page + server-action-from-client conventions. Match the existing client-form pattern in `app/admin/moderation/moderation-queue.tsx` (`useTransition`, `toast` from `sonner`, calling the server action directly).

- [ ] **Step 1: Create the contacts config**

Create `lib/legal/contacts.ts`:

```ts
// [human-legal-verify] — fill with the real designated agent and India grievance
// officer before launch. A valid DMCA §512 safe harbor also requires registering
// the agent with the US Copyright Office (one-time $6). These are public contact
// details, not secrets.
export const DMCA_AGENT = {
  name: "[DMCA Designated Agent name]",
  email: "dmca@mycelium.social",
  address: "[Designated agent mailing address]",
}

export const GRIEVANCE_OFFICER = {
  name: "[India Grievance Officer name]",
  email: "grievance@mycelium.social",
  address: "[Grievance officer address, India]",
}
```

- [ ] **Step 2: Create the client form**

Create `app/(main)/dmca/notice-form.tsx`:

```tsx
"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { fileDmcaNotice } from "@/actions/dmca"
import type { NoticeInput } from "@/lib/dmca/validate"

export function NoticeForm({ noticeType }: { noticeType: "dmca" | "grievance" }) {
  const [pending, start] = useTransition()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [done, setDone] = useState<string | null>(null)

  if (done)
    return (
      <div className="hairline rounded-lg p-6">
        <p className="text-sm">Your notice was received. Reference: <code>{done}</code>. We review every notice before any action is taken.</p>
      </div>
    )

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const input: NoticeInput & { website?: string } = {
      notice_type: noticeType,
      target_content_object_id: String(f.get("target_content_object_id") ?? ""),
      complainant_name: String(f.get("complainant_name") ?? ""),
      complainant_email: String(f.get("complainant_email") ?? ""),
      complainant_address: String(f.get("complainant_address") ?? ""),
      complainant_role: (String(f.get("complainant_role") ?? "owner") as "owner" | "agent"),
      work_identification: String(f.get("work_identification") ?? ""),
      infringing_urls: String(f.get("infringing_urls") ?? "").split("\n").map((s) => s.trim()).filter(Boolean),
      good_faith_statement: f.get("good_faith_statement") === "on",
      accuracy_statement: f.get("accuracy_statement") === "on",
      signature: String(f.get("signature") ?? ""),
      website: String(f.get("website") ?? ""), // honeypot
    }
    start(async () => {
      const res = await fileDmcaNotice(input)
      if (res.success) {
        setErrors({})
        setDone(res.reference ?? "received")
      } else if (res.errors) {
        setErrors(res.errors)
        toast.error("Please correct the highlighted fields.")
      } else {
        toast.error(res.error ?? "Could not file your notice.")
      }
    })
  }

  const err = (k: string) => errors[k] && <p className="mt-1 text-xs text-destructive">{errors[k]}</p>

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {/* honeypot: visually hidden, bots fill it */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />

      <label className="block text-sm">Content URL or ID being reported
        <textarea name="infringing_urls" required className="hairline mt-1 w-full rounded-md p-2" rows={2} placeholder="One URL per line" />
        {err("infringing_urls")}
      </label>
      <label className="block text-sm">The content object ID (from the piece URL or page), if known
        <input name="target_content_object_id" required className="hairline mt-1 w-full rounded-md p-2" />
        {err("target_content_object_id")}
      </label>
      <label className="block text-sm">The copyrighted work you own
        <textarea name="work_identification" required className="hairline mt-1 w-full rounded-md p-2" rows={2} />
        {err("work_identification")}
      </label>
      <label className="block text-sm">Your full legal name
        <input name="complainant_name" required className="hairline mt-1 w-full rounded-md p-2" />
        {err("complainant_name")}
      </label>
      <label className="block text-sm">Contact email
        <input name="complainant_email" type="email" required className="hairline mt-1 w-full rounded-md p-2" />
        {err("complainant_email")}
      </label>
      <label className="block text-sm">Contact mailing address
        <input name="complainant_address" required className="hairline mt-1 w-full rounded-md p-2" />
        {err("complainant_address")}
      </label>
      <label className="block text-sm">You are the
        <select name="complainant_role" className="hairline mt-1 w-full rounded-md p-2">
          <option value="owner">copyright owner</option>
          <option value="agent">authorized agent of the owner</option>
        </select>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="good_faith_statement" className="mt-1" />
        <span>I have a good-faith belief that the use is not authorized by the owner, its agent, or the law. {errors.good_faith_statement && <span className="text-destructive">(required)</span>}</span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="accuracy_statement" className="mt-1" />
        <span>The information in this notice is accurate, and under penalty of perjury I am the owner or authorized to act for the owner. {errors.accuracy_statement && <span className="text-destructive">(required)</span>}</span>
      </label>
      <label className="block text-sm">Electronic signature (type your full name)
        <input name="signature" required className="hairline mt-1 w-full rounded-md p-2" />
        {err("signature")}
      </label>
      <Button type="submit" disabled={pending}>{pending ? "Submitting…" : "Submit notice"}</Button>
    </form>
  )
}
```

- [ ] **Step 3: Create the page**

Create `app/(main)/dmca/page.tsx`:

```tsx
import type { Metadata } from "next"
import { DMCA_AGENT, GRIEVANCE_OFFICER } from "@/lib/legal/contacts"
import { NoticeForm } from "./notice-form"

export const metadata: Metadata = {
  title: "Copyright & Grievance",
  description: "File a copyright infringement notice or a grievance.",
}

export default async function DmcaPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>
}) {
  const { type } = await searchParams
  const noticeType = type === "grievance" ? "grievance" : "dmca"
  const contact = noticeType === "grievance" ? GRIEVANCE_OFFICER : DMCA_AGENT

  return (
    <div className="mx-auto w-full max-w-3xl space-y-8 p-6 md:p-8">
      <header className="space-y-2">
        <h1 className="font-display text-3xl tracking-tight">
          {noticeType === "grievance" ? "Grievance" : "Copyright notice"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {noticeType === "grievance"
            ? "Report a grievance to our India grievance officer."
            : "Report content that infringes your copyright. We review every notice before acting; filing a notice does not remove content automatically."}
        </p>
      </header>

      <section className="hairline rounded-lg p-4 text-sm">
        <p className="font-medium">{contact.name}</p>
        <p className="text-muted-foreground">{contact.email}</p>
        <p className="text-muted-foreground">{contact.address}</p>
      </section>

      <NoticeForm noticeType={noticeType} />

      <p className="text-xs text-muted-foreground">
        Filing a false notice may carry legal liability. This page is not legal advice.
      </p>
    </div>
  )
}
```

- [ ] **Step 4: Typecheck + lint**

Run: `pnpm typecheck && pnpm lint`
Expected: PASS.

- [ ] **Step 5: Browser verification**

Start the dev server and exercise the form:
1. `preview_start` with `{name: "mycelium-dev"}`.
2. `navigate` to `http://localhost:3000/dmca`.
3. `read_page` — confirm the agent contact block + all form fields render.
4. Submit empty via `computer` click on "Submit notice"; `read_page` — confirm field errors appear (validation rejects).
5. Fill all fields + both checkboxes with a real local piece's id (query one: `docker exec -i supabase_db_mycelium-next psql -U postgres -d postgres -c "SELECT id FROM content_objects LIMIT 1;"`), submit; `read_page` — confirm the "received. Reference: …" success state.
6. Confirm the row: `docker exec -i supabase_db_mycelium-next psql -U postgres -d postgres -c "SELECT status, notice_type FROM dmca_notices ORDER BY created_at DESC LIMIT 1;"` → `received | dmca`.
7. `navigate` to `http://localhost:3000/dmca?type=grievance`; `read_page` — confirm the grievance officer contact + heading.

- [ ] **Step 6: Commit**

```bash
git add lib/legal/contacts.ts "app/(main)/dmca/page.tsx" "app/(main)/dmca/notice-form.tsx"
git commit -m "feat(dmca): public notice + grievance intake page

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 8: Author counter-notice page `/dmca/counter/[noticeId]`

**Files:**
- Create: `app/(main)/dmca/counter/[noticeId]/page.tsx` (server component)
- Create: `app/(main)/dmca/counter/[noticeId]/counter-form.tsx` (client component)

**Interfaces:**
- Consumes: `fileCounterNotice` (Task 6).
- Produces: an auth-gated page where the piece's author files a counter-notice for `noticeId`.

> **Before coding:** read `node_modules/next/dist/docs/` for dynamic route params (`params: Promise<{ noticeId: string }>`) and auth-redirect patterns; follow the redirect pattern in `app/admin/moderation/page.tsx`.

- [ ] **Step 1: Create the client form**

Create `app/(main)/dmca/counter/[noticeId]/counter-form.tsx`:

```tsx
"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { fileCounterNotice } from "@/actions/dmca"
import type { CounterNoticeInput } from "@/lib/dmca/validate"

export function CounterForm({ noticeId }: { noticeId: string }) {
  const [pending, start] = useTransition()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [done, setDone] = useState(false)

  if (done)
    return (
      <div className="hairline rounded-lg p-6">
        <p className="text-sm">Your counter-notice was received and forwarded. If the claimant does not pursue a court order, your content may be restored after the statutory period.</p>
      </div>
    )

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const input: CounterNoticeInput = {
      notice_id: noticeId,
      statement: String(f.get("statement") ?? ""),
      consent_jurisdiction: f.get("consent_jurisdiction") === "on",
      good_faith: f.get("good_faith") === "on",
      signature: String(f.get("signature") ?? ""),
      contact: String(f.get("contact") ?? ""),
    }
    start(async () => {
      const res = await fileCounterNotice(input)
      if (res.success) {
        setErrors({})
        setDone(true)
      } else if (res.errors) {
        setErrors(res.errors)
        toast.error("Please correct the highlighted fields.")
      } else {
        toast.error(res.error ?? "Could not file your counter-notice.")
      }
    })
  }

  const err = (k: string) => errors[k] && <p className="mt-1 text-xs text-destructive">{errors[k]}</p>

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <label className="block text-sm">Your statement
        <textarea name="statement" required rows={4} className="hairline mt-1 w-full rounded-md p-2" placeholder="Explain why the content was removed by mistake or misidentification." />
        {err("statement")}
      </label>
      <label className="block text-sm">Your contact details (name, address, phone)
        <textarea name="contact" required rows={2} className="hairline mt-1 w-full rounded-md p-2" />
        {err("contact")}
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="good_faith" className="mt-1" />
        <span>Under penalty of perjury, I have a good-faith belief the content was removed by mistake or misidentification. {errors.good_faith && <span className="text-destructive">(required)</span>}</span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="consent_jurisdiction" className="mt-1" />
        <span>I consent to the jurisdiction of the appropriate court and will accept service of process from the claimant. {errors.consent_jurisdiction && <span className="text-destructive">(required)</span>}</span>
      </label>
      <label className="block text-sm">Electronic signature (type your full name)
        <input name="signature" required className="hairline mt-1 w-full rounded-md p-2" />
        {err("signature")}
      </label>
      <Button type="submit" disabled={pending}>{pending ? "Submitting…" : "Submit counter-notice"}</Button>
    </form>
  )
}
```

- [ ] **Step 2: Create the page**

Create `app/(main)/dmca/counter/[noticeId]/page.tsx`:

```tsx
import { redirect } from "next/navigation"
import { createAdminClient } from "@/lib/supabase/server"
import { CounterForm } from "./counter-form"

export default async function CounterNoticePage({
  params,
}: {
  params: Promise<{ noticeId: string }>
}) {
  const { noticeId } = await params
  const supabase = await createAdminClient()
  const { data } = await supabase.auth.getUser()
  if (!data?.user) redirect(`/login?next=/dmca/counter/${noticeId}`)

  return (
    <div className="mx-auto w-full max-w-3xl space-y-8 p-6 md:p-8">
      <header className="space-y-2">
        <h1 className="font-display text-3xl tracking-tight">File a counter-notice</h1>
        <p className="text-sm text-muted-foreground">
          If your content was disabled by mistake or misidentification, you may file a counter-notice. The claimant will be notified. This is not legal advice.
        </p>
      </header>
      <CounterForm noticeId={noticeId} />
    </div>
  )
}
```

(Confirm the login route path matches the repo — check `app/` for the existing sign-in route and adjust the `redirect` target if it differs from `/login`.)

- [ ] **Step 3: Typecheck + lint**

Run: `pnpm typecheck && pnpm lint`
Expected: PASS.

- [ ] **Step 4: Browser verification**

1. With the dev server running, `navigate` to `http://localhost:3000/dmca/counter/<a-real-notice-id>` while signed out → expect redirect to login.
2. Sign in as the author of the disabled piece (or seed one), navigate again; `read_page` — confirm the form renders.
3. Submit empty → field errors. Submit valid as the owner of an `actioned` notice's piece → success state; confirm a `dmca_counter_notices` row with a `restore_eligible_at` ~10 business days out:
   `docker exec -i supabase_db_mycelium-next psql -U postgres -d postgres -c "SELECT status, restore_eligible_at FROM dmca_counter_notices ORDER BY created_at DESC LIMIT 1;"`

- [ ] **Step 5: Commit**

```bash
git add "app/(main)/dmca/counter"
git commit -m "feat(dmca): author counter-notice page

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 9: Admin queue — DMCA section

**Files:**
- Create: `app/admin/moderation/dmca-queue.tsx` (client component)
- Modify: `app/admin/moderation/page.tsx` (render the section)

**Interfaces:**
- Consumes: `listDmcaNotices`, `listDmcaCounterNotices`, `actionDmcaNotice`, `restoreFromCounterNotice` (Task 5).
- Produces: a DMCA section on the existing admin moderation page.

- [ ] **Step 1: Create the queue component**

Create `app/admin/moderation/dmca-queue.tsx`:

```tsx
"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { actionDmcaNotice, restoreFromCounterNotice } from "@/actions/dmca"
import { formatRelativeTime } from "@/lib/utils"

export type DmcaNotice = {
  id: string
  notice_type: string
  status: string
  created_at: string
  complainant_name: string
  work_identification: string
  infringing_urls: string[]
  piece: { title: string; slug: string | null; status: string; author_handle: string | null } | null
}
export type DmcaCounter = {
  id: string
  notice_id: string
  status: string
  restore_eligible_at: string
  created_at: string
  piece_title: string | null
}

export function DmcaQueue({ notices, counters }: { notices: DmcaNotice[]; counters: DmcaCounter[] }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [busy, setBusy] = useState<string | null>(null)

  const run = (id: string, fn: () => Promise<{ success: boolean; error?: string }>, ok: string) => {
    setBusy(id)
    start(async () => {
      try {
        const res = await fn()
        if (res.success) toast.success(ok)
        else toast.error(res.error || "Action failed")
      } catch (e) {
        toast.error((e as Error).message)
      } finally {
        setBusy(null)
        router.refresh()
      }
    })
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="mb-3 font-display text-xl tracking-tight">Copyright / grievance notices</h2>
        {notices.length === 0 ? (
          <div className="hairline rounded-lg px-4 py-10 text-center text-sm text-muted-foreground">No pending notices.</div>
        ) : (
          <div className="hairline divide-y divide-border overflow-hidden rounded-lg">
            {notices.map((n) => {
              const b = pending && busy === n.id
              return (
                <div key={n.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{n.piece?.title ?? "Unknown piece"}
                      {n.piece?.author_handle && <span className="text-muted-foreground"> by @{n.piece.author_handle}</span>}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {n.work_identification} · from {n.complainant_name} · {formatRelativeTime(n.created_at)}
                    </p>
                  </div>
                  <Badge variant="outline">{n.notice_type}</Badge>
                  <div className="flex items-center gap-1.5">
                    <Button size="sm" variant="ghost" disabled={b}
                      onClick={() => run(n.id, () => actionDmcaNotice({ id: n.id, decision: "reject" }), "Notice rejected")}>
                      Reject
                    </Button>
                    <Button size="sm" variant="destructive" disabled={b}
                      onClick={() => run(n.id, () => actionDmcaNotice({ id: n.id, decision: "disable" }), "Content disabled")}>
                      Disable
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <div>
        <h2 className="mb-3 font-display text-xl tracking-tight">Counter-notices</h2>
        {counters.length === 0 ? (
          <div className="hairline rounded-lg px-4 py-10 text-center text-sm text-muted-foreground">No pending counter-notices.</div>
        ) : (
          <div className="hairline divide-y divide-border overflow-hidden rounded-lg">
            {counters.map((c) => {
              const b = pending && busy === c.id
              const eligible = new Date() >= new Date(c.restore_eligible_at)
              return (
                <div key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{c.piece_title ?? "Unknown piece"}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {eligible ? "Eligible to restore now" : `Eligible to restore ${new Date(c.restore_eligible_at).toLocaleDateString()}`}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" disabled={b || !eligible}
                    onClick={() => run(c.id, () => restoreFromCounterNotice({ counterNoticeId: c.id }), "Content restored")}>
                    Restore
                  </Button>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Render the section on the admin page**

Modify `app/admin/moderation/page.tsx`:
- Add imports:
```tsx
import { listDmcaNotices, listDmcaCounterNotices } from "@/actions/dmca"
import { DmcaQueue, type DmcaNotice, type DmcaCounter } from "./dmca-queue"
```
- After the existing `reports`/`appeals` fetches, add:
```tsx
  const dmcaNotices = (await listDmcaNotices()) as DmcaNotice[]
  const dmcaCounters = (await listDmcaCounterNotices()) as DmcaCounter[]
```
- Add a new `<section>` after the appeals section:
```tsx
      <section>
        <DmcaQueue notices={dmcaNotices} counters={dmcaCounters} />
      </section>
```

- [ ] **Step 3: Typecheck + lint**

Run: `pnpm typecheck && pnpm lint`
Expected: PASS.

- [ ] **Step 4: Browser verification**

1. Sign in as an admin (a `user_roles` row with `role='admin'`; grant one only with the user's approval if needed).
2. `navigate` to `http://localhost:3000/admin/moderation`; `read_page` — confirm the "Copyright / grievance notices" section lists the test notice from Task 7.
3. Click **Disable**; `read_page` — toast "Content disabled". Confirm:
   `docker exec -i supabase_db_mycelium-next psql -U postgres -d postgres -c "SELECT status FROM content_objects WHERE id='<the piece id>';"` → `archived`; and a `moderation_actions` row `action='dmca_disable'`.
4. File a counter-notice (Task 8 flow) for that notice, then reload the admin page; confirm it appears under "Counter-notices" with the restore date and a **Restore** button disabled until eligible.

- [ ] **Step 5: Commit**

```bash
git add "app/admin/moderation/dmca-queue.tsx" "app/admin/moderation/page.tsx"
git commit -m "feat(dmca): admin queue section for notices and counter-notices

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Final verification

- [ ] **Full unit suite:** `pnpm test:unit` — Expected: PASS (existing + `dmca-validate`, `dmca-actions`).
- [ ] **Typecheck + lint:** `pnpm typecheck && pnpm lint` — Expected: PASS.
- [ ] **End-to-end smoke (browser):** file a notice → admin disables (piece archived, author emailed in logs) → author files counter-notice (complainant emailed in logs, clock set) → admin restore blocked until eligible date.

## Deferred (out of scope for v1, noted in spec)

- Reader-page "removed following a copyright claim" banner (a DMCA-disabled piece currently 404s like any archived piece; the author reaches the counter-notice via the emailed link). Add later by surfacing `archived`+DMCA state through `getPieceBySlug`.
- Reports/takedown for comments, profiles, collections (`content_reports` already carries `target_type`/`target_id`).
- Auto-restore scheduling (kept manual by the no-cron constraint).
- `[human-legal-verify]`: USCO agent registration ($6, user filing), exact statutory wording/timelines, India grievance-officer duties, strike threshold, ToS copy.
