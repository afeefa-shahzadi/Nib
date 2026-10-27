# Free Launch — Design

Date: 2026-10-28
Status: approved in chat, pending written review

## Intent

Ship Mycelium publicly on Vercel with **every feature, including paid-tier
features, free for everyone** until the paid release. No money moves at launch:
every checkout becomes a waitlist. Real users must be able to use the whole app
without errors on phone, tablet and desktop.

What the user said:
- Free plans for everyone, waitlist for all paid.
- Every feature, especially the paid ones, must work now.
- Hide what isn't ready; keep it on a separate branch.
- Unit, smoke/e2e, coverage and responsive tests covering every route.
- Deploy on Vercel.
- Paywalled creator content: open to all during launch.
- Hide: custom-domain claims, dead code (boost, bundle checkout), AI disability
  verification (returns with paid release).
- Code execution: user will self-host Piston; button appears only when configured.
- BYOK must keep working (it is the user's own key and cost).

## Non-goals

- Fixing the Razorpay subscription paths (studio_subscriptions shape mismatch,
  tier subscriptions writing `payment_subscriptions` while access reads
  `memberships`, nothing ever setting `profiles.plan='org'`). These are dormant
  behind the waitlist and belong to the paid release.
- RazorpayX payouts go-live. Earnings/payout code stays as is, unreachable for
  new money because nothing new is earned.
- Building custom domains or co-authoring.

## 1. Launch switch

`lib/plan.ts` gains:

```ts
// Free launch: every paid-tier feature is unlocked for everyone until the
// paid release. Set LAUNCH_FREE=0 to restore plan gating.
export const LAUNCH_FREE = process.env.LAUNCH_FREE !== "0"
```

- Default ON (unset ⇒ free launch). Turning it off is one env var, no deploy of
  code changes needed beyond what already exists.
- `hasStudioAccess(plan)` returns `true` while `LAUNCH_FREE`.
- Client code reads the result of `getMyPlan` (server), so the flag is evaluated
  server-side only; no `NEXT_PUBLIC_` variant.

## 2. Unlock

- `getMyPlan` (actions/subscriptions.ts): while `LAUNCH_FREE`, return
  `{ plan: "org", subscription: null, launchFree: true }` with no DB writes (no
  lazy downgrade). When off, the current credit-based logic (already rewritten,
  uncommitted, without the broken `studio_subscriptions` read) applies.
- Server gates that read `profile.plan` directly route through
  `hasStudioAccess` / an `isOrgPlan` helper so the switch covers them:
  - `actions/content/pieces/creator/queries.ts:129` getStudioStats
  - `actions/content/tiers.ts:64,124,173`
  - `actions/content/bundles.ts:68,125,170`
  - `actions/orgs.ts:81` createOrg (org gate)
  - `app/api/export/route.ts:66-68`, `app/api/export/subscribers/route.ts:39-42`
  - `actions/accessibility.ts:127-142` canUse* helpers
- Client gates (studio sidebar locks, analytics/tiers/bundles/org "plan
  required" panels, settings export buttons) already depend on `getMyPlan`; with
  plan `org` they unlock. Verify each renders unlocked.
- AI cap: platform-funded AI for everyone uses the **studio** ceiling
  (250k tokens/day), not org's 1M: `aiDailyTokenLimit(LAUNCH_FREE ? "studio" : plan)`.
  Env overrides and `AI_PLATFORM_FUNDED_OFF` kill switch unchanged. BYOK
  bypasses caps as today.
- Listen (TTS) credit cost: free during launch (no credit deducted).
- Creator fee logic (`actions/monetization/payments.ts:888-940`) untouched — no
  payments happen.

### Paywalled creator content

- `actions/content/helpers.ts:22-47`: while `LAUNCH_FREE`, paid blocks are not
  blanked; `monetization_eligible` is preserved on the data.
- `actions/debate.ts:43-50`: tier-only debate rooms open to everyone.
- Reader UI: paywall overlay replaced by a small "Free during launch" badge on
  paid blocks. Creators can still create tiers and mark blocks paid; that
  takes effect when the switch is turned off.

## 3. Waitlist

Migration `supabase/migrations/<ts>_waitlist.sql`:

```sql
create table public.waitlist (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  user_id uuid references auth.users(id) on delete set null,
  item text not null,      -- 'studio' | 'reader_pass' | 'org' | 'tip' | 'membership' | 'sponsorship'
  source text,             -- page/component that captured it
  created_at timestamptz not null default now(),
  unique (email, item)
);
alter table public.waitlist enable row level security;
create policy "waitlist_no_client_access" on public.waitlist
  for all to anon, authenticated using (false) with check (false);
```

- Server action `joinWaitlist({ item, email?, source? })` in `actions/waitlist.ts`:
  validates `item` against the allowed list and email format; uses the signed-in
  user's email when present; upserts on `(email, item)` (duplicate join is a
  success, not an error); service-role insert. Returns `{ ok: true }` or
  `{ error }`.
- One client component `components/waitlist-button.tsx`
  (`<WaitlistButton item source label? />`): signed-in ⇒ one click; anonymous ⇒
  inline email field. Success state "You're on the list". Accessible (label,
  aria-live status), works at 375px.
- Replace every money entry point:
  - Pricing page CTAs (Studio, Reader Pass, Organizations) and the
    `?checkout=` auto-trigger (also drop the signup redirect param at
    `app/(auth)/signup/page.tsx:57`). Pricing copy states "Free during launch".
  - Settings "Current plan": shows "Free launch — all features unlocked"; cancel
    buttons removed.
  - Studio earnings "Pay for Studio from earnings": hidden.
  - Tip jar (`components/tip-jar.tsx`), membership tiers
    (`components/membership-tiers.tsx`), paid sponsor card
    (`components/reader/public-sponsor-card.tsx`): checkout replaced by
    `WaitlistButton` with explanatory line. Manual ₹0 sponsor label stays.
- Razorpay server actions remain in code but have no UI caller. Webhook route
  unchanged.
- Admin visibility: waitlist counts on the admin area (simple list grouped by
  item) — reuse admin layout; no export needed.

## 4. Hide and park

- Before any deletion, create branch `park/paid-features` from the branch head so
  removed code is recoverable.
- Delete from the launch branch: `components/boost-dialog.tsx` and its server
  actions if unused elsewhere; bundle checkout path
  (`actions/payments.ts:79-93` kind=bundle); custom-domain claims in
  `lib/content/pricing/data.ts:58,151,183` (proxy code stays, harmless);
  "co-authoring coming soon" line.
- AI disability verification: hide the document upload in
  `components/accessibility-settings.tsx`; manual flags set by admin remain
  honoured. Server action left, unreachable.
- Code blocks: "Run" button rendered only when `PISTON_API_URL` is set
  (expose a boolean from the server, not the URL). Without it, code blocks are
  display-only with copy button.

## 5. Production env safety

- `lib/env-check.ts` invoked from `instrumentation.ts` (check Next 16 docs for
  the hook): logs one warning per missing/insecure var in production:
  `BYOK_ENCRYPTION_KEY`, `SMTP_HOST/USER/PASS`, `CRON_SECRET`, `MISTRAL_API_KEY`,
  `EMAIL_TOKEN_SECRET`, `NEXT_PUBLIC_SITE_URL` (or whatever the code uses),
  `PISTON_API_URL` (info only). Never throws — the site must boot.
- BYOK: `encryptSecret` throws a clear error in production when the key is
  missing instead of storing plaintext; the BYOK save action surfaces "AI key
  storage is not configured" to the user. With the key set (planned in Vercel),
  BYOK works exactly as today.
- Email: in production with no SMTP config, skip sending and log, never fall
  back to Ethereal (`lib/email.ts:11-35`). Signup confirmation is Supabase Auth's
  own mailer, unaffected.
- `docs/deploy/vercel.md`: env checklist (required / optional / effect if
  missing), Supabase cloud migration steps, cron (`vercel.json`) + `CRON_SECRET`,
  Piston self-host notes (Oracle Cloud Always Free VM, `--privileged` Docker).

## 6. Tests

- Unit (node:test + `tests/unit/fake-supabase.ts`):
  - `getMyPlan` under launch on (org, no writes) and off (existing three cases).
  - `hasStudioAccess` on/off.
  - `joinWaitlist`: valid, invalid item, invalid email, duplicate = ok,
    signed-in uses account email.
  - Gates: tiers/bundles create allowed for a free profile under launch.
  - Paid-block un-blanking under launch; blanking when off.
  - `aiDailyTokenLimit` uses studio cap under launch.
  - `encryptSecret` throws in production without key; round-trips with key.
- E2E (Playwright, existing config):
  - Route smoke: every page in `app/**/page.tsx` (public anonymous, signed-in
    reader, signed-in author, admin) returns without error boundary, no console
    errors, no failed same-origin requests.
  - Responsive: each route at 375×812, 768×1024, 1280×800 — no horizontal
    overflow (`scrollWidth <= innerWidth`), primary nav reachable.
  - Flows: signup → author mode → draft → publish → read; waitlist join from
    pricing (anon + signed-in); paid block readable by anon; studio tiers
    page unlocked for a free user; BYOK save with key configured.
  - Run against `pnpm build && pnpm start` in CI, not dev.
- Coverage: `c8` around `test:unit` (`pnpm test:coverage`), report only, no
  threshold gate at first.
- CI (`.github/workflows/ci.yml`): add e2e job with `supabase start`, seed test
  users, build, Playwright chromium; full browser matrix stays local.

## Rollback / paid release

Set `LAUNCH_FREE=0`, re-mount checkouts from `park/paid-features`, and fix the
Razorpay subscription paths listed in Non-goals before taking money.

## Risks

- AI spend: everyone gets 250k tokens/day platform-funded. Mitigated by env
  overrides and the kill switch; provider-side hard spend limit must be set
  before launch.
- Creators expecting paywall exclusivity: mitigated by "Free during launch"
  messaging in studio tiers UI and the plans blog post.
- Drifted local DB vs migrations: e2e in CI runs on a fresh `supabase start`,
  which exposes migration gaps before production.

## 7. Addendum (2026-10-28): design pass and Nib rebrand

Approved in chat after a design critique (scores: reader 4, composer 4, mobile 4, light mode 3, AI-look 4 out of 10).

- Rebrand: product name **Nib**. Mark = "two tines" (two triangles split by one slit, meeting at the point), single colour `currentColor`, no glow. Wordmark lowercase "nib" in Fraunces. Site URL from `NEXT_PUBLIC_APP_URL` (vercel.app until a domain is bought). Contact/legal/privacy/sender email from one env var `CONTACT_EMAIL` (no hardcoded third-party domains). Accent colour: user decision (ink-blue or oxblood vs current teal).
- Reader: body text in a serif (Source Serif 4 via next/font), 68ch measure, 20px/1.6 desktop, 18px/1.6 mobile, full-contrast text; aside only at xl; no duplicate title.
- Light mode works (system default + toggle); rich-text lists show bullets/numbers, body links underlined.
- Subscribe modal only after 60% scroll, once per session. Reader actions collapse to Save, Share, More; mode switch is one segmented control. Mobile tap targets at least 44px; labels at least 12px.
- Composer usable at 375px (outline/inspector as sheets below lg); top bar at most 6 visible actions, rest in More; themed checkboxes; title wraps; no emoji in UI copy.
- No raw Tailwind hue utilities in app UI; semantic tokens instead.
- Marketing home leads with a real rendered article; at most one eyebrow label per page; no stat-trio/icon-grid template blocks.
