# Free Launch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship Mycelium on Vercel with every feature free for everyone, every checkout replaced by a waitlist, unready bits hidden, and tests covering every route on phone/tablet/desktop.

**Architecture:** One env-driven switch (`isLaunchFree()` in `lib/plan.ts`) that every plan gate and paywall consults server-side. A `waitlist` table + `joinWaitlist` action + one `<WaitlistButton>` replace all Razorpay entry points. Razorpay code stays but has no UI caller; removed code is preserved on `park/paid-features`.

**Tech Stack:** Next.js 16.2.6 App Router (server actions), Supabase (Postgres + RLS), node:test via tsx, Playwright.

**Spec:** `docs/superpowers/specs/2026-10-28-free-launch-design.md`

## Global Constraints

- Branch: `launch/free-launch`. Never commit secrets. Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- AGENTS.md: read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code (instrumentation, server actions, route handlers).
- Switch semantics: `LAUNCH_FREE` unset ⇒ free launch ON; only the exact value `"0"` turns it off.
- Platform-funded AI under launch uses the **studio** ceiling (250k/day), never org's 1M. BYOK bypasses caps (unchanged).
- User-facing copy: "Free during launch" (badge/pricing), "Free launch — all features unlocked" (settings plan), "You're on the list" (waitlist success).
- Waitlist items (exact strings): `studio`, `reader_pass`, `org`, `tip`, `membership`, `sponsorship`.
- No new runtime dependencies. Dev dependencies only if a task says so.
- Unit test command: `pnpm test:unit`. Single file: `npx tsx --test --experimental-test-module-mocks tests/unit/<file>.test.ts`.
- Unit tests use `tests/unit/fake-supabase.ts` and `mock.module("@/lib/supabase/server", …)` as in `tests/unit/getmyplan.test.ts`.
- Every task ends green on `pnpm test:unit`, `pnpm typecheck`, `pnpm lint` (0 errors; 2 pre-existing warnings in `rich-block-editor.tsx:124`, `scripts/seed_test_users.ts:47` are allowed).
- Concurrent work in this tree: a blog agent owns `scripts/seed_official_blog.ts` and `public/blog/**`; a docs agent edits the `/docs` page content. Do not touch those; do not `git add -A` — add files by path.

## Review Focus

1. Anonymous waitlist join with empty or malformed email ⇒ inline error, no row, no 500 (Task 4 + Task 5 e2e).
2. Same email joining the same item twice ⇒ success both times, one row (Task 4).
3. `LAUNCH_FREE` absent in Vercel env ⇒ app is in free-launch mode (Task 1 test `isLaunchFree defaults on`).
4. Paid block viewed by anon, by a non-member, and by its author, with the switch on and off ⇒ content visible on, blanked off except author (Task 3).
5. Pricing cards at 375px with the anonymous email field expanded ⇒ no horizontal overflow (Task 11 responsive spec covers `/pricing` with the field opened).
6. Legacy plaintext BYOK row after enforcing encryption ⇒ still decrypts (passthrough) (Task 9).

---

### Task 1: Launch switch and getMyPlan

**Files:**
- Modify: `lib/plan.ts`
- Modify: `actions/subscriptions.ts:302-355` (`getMyPlan`; the uncommitted credit-only rewrite stays as the switch-off branch)
- Test: `tests/unit/plan.test.ts` (create), `tests/unit/getmyplan.test.ts` (extend)

**Interfaces:**
- Produces: `isLaunchFree(): boolean` (reads env at call time — ruling vs spec's `const`: needed so tests can toggle; same behaviour). `hasStudioAccess(plan)` → `true` when `isLaunchFree()`. New `hasOrgAccess(plan: string | null | undefined): boolean` → `plan === "org" || isLaunchFree()`. `getMyPlan()` returns `{ plan: Plan; subscription: unknown | null; launchFree: boolean }`.

- [ ] **Step 1: Write failing tests** in `tests/unit/plan.test.ts`:
  - `isLaunchFree defaults on` — `delete process.env.LAUNCH_FREE` ⇒ `true`.
  - `isLaunchFree off only for "0"` — `"0"` ⇒ false; `"false"` ⇒ true; `"1"` ⇒ true.
  - `hasStudioAccess unlocks free under launch` — `"free"` ⇒ true with switch on; false with `"0"`; `"studio"` ⇒ true with `"0"`.
  - `hasOrgAccess` — `"studio"` ⇒ true on, false off; `"org"` ⇒ true off.
  In `getmyplan.test.ts`: set `process.env.LAUNCH_FREE = "0"` in `beforeEach` for the existing three tests; add `getMyPlan returns org with no writes under launch` — profile `{plan:"studio", studio_credit_until:null}`, switch on ⇒ `res.plan === "org"`, `res.launchFree === true`, no `update` in `currentFake.calls`.
- [ ] **Step 2: Run** both files. Expected: FAIL (`isLaunchFree` not exported; launch test gets `"free"`).
- [ ] **Step 3: Implement** `isLaunchFree`, `hasOrgAccess`, updated `hasStudioAccess` in `lib/plan.ts` (comment: "Free launch: every paid-tier feature is unlocked for everyone until the paid release. Set LAUNCH_FREE=0 to restore plan gating."). In `getMyPlan` handler, first line: `if (isLaunchFree()) return { plan: "org" as const, subscription: null, launchFree: true }`; existing path returns `launchFree: false`.
- [ ] **Step 4: Run** both files, then `pnpm test:unit`. Expected: PASS.
- [ ] **Step 5: Commit** `lib/plan.ts actions/subscriptions.ts tests/unit/plan.test.ts tests/unit/getmyplan.test.ts` — `feat(plan): LAUNCH_FREE switch unlocks every plan; getMyPlan stops reading studio_subscriptions`.

### Task 2: Server gates, AI cap, listen credit

**Files:**
- Modify: `actions/content/tiers.ts:63-65,123-125,172-174`, `actions/content/bundles.ts:67-69,124-126,169-171`, `actions/content/pieces/creator/queries.ts:128-129`, `actions/orgs.ts:80-82`, `actions/ai.ts:156,266,357`, `actions/monetization/quests.ts:223` (`consumeListeningCredit`)
- Test: `tests/unit/launch-gates.test.ts` (create)

**Interfaces:**
- Consumes: `hasStudioAccess`, `hasOrgAccess`, `isLaunchFree` from Task 1.
- Produces: `aiPlanForLimit(plan: string | null | undefined): string` in `lib/ai-limits.ts` → `isLaunchFree() ? "studio" : plan`; callers do `aiDailyTokenLimit(aiPlanForLimit(profile?.plan))`.

- [ ] **Step 1: Failing tests:**
  - `createTier allowed for free profile under launch` — fake returns `{plan:"free"}` for profiles; call `createTier` with minimal valid data (read the action's zod schema); assert no "requires the Studio" error and an `insert` into the tiers table in `calls`.
  - `createTier rejected for free profile when LAUNCH_FREE=0` — error message contains `Studio or Organizations plan`.
  - Same pair for `createBundle`.
  - `createOrg allowed for free profile under launch`.
  - `aiPlanForLimit caps launch users at studio` — on: `aiDailyTokenLimit(aiPlanForLimit("free")) === 250_000` and `aiPlanForLimit("org")` ⇒ `250_000`; off: `"free"` ⇒ `50_000`.
  - `consumeListeningCredit is free under launch` — profile `{credits:0, disability_visual:false}` ⇒ `success === true`, no `profiles` update.
- [ ] **Step 2: Run** `tests/unit/launch-gates.test.ts`. Expected: FAIL on the "allowed" cases.
- [ ] **Step 3: Implement** — replace each inline `profile?.plan !== "studio" && profile?.plan !== "org"` with `!hasStudioAccess(profile?.plan)`, orgs with `!hasOrgAccess(profile?.plan)`; add `aiPlanForLimit` and use it at the three `ai.ts` sites; in `consumeListeningCredit` return `{ success: true, remainingCredits: currentCredits, bypassed: true }` when `isLaunchFree()` (alongside the disability bypass). Export and API gates already use `hasStudioAccess` — no edit.
- [ ] **Step 4: Run** file + `pnpm test:unit`. Expected: PASS.
- [ ] **Step 5: Commit** — `feat(launch): route server plan gates through launch switch; cap launch AI at studio`.

### Task 3: Open paywalls

**Files:**
- Modify: `actions/content/helpers.ts:22-47` (`viewerHasAuthorAccess`), `actions/debate.ts:43-52` (`canAccessRoom` tier branch)
- Modify (UI): `app/(main)/u/[handle]/[slug]/reader-client.tsx` (paywall overlay ~577) and the paid-block render site — badge instead of overlay when `launchFree`
- Test: `tests/unit/paywall.test.ts` (create)

**Interfaces:**
- Consumes: `isLaunchFree`. `getPieceBySlug`-style public loader in `actions/content/pieces/public.ts:168` already calls `viewerHasAuthorAccess`.
- Produces: page passes `launchFree: boolean` (from `getMyPlan()` or a direct `isLaunchFree()` in the server page) to the reader client.

- [ ] **Step 1: Failing tests:**
  - `viewerHasAuthorAccess grants anon under launch` — `(null, "a1")` ⇒ true; no DB select made.
  - `viewerHasAuthorAccess blanks anon when off` — `"0"` ⇒ false.
  - `viewerHasAuthorAccess author always` — off, `("a1","a1")` ⇒ true.
  - `viewerHasAuthorAccess non-member when off` — memberships/purchases empty ⇒ false.
  - Debate: `canAccessRoom` is not exported — test via the exported room-listing action that calls it (read `actions/debate.ts` for the exported caller) with a `tier` room and a user with no membership: visible on, hidden off.
- [ ] **Step 2: Run.** Expected: FAIL on the "under launch" cases.
- [ ] **Step 3: Implement** — `if (isLaunchFree()) return true` at top of `viewerHasAuthorAccess`; in `canAccessRoom` tier branch `if (isLaunchFree()) return true` (note: only the tier branch; invite/org rooms remain private — they are not paid). UI: when `launchFree`, render paid blocks normally with a small badge "Free during launch" (reuse existing badge component in `components/ui`), and do not mount the paywall overlay.
- [ ] **Step 4: Run** file + `pnpm test:unit` + `pnpm typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** — `feat(launch): paid blocks and tier debates open to everyone during launch`.

### Task 4: Waitlist table and action

**Files:**
- Create: `supabase/migrations/20261028000000_waitlist.sql` (SQL verbatim from spec §3)
- Create: `lib/waitlist.ts`, `actions/waitlist.ts`
- Modify: `tests/unit/fake-supabase.ts` (add `upsert`)
- Test: `tests/unit/waitlist.test.ts` (create)

**Interfaces:**
- Produces: `lib/waitlist.ts` → `export const WAITLIST_ITEMS = ["studio","reader_pass","org","tip","membership","sponsorship"] as const`, `export type WaitlistItem = typeof WAITLIST_ITEMS[number]`. `actions/waitlist.ts` ("use server") → `joinWaitlist(args: { data: { item: WaitlistItem; email?: string; source?: string } }): Promise<{ ok: true } | { error: string }>`; `listWaitlist(): Promise<{ item: string; count: number; recent: { email: string; created_at: string }[] }[]>` (admin-only via `getMyRole().primary === "admin"`, else `[]`).
- Fake: `upsert(rows, opts)` records `{ table, op: "upsert", rows, opts }` in `calls` and resolves via `resolve` with `op: "upsert"` (extend `ResolveCtx["op"]` and `FakeCall`).

- [ ] **Step 1: Failing tests:**
  - `joinWaitlist stores signed-in user's email` — auth user `{id:"u1"}`, fake `auth.getUser` returns email `a@b.co` (extend fake to accept an email arg, default undefined); call with `email: "other@x.y"` ⇒ upsert row `{email:"a@b.co", user_id:"u1", item:"studio"}`.
  - `joinWaitlist normalises anon email` — userId null, `email: "  A@B.Co "` ⇒ row email `"a@b.co"`, `user_id: null`.
  - `joinWaitlist rejects unknown item` — `item: "boost"` ⇒ `{ error }`, no upsert.
  - `joinWaitlist rejects bad email` — `""`, `"nope"`, `"a@b"` ⇒ `{ error: "Enter a valid email" }`, no upsert.
  - `joinWaitlist duplicate is success` — upsert opts `{ onConflict: "email,item", ignoreDuplicates: true }`; resolver returns `{ error: null }` ⇒ `{ ok: true }`.
  - `joinWaitlist db error` — resolver `{ error: {message:"x"} }` ⇒ `{ error: "Could not join the waitlist" }`.
  - `listWaitlist non-admin gets empty` (mock `@/actions/content/profile` `getMyRole` → `{primary:"reader"}`).
- [ ] **Step 2: Run.** Expected: FAIL (module missing).
- [ ] **Step 3: Implement.** Email check `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`. Use `createAdminClient()` for `auth.getUser()` and `createServiceRoleClient()` for the upsert (RLS denies clients — see `consumeListeningCredit` comment for why). Apply migration locally: `npx supabase migration up` (or `docker exec supabase_db_mycelium-next psql -U postgres -f -` with the file if tracking is drifted; record which in the ledger).
- [ ] **Step 4: Run** file + `pnpm test:unit`. Verify table: `docker exec supabase_db_mycelium-next psql -U postgres -c "\d public.waitlist"` shows the unique constraint and RLS enabled.
- [ ] **Step 5: Commit** — `feat(waitlist): waitlist table and joinWaitlist action`.

### Task 5: WaitlistButton replaces every checkout

**Files:**
- Create: `components/waitlist-button.tsx` ("use client")
- Modify: `app/(marketing)/pricing/page.tsx` (CTAs ~251-308; delete `upgradeStudio`/`upgradeReader`, the `?checkout=` effect, Razorpay imports), `lib/content/pricing/data.ts` (Studio cta → "Free during launch"; remove "7-day free trial" copy), `app/(auth)/signup/page.tsx:57` (drop `checkout` redirect param), `app/studio/settings/page.tsx:96-111,766-792` (plan card text "Free launch — all features unlocked", remove cancel buttons and `handleCancelPlan`), `app/studio/earnings/page.tsx:79` (hide pay-Studio-from-earnings), `components/tip-jar.tsx`, `components/membership-tiers.tsx`, `components/reader/public-sponsor-card.tsx`
- Test: `tests/e2e/waitlist.spec.ts` (create)

**Interfaces:**
- Consumes: `joinWaitlist`, `WaitlistItem` (Task 4); `getMyPlan().launchFree` (Task 1).
- Produces: `<WaitlistButton item: WaitlistItem; source: string; label?: string; signedIn: boolean />`. Signed-in ⇒ single button calling `joinWaitlist({data:{item, source}})`. Anonymous ⇒ button reveals an `<input type="email" required>` with a visible `<label>` + submit. Status text in an `aria-live="polite"` region: success "You're on the list", error = returned message. Button disabled while pending. Uses existing `components/ui/button` and `input`.
- Sources (exact): `pricing`, `settings`, `tip_jar`, `membership_tiers`, `sponsor_card`.

- [ ] **Step 1: Failing e2e** `tests/e2e/waitlist.spec.ts` (chromium):
  - `anon joins Studio waitlist from pricing` — `/pricing`, click Studio "Join waitlist", fill unique email `e2e+<ts>@example.com`, submit ⇒ "You're on the list" visible; DB row exists (query via service key REST `GET /rest/v1/waitlist?email=eq.…` using `.env.development.local` vars).
  - `anon bad email shows error` — `"nope"` ⇒ native validity blocks submit or "Enter a valid email" visible; no row.
  - `signed-in joins with one click` — log in `test_reader@example.com` (password from `scripts/seed_test_users.ts`), `/pricing` Reader Pass ⇒ success without email field.
  - `tip jar shows waitlist, not checkout` — `/u/creator_demo/the-shape-of-attention` ⇒ no request to `checkout.razorpay.com`; tip jar contains "Join waitlist".
  - `/pricing?checkout=studio` does not open Razorpay.
- [ ] **Step 2: Run** `npx playwright test tests/e2e/waitlist.spec.ts --project=chromium`. Expected: FAIL (no "Join waitlist").
- [ ] **Step 3: Implement** component and swaps. Remove now-unused imports so lint is clean. Manual ₹0 sponsor label (`components/composer/meta-dialog.tsx:139`) untouched.
- [ ] **Step 4: Run** e2e file, `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`. Expected: PASS. `grep -rn "openCheckout\|useRazorpayCheckout" app components` returns only the hook definition and nothing mounted.
- [ ] **Step 5: Commit** — `feat(launch): every checkout becomes a waitlist`.

### Task 6: Admin waitlist view

**Files:**
- Create: `app/admin/waitlist/page.tsx`
- Modify: admin nav if one exists (find where `/admin/payouts` is linked) to add "Waitlist"

**Interfaces:**
- Consumes: `listWaitlist()` (Task 4), `getMyRole` (`@/actions/content/profile`).

- [ ] **Step 1: Failing e2e** in `tests/e2e/waitlist.spec.ts`: `admin sees waitlist counts` — log in `test_studio@example.com` (has admin role locally), `/admin/waitlist` ⇒ heading "Waitlist" and the item `studio` with a count ≥ 1 (after the anon test row). `non-admin redirected` — `test_reader` ⇒ URL is `/`.
- [ ] **Step 2: Run.** Expected: FAIL (404).
- [ ] **Step 3: Implement** following `app/admin/payouts/page.tsx` structure (role check + `redirect("/")`, same header markup): one card per item with count and the 10 most recent emails/dates.
- [ ] **Step 4: Run** e2e + typecheck + lint. Expected: PASS.
- [ ] **Step 5: Commit** — `feat(admin): waitlist overview`.

### Task 7: Park and remove unready features

**Files:**
- Delete: `components/boost-dialog.tsx`; boost server actions in `actions/monetization/payments.ts:45-~140` only if no other caller (`grep -rn "createBoost\|verifyBoost" app components actions`).
- Modify: `actions/payments.ts:79-93` (drop `kind === "bundle"` branch; reject like `piece`), `lib/content/pricing/data.ts:58,151,183` (custom-domain lines) and `:80` (co-authoring line), `components/accessibility-settings.tsx:93` region (hide document upload; keep the self-declared/admin flags display)
- Test: `tests/unit/payments.test.ts` (extend)

- [ ] **Step 1: Park branch** — `git branch park/paid-features` at current HEAD (before any deletion). Expected: `git branch --list park/paid-features` prints it. (Local only; do not push.)
- [ ] **Step 2: Failing test** in `payments.test.ts`: `createRazorpayOrder rejects bundle kind` — returns/throws the same error shape as the `piece` rejection.
- [ ] **Step 3: Run.** Expected: FAIL.
- [ ] **Step 4: Implement** deletions/edits. `grep -rni "custom domain\|co-author" lib/content app components` ⇒ no marketing claims left (proxy.ts untouched).
- [ ] **Step 5: Run** `pnpm test:unit`, `pnpm typecheck`, `pnpm lint`. Expected: PASS.
- [ ] **Step 6: Commit** — `chore(launch): remove boost, bundle checkout, unbuilt claims, AI disability upload (parked on park/paid-features)`.

### Task 8: Code run only when Piston configured

**Files:**
- Modify: `actions/code.ts` (add exported `codeRunEnabled()`), `components/reader/code-block.tsx:62,99`, and any other `executeCode` caller (`grep -rn executeCode components app`)
- Test: `tests/unit/code-run.test.ts` (create)

**Interfaces:**
- Produces: `codeRunEnabled(): Promise<boolean>` → `!!process.env.PISTON_API_URL` (server action; returns boolean, never the URL). `executeCode` returns `{ error: "Code execution is not configured" }` without fetching when disabled.

- [ ] **Step 1: Failing tests:** `codeRunEnabled false without env`; `codeRunEnabled true with env`; `executeCode does not fetch when unconfigured` (stub `globalThis.fetch` to record calls; assert zero calls and the error string).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Read env at call time (not the module-level const) for the enabled check. Client: fetch `codeRunEnabled()` once on mount; render Run only when `isRunnable && enabled`.
- [ ] **Step 4: Run** file + suite + typecheck. Expected: PASS.
- [ ] **Step 5: Commit** — `feat(code): show Run only when PISTON_API_URL is configured`.

### Task 9: Production env safety and deploy doc

**Files:**
- Modify: `lib/crypto.ts:18-22`, `lib/email.ts:8-36`, `actions/content/profile.ts:130` (surface error)
- Create: `lib/env-check.ts`, `instrumentation.ts` (read `node_modules/next/dist/docs/` for the `register` hook first), `docs/deploy/vercel.md`
- Test: `tests/unit/crypto.test.ts`, `tests/unit/env-check.test.ts` (create)

**Interfaces:**
- Produces: `encryptSecret` throws `Error("BYOK_ENCRYPTION_KEY is not configured")` when `NODE_ENV === "production"` and no key; dev keeps plaintext fallback. `getTransporter()` returns `null` in production without `SMTP_HOST`; callers skip sending and `console.warn` (find callers in `lib/email.ts`, `lib/newsletter-send.ts`). `checkEnv(env = process.env): string[]` returns warning lines; `register()` logs each with `console.warn("[env] " + line)` when `NODE_ENV === "production"`.
- Vars checked: `BYOK_ENCRYPTION_KEY`, `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `CRON_SECRET`, `MISTRAL_API_KEY`, `EMAIL_TOKEN_SECRET`, `NEXT_PUBLIC_APP_URL`, `PISTON_API_URL` (info).

- [ ] **Step 1: Failing tests:**
  - `encryptSecret round-trips with key` (64-hex key) — `decryptSecret(encryptSecret("sk-x")) === "sk-x"` and output starts `enc:v1:`.
  - `encryptSecret throws in production without key`.
  - `encryptSecret plaintext fallback in dev`.
  - `decryptSecret passes legacy plaintext through` (Review Focus 6).
  - `checkEnv flags missing BYOK and CRON` — `{}` ⇒ includes lines mentioning `BYOK_ENCRYPTION_KEY` and `CRON_SECRET`; full env ⇒ only the Piston info line absent when set.
  - `getTransporter null in production without SMTP_HOST`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** BYOK save in `profile.ts`: catch the error and return `{ error: "AI key storage is not configured. Contact support." }`. Write `docs/deploy/vercel.md`: required/optional env table (var, required?, effect if missing), Supabase cloud `supabase db push`, `vercel.json` crons need `CRON_SECRET`, `LAUNCH_FREE` semantics, AI provider hard spend limit before launch, Piston on Oracle Cloud Always Free (`docker run --privileged -p 2000:2000 ghcr.io/engineer-man/piston`, set `PISTON_API_URL` + `PISTON_AUTH_TOKEN` behind a reverse proxy). No secret values in the doc.
- [ ] **Step 4: Run** files + suite + typecheck + `pnpm build` (instrumentation must compile). Expected: PASS.
- [ ] **Step 5: Commit** — `feat(env): fail closed on BYOK key, no Ethereal in prod, boot-time env warnings, Vercel deploy doc`.

### Task 10: Coverage report

**Files:** Modify `package.json` scripts.

- [ ] **Step 1:** Add `"test:coverage"` = the `test:unit` command plus `--experimental-test-coverage` (Node built-in; no dependency). Ruling if the report is unusable under tsx (e.g. no source-mapped files): add `c8` as devDependency and use `c8 --reporter=text --reporter=lcov pnpm test:unit` instead; ledger it.
- [ ] **Step 2: Run** `pnpm test:coverage`. Expected: all tests pass and a per-file coverage table prints including `lib/plan.ts` and `actions/waitlist.ts`.
- [ ] **Step 3: Commit** — `chore(test): coverage script`.

### Task 11: Route smoke + responsive e2e

**Files:**
- Create: `tests/e2e/routes.ts` (route list), `tests/e2e/routes.spec.ts`, `tests/e2e/responsive.spec.ts`, `tests/e2e/auth.ts` (login helper reused by Tasks 5/6 if not already extracted)
- Modify: `playwright.config.ts` — add projects `mobile` (`devices["iPhone 13"]`, 390 wide is fine; also explicit 375×812 viewport), `tablet` (768×1024), keep `chromium` desktop (1280×800); `webServer.command` = `process.env.CI ? "pnpm start" : "pnpm dev"`; reporter `[["list"],["html",{open:"never"}]]`.

**Interfaces:**
- `routes.ts` exports `PUBLIC_ROUTES`, `READER_ROUTES`, `AUTHOR_ROUTES`, `ADMIN_ROUTES: string[]`. Use every `app/**/page.tsx` route; dynamic ones resolved with seed data: `/u/creator_demo`, `/u/creator_demo/the-shape-of-attention`, `/org/demo-studio`, `/collections/eeeeeeee-0000-0000-0000-000000000001`, `/studio/drafts/<first draft id of test_studio, fetched in beforeAll>`. Skip `/dmca/counter/[noticeId]` and `/reset-password` unless a valid token is available (note it).

- [ ] **Step 1: Write specs.** For each route × role: navigate, wait for `networkidle`, assert response status < 400, no element matching Next error overlay / `text=Application error`, no `console` errors (collect `page.on("console")` type error and `pageerror`; allowlist: none initially), no same-origin request with status ≥ 500. Unauthenticated hits on studio/admin routes must redirect to `/login` (assert URL). Responsive spec: for each public + author route in each viewport assert `document.documentElement.scrollWidth <= window.innerWidth + 1` and that the primary nav or its mobile toggle is visible. `/pricing` additionally: open anon waitlist field on Studio card, re-assert no overflow (Review Focus 5).
- [ ] **Step 2: Run** `npx playwright test tests/e2e/routes.spec.ts tests/e2e/responsive.spec.ts`. Expected: failures list real bugs. Each failure is a defect: fix in source (systematic-debugging), not by allowlisting, unless it is a third-party console message — ledger any allowlist entry as a ruling.
- [ ] **Step 3: Iterate** until green on all three projects. Commit fixes in focused commits (`fix(<area>): …`).
- [ ] **Step 4: Commit** specs/config — `test(e2e): every route, every role, three viewports`.

### Task 12: Core flow e2e

**Files:** Create `tests/e2e/flows.spec.ts`.

- [ ] **Step 1: Write:**
  - `signup to published piece` — sign up `e2e+<ts>@example.com` via `/signup` (local Supabase autoconfirm; if confirmation required, read link from Mailpit API `http://127.0.0.1:54324/api/v1/messages`), enable author mode in `/studio/settings`, create draft, add heading + paragraph, publish, open public URL, see title.
  - `free user uses studio features` — new user: `/studio/tiers` create a tier succeeds; `/studio/analytics` shows no "plan required"; `/studio/org` create org succeeds.
  - `anon reads paid block` — seed (in `beforeAll` via service-role REST) one published piece by creator_demo with a block `monetization_eligible: true` containing a unique phrase; anon sees phrase and "Free during launch".
  - `BYOK save works` — with `BYOK_ENCRYPTION_KEY` set in `.env.development.local` (check; if absent, skip with reason), save a dummy key `sk-test-e2e` in settings ⇒ success toast; DB value starts `enc:v1:`.
- [ ] **Step 2: Run** `npx playwright test tests/e2e/flows.spec.ts --project=chromium`. Fix real defects as in Task 11.
- [ ] **Step 3: Commit** — `test(e2e): signup-to-publish, unlocked studio, open paywall, BYOK`.

### Task 13: CI e2e job

**Files:** Modify `.github/workflows/ci.yml`.

- [ ] **Step 1:** Add job `e2e` (needs `ci`): checkout, pnpm/node 20, `pnpm install --frozen-lockfile`, `supabase/setup-cli@v1`, `supabase start`, export local URL/keys from `supabase status -o env` into `$GITHUB_ENV` (map to `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`), set a throwaway `BYOK_ENCRYPTION_KEY` generated in-job (`openssl rand -hex 32`), `pnpm seed` + `npx tsx scripts/seed_test_users.ts`, `npx playwright install --with-deps chromium`, `pnpm build`, `npx playwright test --project=chromium --project=mobile`, upload `playwright-report` on failure. Also add `pnpm test:coverage` in place of `pnpm test:unit` in the `ci` job.
- [ ] **Step 2: Verify locally** what can be: `npx supabase db reset` on a clean local DB applies every migration without error (this is the drift check the CI job will hit). Expected: success. If a migration fails, fix it (it would fail in production `db push` too) and ledger.
- [ ] **Step 3: Commit** — `ci: run e2e against local Supabase`.

### Task 14: Final verification

- [ ] `pnpm lint && pnpm typecheck && pnpm test:coverage && pnpm build` — all pass.
- [ ] `npx playwright test` (all projects) against `pnpm build && pnpm start` — all pass.
- [ ] `grep -rn "checkout.razorpay.com" app components hooks` — only inside the unmounted hook.
- [ ] Ledger final line; hand to whole-branch review. Do not push or open a PR (user holds PRs).

### Task 15: App bugs found by the docs audit

Executed after Task 8, before Task 11 (so the route/flow e2e runs on fixed code). Source: docs audit report, 2026-10-28.

**Files:** `app/feed.xml/route.ts:28`, `components/composer/rich-block-editor.tsx:~157`, reader block renderer under `app/(main)/u/[handle]/[slug]/` + `components/reader/**`, `actions/debate.ts:15-56`, `actions/ai.ts:79-83` + BYOK provider picker in settings, `app/api/export/route.ts:32`, `components/composer/mycelium-composer.tsx:~1175`, markdown import parser (find via `app/api/import`).
**Test:** `tests/unit/audit-bugs.test.ts` (create) + one e2e in `tests/e2e/editor.spec.ts` (create) for the slash menu.

- [ ] **Step 1: Failing tests (one per bug):**
  - `feed.xml links use the author handle` — fake returns a piece with to-one `profiles: { handle: "creator_demo" }` ⇒ output contains `/u/creator_demo/<slug>` and no `undefined`. (Mirror `app/sitemap.ts`'s handling.)
  - `members debate room` — `listRoomsForPiece` with an `access_mode: "members"` room: under launch any signed-in user sees it; with `LAUNCH_FREE=0` a user with an active `memberships` row for the room's author sees it, one without does not; anonymous never.
  - `export keeps image URLs and code language` — image block `content.imageUrl` ⇒ markdown `![…](url)`; code block with `language: "ts"` ⇒ fence ```` ```ts ````.
  - `voice dictation escapes text` — the function that builds the inserted HTML, given `<img src=x onerror=alert(1)>`, produces escaped text (extract the HTML-building line into an exported helper if needed to test it).
  - `markdown import maps H1 to H2` — `# Title` ⇒ heading block level 2.
  - `reader shows mode variant` — given a block with `content.aiVariants.skim = "short text"` and reading mode `skim`, the reader's block-content resolver returns `"short text"`; standard mode returns the original. (Extract a pure `resolveBlockForMode(block, mode)` in the reader if none exists.)
  - `Ollama hidden when hosted` — provider list helper excludes `ollama` unless `NODE_ENV !== "production"`; `actions/ai.ts` rejects provider `ollama` in production with `{ error: "Ollama is only available when running locally" }`.
  - e2e `slash menu closes when the match ends` — in a draft, type `ratio 50 / 50 today`, press Enter ⇒ slash menu not visible and block count unchanged except the new line.
- [ ] **Step 2: Run.** Expected: each FAILS for the reported reason.
- [ ] **Step 3: Fix each at its root** (one shared function where callers share it).
- [ ] **Step 4: Run** new tests + `pnpm test:unit` + `pnpm typecheck` + `pnpm lint` + the e2e. Expected: PASS.
- [ ] **Step 5: Commit** — one commit per bug, `fix(<area>): …`.

## Design pass and rebrand (spec §7)

Execution order after Task 15: 16 → 17 → 18 → 19 → 20 → 21 → 22, then Tasks 11–14 (e2e/CI/final) so tests cover the final design. Every task: verify visually with Playwright screenshots at 375×812, 768×1024, 1280×800 in light and dark (save to `.superpowers/sdd/2026-10-28-free-launch/shots/task-N/`), and keep `pnpm test:unit`, `pnpm typecheck`, `pnpm lint` green. Reference critique + screenshots: `C:\Users\omkar\AppData\Local\Temp\claude\O--Projects-mycelium-next\9a942f39-44cf-4d15-af2f-0bb0470c0b5d\scratchpad\design-audit\`.

### Task 16: Reader typography
**Files:** `app/layout.tsx` (add `Source_Serif_4` as `--font-reading`), `app/globals.css` (token), `app/(main)/u/[handle]/[slug]/reader-client.tsx:~414`, `components/reader/text-blocks.tsx:~93`.
- [ ] Failing e2e `tests/e2e/reader-typography.spec.ts` on `/u/creator_demo/the-shape-of-attention`: first body paragraph computed `font-family` contains "Source Serif"; width at most 720px at 1280 wide (68ch); `font-size` 20px at 1280 and 18px at 375; `line-height` about 1.6x; color equals the `--foreground` token (no /90); the aside is not beside the body below 1280 (moves under the article or into a drawer); no H2 identical to the title.
- [ ] Implement; screenshots; commit `feat(reader): long-form typography — serif body, 68ch measure`.

### Task 17: Light mode, rich-text basics, hairline
**Files:** `app/providers.tsx` (mount existing `components/theme-provider.tsx`, `attribute="class"`, `defaultTheme="system"`), `app/globals.css:~114` (dark tokens under `.dark`, light under `:root`/`.light`), a theme toggle in `components/site-chrome.tsx` header and the reader, rich-text CSS for lists/links (plain CSS scoped to the rich-text container; ruling: no `@tailwindcss/typography` dependency for two rules), define `.hairline`/`.hairline-b` or replace usages (`components/**/role-step.tsx:27`).
- [ ] Failing e2e: with `colorScheme: "light"` the `body` background is light and differs from dark; toggle switches and persists across reload; a rich-text `<ul>` has `list-style-type: disc`, `<ol>` decimal; body links have `text-decoration-line: underline`; login role cards have a visible border.
- [ ] Implement; check AA contrast for text/muted/primary in light; screenshots; commit.

### Task 18: Reader chrome and mobile ergonomics
**Files:** `components/subscribe-modal.tsx:46-47,80,114`, reader action bar in `reader-client.tsx`, the mode tabs component.
- [ ] Failing e2e: modal not visible after 3s idle at top; visible after scrolling past 60% of the article; not shown again in the same session (sessionStorage wrapped in try/catch); styled with `bg-popover` + default `Button`. Above the body at most: mode segmented control + Save + Share + "More" menu — Listen, Responses, ELI5, Repost, Report live in More. At 375px every interactive element in the reader header is at least 44px tall; no visible text under 12px.
- [ ] Implement; screenshots; commit.

### Task 19: Composer at 375px and toolbar
**Files:** composer shell (`components/composer/mycelium-composer.tsx`), `components/composer/inspector-pane.tsx:81,126,140`, outline pane, `hooks/use-composer-tour.ts:24`.
- [ ] Failing e2e (as test_studio, on a draft): at 375×812 outline and inspector don't overlap the editor (each a Sheet opened by a button, closed by default); title wraps (`scrollWidth <= clientWidth`); at 1280 the top bar shows at most 6 visible actions plus a "More" menu containing Heatmap, Minimap, Archive, Schedule; checkboxes use the theme (shadcn `Checkbox` or `accent-color: var(--primary)`); tour copy has no emoji.
- [ ] Implement; screenshots; commit.

### Task 20: Palette discipline
**Files:** `app/globals.css` (add `--note`, `--warn`, `--info` + foregrounds for both themes; dark L about 0.75, C at most 0.08; matching light values), every file with raw hue utilities (grep: `(text|bg|border|ring|fill|stroke)-(amber|rose|blue|zinc|red|green|yellow|orange|purple|pink|sky|emerald|teal|indigo|violet|cyan|lime|fuchsia|slate|gray|neutral|stone)-[0-9]{2,3}` over app/ and components/).
- [ ] Failing unit test `tests/unit/palette.test.ts`: runs that scan over app/ and components/ and asserts zero matches (an allowlist file for unavoidable cases, each entry with a reason).
- [ ] Replace with tokens (`text-muted-foreground`, `text-primary`, the new semantic tokens); screenshots; commit.

### Task 21: Rebrand to Nib
**Files:** create `lib/brand.ts` (`BRAND_NAME = "Nib"`, `BRAND_TAGLINE`, `CONTACT_EMAIL` from `process.env.CONTACT_EMAIL ?? ""` plus a public variant only if a client component needs it, `SITE_URL` from `NEXT_PUBLIC_APP_URL`); create `components/brand/nib-mark.tsx` (the chosen two-tines SVG in `currentColor`, decorative `aria-hidden` with a labelled wrapper link); `app/icon.svg` + `app/apple-icon.png` from the mark (replace `app/favicon.ico`); every user-visible "Mycelium" string (about 180 hits: grep `Mycelium` and `mycelium\.(app|com|social)` over app components lib actions); `lib/email.ts:39` EMAIL_FROM default → `CONTACT_EMAIL`; legal/privacy contacts (`lib/content/terms/data.ts:65`, `lib/content/privacy/data.ts:49`) → `CONTACT_EMAIL`; `app/api/contact/route.ts` recipient → `CONTACT_EMAIL`; `components/site-chrome.tsx:86,225` logo (no glow); header nav cut to Read, Write, Pricing, Docs (About, Leaderboard, Earn move to footer); accent token (value per user decision — ledger it); blog seed constants in `scripts/seed_official_blog.ts` (brand Nib, handle `nib`).
- Ruling baked in: code identifiers (`MyceliumComposer`, file names) and stored-data keys/prefixes (`MYCELIUM_UNSUB__`, `mycelium_exercise_`) stay unless user-visible.
- [ ] Failing unit test `tests/unit/brand.test.ts`: scanning user-facing sources (app, components, lib/content) for `Mycelium` returns only allowlisted identifier hits; no `mycelium.app|mycelium.com|mycelium.social` anywhere in app/components/lib/actions; terms/privacy contact equals `CONTACT_EMAIL` when set.
- [ ] Failing e2e: `/` title contains "Nib"; header shows the mark SVG + "nib"; `/icon.svg` returns 200 `image/svg+xml`.
- [ ] Implement; add `CONTACT_EMAIL=` (no real value) to `.env.example`; screenshots; commit (several focused commits fine).

### Task 22: Marketing home and docs de-templating
**Files:** `app/page.tsx` + `lib/content/landing/data.ts`, the stat trio on `app/(marketing)/docs/page.tsx`, `app/(marketing)/product/page.tsx`, `app/(marketing)/about/page.tsx`.
- [ ] Failing e2e: `/` above the fold contains a real article excerpt (title + at least 2 serif paragraphs, styled identically to the reader) and a primary "Start writing" CTA; at most one uppercase tracked eyebrow label per page (`text-transform: uppercase` with letter-spacing at least 0.1em); no icon-card grid (no section with 6+ sibling cards each holding an svg icon + heading).
- [ ] Implement with honest copy (no fabricated stats or testimonials; ruling: remove quote cards unless real); screenshots at all sizes; commit.

### Task 23: App bugs found while screenshotting the official blog

Executed right after Task 15, before Task 9. Source: blog agent report, 2026-10-28. Each bug gets a failing test first (unit where the logic is pure, e2e in `tests/e2e/editor.spec.ts` or a new spec otherwise), a root-cause fix, and its own `fix(<area>): …` commit.

- [ ] **Composer data loss (critical):** clicking into a text block whose blocks came from the DB with no saved collab snapshot empties it, and the emptiness autosaves. Guard at `components/composer/rich-block-editor.tsx:139-143` (`fragment.length === 0`) misses because the binding already wrote an empty paragraph. e2e: seed a draft with a text block containing "Hello world" and no ydoc snapshot, click into it, wait for autosave, reload ⇒ text still "Hello world".
- [ ] **Version restore then autosave wipes blocks:** `actions/content/pieces/creator/versions.ts:220-234` + `actions/content/blocks.ts:66-73`. Test: restore a version, then run the autosave path with the client's pre-restore block list ⇒ restored blocks survive (or the client reloads its state from the restore result).
- [ ] **Voice dictation blocked:** `next.config.ts:51` `Permissions-Policy: microphone=()` ⇒ `microphone=(self)`. Unit test on the exported headers config.
- [ ] **2FA enabled but never challenged:** after password sign-in, a user with a verified TOTP factor at AAL1 must complete a TOTP challenge (`supabase.auth.mfa.challengeAndVerify`) before reaching any signed-in page. Add the AAL check where the session is refreshed (`proxy.ts`/middleware — check Next 16 docs) redirecting to a new `/login/mfa` page; e2e with a user that has a TOTP factor (generate the code with the secret in the test).
- [ ] **Mermaid renders empty:** `components/reader/mermaid-renderer.tsx:92` sanitizes with the SVG-only profile and strips HTML labels. Use `{ USE_PROFILES: { svg: true, svgFilters: true, html: true } }` (or mermaid `htmlLabels: false`), keep scripts/handlers stripped. Unit test: sanitized output of a rendered flowchart SVG keeps label text and drops `onerror`.
- [ ] **@mentions and [[links]] save empty:** `components/composer/extensions/mention-node.tsx:38-47` renderHTML must emit the label text. Unit test on the node's renderHTML/serialization.
- [ ] **Flowchart node IDs restart at 0:** `components/composer/flowchart-builder.tsx:24-25` — seed the counter from max existing id + 1. Unit test on the extracted helper.
- [ ] **Slash menu swallows Enter when nothing matches:** `components/composer/slash-menu.tsx:50-79` — with zero matches, Enter closes the menu and is not prevented. Skip if Task 15's slash-menu fix already covers it (note in report).
- [ ] **ELI5 error locally:** reproduce; if it is only the missing local AI key, the error toast must be human-readable and the subscribe popup must not open over it (popup timing is Task 18). Fix any real bug.
- [ ] **Copy truth:** home page "0% platform cut on tips" vs `lib/content/pricing/data.ts` 10% tip fee — make both state the pricing data's value (single source: import the fee from pricing data). Insight Points: `/me/earnings` "100 IP = ₹1" contradicts "not currency" — ruling: points are not currency at launch; remove the rupee conversion text.
- [ ] **Reader dead ends:** branches can't be opened by readers; saved list and private collections can't be viewed; org invite links do nothing. Each: either route it to a working page or hide the entry point. e2e per entry point: click ⇒ lands on a page that renders content (no 404/no-op).
- [ ] **Composer tour promises missing features:** `hooks/use-composer-tour.ts` — remove steps for features that don't exist (emoji removal stays in Task 19).
- [ ] Run new tests + `pnpm test:unit` + `pnpm typecheck` + `pnpm lint` + touched e2e. Expected: PASS.

#### Task 21 decisions (user, 2026-10-28)
- Mark: refinement **E1 · Straight**. Two straight-edged tines whose slit tapers to zero so they meet at the point. In `viewBox="0 0 24 24"`: left tine `M5 3h6.4L12 21Z`, right tine `M12.6 3H19L12 21Z`, `fill="currentColor"`, no stroke, no glow. Use the same paths in `app/icon.svg` (with a fixed fill, since favicons don't inherit `currentColor`) and `apple-icon.png` (mark on a solid tile).
- Accent: **three accent themes the user picks**: ink-blue (default), oxblood and teal. Each one sets `--primary`, `--primary-foreground` and `--ring` in both light and dark under `[data-accent="ink"|"oxblood"|"teal"]` on `<html>`. Store the choice like the light/dark theme from Task 17, in localStorage via a small script before paint so it doesn't flash, with a picker in Settings › Appearance beside the light/dark toggle. Every accent must pass AA for `--primary` text on `--background` in both modes. Tests: unit `accent tokens exist for all three in both modes`; e2e: pick oxblood, reload, and `--primary` still holds oxblood.
- `CONTACT_EMAIL` defaults to `writeson.nib@gmail.com` in `lib/brand.ts` (`process.env.CONTACT_EMAIL || "writeson.nib@gmail.com"`). It isn't a secret, and this way production works without the env var. Put the same value in `.env.example`.

### Task 24: Make createAdminClient a real service-role client

Runs after Task 23, before Task 9. Source: Task 23 review. `lib/supabase/server.ts:33` `createAdminClient` builds a client from the secret key and the user's cookies, so supabase-js sends the user's access token. PostgREST therefore runs it as `authenticated`, and writes to service-role-only tables are silently denied.
- [ ] Failing unit test `tests/unit/admin-client.test.ts`: with a request cookie holding a user session, the client `createAdminClient()` returns sends `Authorization: Bearer <secret key>` and not the user's token (stub `fetch` via the client's `global.fetch` option, or assert on the cookie adapter it is given).
- [ ] Fix at the root: `createAdminClient` delegates to `createServiceRoleClient`. That client sends no cookies and doesn't persist the session. Keep the export name, because about 59 files import it. Every caller that reads identity from the admin client (`<adminClient>.auth.getUser()`; about 13 files) must switch to `createClient()` for the identity lookup and keep the admin client for privileged writes. Grep every caller. Because RLS no longer limits them, check that each privileged write is scoped by the verified user id in code.
- [ ] Remove the now-redundant per-call `createServiceRoleClient()` workarounds only where they are identical in effect.
- [ ] Run `pnpm test:unit`, `pnpm typecheck`, `pnpm lint` and the e2e suites touched in Tasks 15 and 23. Expected: PASS. Commit `fix(supabase): createAdminClient uses the service role, not the user's session`.

### Task 25: Lighthouse and whole-app UX pass

Runs after Tasks 16–22 (so it measures the final design) and before Tasks 11–14. Added after the user asked about UI/UX, Lighthouse and responsiveness on every page. Tasks 16–22 only cover the reader, composer, palette, theme and marketing pages.
- [ ] Route inventory: every `app/**/page.tsx` as anonymous, reader, author (test_studio) and admin users. Dynamic routes use seeded slugs and handles.
- [ ] Lighthouse against `pnpm build && pnpm start` (production, not dev) for every public route plus feed, studio home, composer, settings and reader. Run mobile and desktop presets with `npx lighthouse --output=json` (no new dependency). Save scores to `.superpowers/sdd/.../lighthouse/`. Budget: Accessibility ≥ 95, Best Practices ≥ 95, SEO ≥ 95 (public routes), Performance ≥ 85 mobile and ≥ 95 desktop. LCP < 2.5s, CLS < 0.1, TBT < 200ms (mobile preset).
- [ ] Fix every route under budget at the root (image sizing/next/image, font loading, JS splitting via dynamic import of heavy editors/charts/mermaid, missing labels, contrast, tap targets, meta/description/canonical/OG tags, robots/sitemap).
- [ ] UX sweep of the routes Tasks 16–22 did not touch: studio (drafts, analytics, tiers, earnings), settings, feed, profile, onboarding, auth, admin, error/404/empty states, loading states. Use screenshots at 375/768/1280 in light and dark. Fix overflow, cramped controls, raw glyph icons, inconsistent spacing and type, missing empty and error states, and focus visibility.
- [ ] Test: `tests/e2e/lighthouse-budget.spec.ts` (or a script run in CI by Task 13) fails when any audited route drops below budget. Task 12's responsive spec stays the overflow gate for all routes.

### Task 26: Email outbox (send later when the SMTP daily limit is hit) and free-tier cron

User request 2026-10-28: when the SMTP provider's daily limit is reached (Gmail ~500/day), emails must be sent once the limit resets instead of failing. Also: Vercel Hobby only allows daily crons, so `/api/cron/publish` (`*/5`) cannot run there.

**Files:** migration `supabase/migrations/<ts>_email_outbox.sql`; `lib/email-outbox.ts`; `lib/newsletter-send.ts`; `lib/email.ts` (single-send helpers); `app/api/cron/email-outbox/route.ts`; `vercel.json`; migration `<ts>_pg_cron_jobs.sql`; `docs/deploy/vercel.md`; tests `tests/unit/email-outbox.test.ts`.

- Table `email_outbox`: id, to_email, from_email, subject, html, headers jsonb, send_after timestamptz default now(), attempts int default 0, last_error text, sent_at timestamptz, created_at. RLS on, no client access (service role only), plus the `mfa_required` restrictive policy convention is not needed for no-access tables — note it.
- `isRateLimitError(e)`: true for SMTP 421/450/451/452/454/550 with text matching /limit|quota|rate|too many/i, and responseCode 5.4.5 / 4.7.0 Gmail variants.
- `sendBulkDispatch`: on a rate-limit error, stop sending; enqueue the failed recipient and every remaining recipient (fully rendered html + headers) with `send_after = now() + interval '1 hour'`; return `{ sent, queued, lastInfo }`. Other errors: enqueue that one recipient (retry), continue.
- Newsletter action logs `status: queued` count; UI message: "Sent to X. Y more will go out automatically when the email limit resets."
- Single transactional sends in `lib/email.ts` (notifications, contact): on rate-limit, enqueue instead of failing.
- `drainOutbox(limit = 400)`: oldest due rows first; stops at first rate-limit error and pushes remaining due rows' `send_after` +1h; marks sent_at; after 72 attempts sets last_error 'gave up' and stops retrying.
- Route `GET /api/cron/email-outbox` with the same `CRON_SECRET` bearer check as `/api/cron/publish`.
- Scheduling: keep `vercel.json` only daily-safe entries (reconcile, reader-pool); move publish (every 5 min) and email-outbox (hourly) to Supabase `pg_cron` + `pg_net` calling the routes with the bearer from a Vault secret (`cron_secret`, `app_url`). Document in vercel.md: enable pg_cron/pg_net, set Vault secrets. Local dev: the migration must not fail when the extensions/secrets are missing (guard with DO blocks).
- Tests (fake-supabase + fake transporter): rate-limit mid-batch queues the rest with send_after in the future; non-rate error queues one and continues; drain sends due rows only, stops and reschedules on rate limit, gives up after 72; isRateLimitError table test incl. Gmail "550 5.4.5 Daily user sending limit exceeded"; vercel.json has no schedule more frequent than daily.
- Commit(s) `feat(email): outbox …`, `chore(cron): move frequent jobs to pg_cron`.
