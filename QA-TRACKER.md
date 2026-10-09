# Mycelium — Exhaustive QA Tracker

Date: 2026-10-10 · Branch: `fix/gamification-economy` · Target: dev (localhost:3000) → **remote** Supabase (ywaqihuivcsdfugeibga)
Test users (password `TestPassword123!`): `test_free@` (free), `test_reader@` (reader), `test_studio@` (studio), `test_org@` (org)

Severity: 🔴 critical · 🟠 high · 🟡 medium · 🔵 low/cosmetic
Category: BUG · ISSUE · OVERENG · ENHANCE · REMOVE · CORRECT · SUGGEST · COMBO
Status: ✅ fixed (this pass) · ⏳ deferred · 🔎 flagged (needs decision/own fix)

---

## Headline

The single most important finding is **#1**: `createAdminClient` is **not** the service-role client inside a logged-in request — it forwards the user's cookies, so Postgres runs as the `authenticated` role. Because `profiles` uses per-column SELECT grants and the gamification tables (`insight_points`, `daily_quests`, `user_stats`) have no `authenticated` write policy, a large swath of "admin" reads/writes **silently fail** for real users. This one root cause explains the app-wide 42501 console error, broken Follow, and an IP/quest/streak economy that awarded **nothing** at runtime. I fixed the gamification slice + my own flair bugs and verified them; the broader read paths need a deliberate refactor.

---

## Findings

| # | Sev | Cat | Area | Finding | Status |
|---|-----|-----|------|---------|--------|
| 1 | 🔴 | BUG·ARCH | lib/supabase/server.ts | `createAdminClient` builds an `@supabase/ssr` client WITH user cookies → PostgREST runs as `authenticated`, not `service_role`. Every "admin" read/write touching an ungranted profiles column or a system-only table silently failed (42501, mostly swallowed). Fixed the full class surgically: routed each privileged self-scoped op through `createServiceRoleClient` (auth still via the cookie client's `getUser`), scoped to the verified id — no global flip (callers depend on `createAdminClient.auth.getUser`), so no cross-user exposure. `createAdminClient` left unchanged. | ✅ fixed (`5d0cb81`) |
| 2 | 🟠 | BUG | actions/monetization·lib/quests.server | IP/quest/streak awards written via `createAdminClient` (authenticated) were RLS-denied → **no IP/quests/streaks ever persisted** for logged-in users. The whole gamification economy was runtime-dead. | ✅ fixed |
| 3 | 🟠 | BUG | actions/cosmetics.ts (mine) | Flair "purchase" wrote the negative `insight_points` spend as the authenticated user (RLS-blocked), then recorded ownership anyway → **free flair**. | ✅ fixed |
| 4 | 🟠 | BUG | profiles grants (mine) | Flair migration added `flair`/`flair_owned` without column SELECT grants → broke authenticated `SELECT *` on profiles. | ✅ fixed |
| 5 | 🟠 | BUG | actions/social/follows.ts | **Follow does not persist** (verified 0 rows after clicking). Insert's follower-count trigger writes profiles → grant-denied under `authenticated` → rollback. Fixed: insert/delete routed through service role (scoped to verified follower_id). | ✅ fixed (`5d0cb81`) |
| 6 | 🟡 | CORRECT | Landing hero | "0% PLATFORM CUT ON TIPS" overstates — only Studio is 0%; Free tier takes 10% (per /earn & /pricing). | 🔎 |
| 7 | 🟡 | ISSUE·ENHANCE | /login | Role-step ("I'm a reader / author") gates the login form. Returning users already have a role; adds a click and shows no org option. Skip to form. | 🔎 |
| 8 | 🟡 | REMOVE·OVERENG | streak-break-banner, restoreStreak | `StreakBreakBanner` is rendered nowhere; `restoreStreak` has no caller and never writes the `streak_restores_*` columns. Dead pay-to-restore feature. Remove, or wire it. | 🔎 |
| 9 | 🔵 | CORRECT | /earn, /pricing, /me/earnings | IP shown with ₹-equivalents (≈₹5.8/day, "100 IP = ₹1", "10,000 IP = ₹…") next to "not cashable" — mixed message. Drop the ₹ equivalence for IP. | 🔎 |
| 10 | 🔵 | SUGGEST | Landing | "Field notes" testimonials have no real attribution ("— ESSAYIST, PUBLIC-POLICY") — reads as placeholder/fabricated social proof. | 🔎 |
| 11 | 🔵 | ISSUE | Feed card | Piece title `<heading>` inside the card link didn't navigate on direct click (only the card wrapper is the link). Hit-target/keyboard nuance. | 🔎 |
| 12 | 🔵 | ISSUE | /me/earnings | IP stat card stale after a flair purchase (shop shows 300, top card still 500 until reload — separate query not refetched). | 🔎 |
| 13 | 🔵 | ISSUE | /leaderboard | Ranks users with 0 IP (reader shown "#8 of 10 · 0 insight pts"). Consider excluding zero-activity users. | 🔎 |

---

## Fixes applied this pass (committed on `fix/gamification-economy`)

- `84c230a` grant SELECT on `profiles.flair` / `flair_owned` (+ migration `20261010000000_flair_column_grants.sql`, pushed to remote). Fixes #4.
- `1526bf9` award IP/streaks via true service role (`quests.server.ts` → service-role; `monetization/quests.ts` → auth client for `getUser`, service-role for reads/writes). Fixes #2. **Verified**: opening `/studio` now writes `user_stats.current_streak=1` (was 0).
- `13e96fb` charge IP for flair via service role before granting ownership (`cosmetics.ts`). Fixes #3. **Verified**: buying Sage Green drops balance 500→300 and equips.
- `5d0cb81` run all sensitive-column / system-table ops as true service role (8 files). Fixes #1 + #5, and three further latent bugs the trace surfaced:
  - **Profile settings save was fully broken** — the form always sends `nsfw_enabled` (ungranted), so every `updateMyProfile` save hit a grant-denied column and threw. Now writes via service role.
  - **Reputation gate silently bypassed** — `assertNotRestricted` (publish + payout) read `restricted_until` via the cookie client → null → a restricted creator could still publish/withdraw. Now reads via service role.
  - **BYOK, NSFW age-gate, disability entitlement, appeals** all read/wrote ungranted columns via `authenticated` and silently no-op'd. Now service role.
  - Audited for leak risk (subagent): all new service-role queries stay narrowed to the verified caller's own id; no global flip, so no cross-user exposure introduced. Pre-existing `listPublicCollections` (missing `is_public` filter) and the two leaderboards' cross-user reads are **only** a concern under a global flip — not touched here. Typecheck clean; unit tests unchanged (same 3 pre-existing `mock.module` Node-v25 failures). Not yet runtime-verified against the live app.

## What works (verified)

- Marketing: landing, /earn, /pricing render; my earlier copy fixes are live and consistent ("not cashable", "Curated collections", "Creator payouts after 7-day clearing", recognition-framed leaderboard).
- Cookie consent: privacy-preserving options, dismisses cleanly, no console errors.
- Login: invalid creds show a clear toast; valid login redirects to /feed.
- Feed: empty-state ("Your feed is empty → Explore Discover") and Discover (pieces, filters, trending tags) render.
- Reader page: modes, Listen, Save, Responses, ELI5, Repost, Share, Report, TOC, author card, tip jar with the point-of-sale consent note all render.
- Flair shop: all 6 tiers render; buy→spend→equip works end-to-end after the fix.

## Not reached this pass (document as untested)

Composer / publish flow, Studio author dashboard, Settings (incl. author-mode toggle), Org workspace, Admin, clap, tip (Razorpay test), annotations/highlights, debate rooms, bundles, memberships, boosts. Reasons: account-switch friction (sign-out button fell outside the captured viewport), the app window went behind another (screenshots began timing out), and #1 degrades most authenticated interactions — better retested once #1 is fixed.

## Recommended order

1. **Fix #1 properly** (unblocks #5 Follow + the swallowed 42501 on every page + NSFW/accessibility/restriction/BYOK). This is the gate for meaningful re-QA of all authenticated flows.
2. Re-run QA on the "not reached" list above.
3. Clear the copy items (#6, #9, #10) and the login friction (#7).
4. Decide on dead code #8 (remove vs wire).
