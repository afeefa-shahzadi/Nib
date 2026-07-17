# Creator Strike & Reputation Gate — Design

Date: 2026-07-18
Status: Approved (design), pending implementation plan
Scope: Feature (a) — reputation gate. Feature (b) content scan is a separate spec.

## Problem

A creator whose content is confirmed to break the rules faces no account-level
consequence today. `takedownContent` removes the *piece* and writes an audit
row, but the *author* can immediately publish again and can still cash out
earnings. We want an escalating penalty that:

1. Is applied when — and only when — an admin confirms a violation (Feature 1, the write).
2. Blocks a currently-penalized creator from publishing and from withdrawing (Feature 2, the read).
3. Lets a penalized creator appeal.

Out of scope: scanning a *new* piece's content for violations before it posts
(that is Feature (b), a classifier — its own spec).

## What already exists

- `content_reports` (pending / resolved / dismissed) — user reports, [actions/reports.ts](../../../actions/reports.ts).
- `moderation_actions` audit trail — [supabase/migrations/20260719000000_moderation.sql](../../../supabase/migrations/20260719000000_moderation.sql).
- `takedownContent`, `dismissReport`, `restoreContent`, `requireAdmin` — [actions/moderation.ts](../../../actions/moderation.ts). `takedownContent` is the single confirmed-violation site.
- Publish transitions (`status → "published"`) at three sites: `updatePiece`, `bulkUpdatePieces` in [actions/content/pieces/creator/mutations.ts](../../../actions/content/pieces/creator/mutations.ts), and the scheduled [app/api/cron/publish/route.ts](../../../app/api/cron/publish/route.ts).
- `requestPayout` — [actions/monetization/payments.ts](../../../actions/monetization/payments.ts).
- Terms §8 "Moderation and termination" and the Privacy retention clause — [lib/content/terms/data.ts](../../../lib/content/terms/data.ts), [lib/content/privacy/data.ts](../../../lib/content/privacy/data.ts).
- Legal/enforcement records are service-role only (RLS enabled, no policy) — this feature follows that pattern.

No author-level penalty state exists yet. That is what this feature adds.

## Data model — one migration

On `public.profiles`:

| Column | Type | Meaning |
|---|---|---|
| `strikes` | `int not null default 0` | Cumulative confirmed violations. Drives the ladder rung. |
| `restricted_until` | `timestamptz` (nullable) | `null` = not restricted. Future timestamp = temporary freeze. `'infinity'` = permanent ban. |
| `restricted_reason` | `text` (nullable) | Human-readable reason, shown to the user and in the appeal form. |

`'infinity'` folds "banned" into `restricted_until` — the gate check `restricted_until > now()` is true for `'infinity'`, so no separate boolean is needed.

New table `public.restriction_appeals`:

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid pk default gen_random_uuid()` | |
| `user_id` | `uuid not null references profiles(id)` | |
| `reason` | `text not null` | Creator's appeal text. |
| `status` | `text not null default 'pending' check in ('pending','lifted','denied')` | |
| `created_at` | `timestamptz default now()` | |
| `reviewed_by` | `uuid references profiles(id)` | Admin who decided. |
| `reviewed_at` | `timestamptz` | |

RLS enabled, no policies (service-role only — reads/writes go through admin-client server actions, matching `moderation_actions`).

Index: `restriction_appeals(status)` for the admin pending list.

## Feature 1 — apply penalty on confirmed violation (the write)

Trigger site: `takedownContent` only. After the takedown update succeeds and the
report is resolved, apply a strike to the piece's author.

### The ladder — a pure function

```
restrictionForStrike(n): { until: timestamptz | null }
  n <= 3 -> null            // warning: no account freeze
  n == 4 -> now + 7 days
  n == 5 -> now + 30 days
  n >= 6 -> 'infinity'      // permanent ban
```

This is the one unit worth isolating and unit-testing. Durations and the
warning count are constants at the top of the module (`ponytail:` tunable — a
stricter/looser policy is a one-line edit, not a config system).

### Warning tier (strikes 1–3) — piece unpublished, account free

A warning adds **no** account-level freeze (`restricted_until` stays null), so
Feature 2's gate does not block the creator. The offending *piece* is still
unpublished — `takedownContent` already archives it. Because the author is not
restricted, they can revise that piece and republish it themselves ("until
resolved and republished"). No new unpublish code: the takedown is the
unpublish, and the absence of a restriction is what permits republishing.

The admin's archived-vs-deleted choice in `takedownContent` is unchanged and
orthogonal: illegal content that was *deleted* is not republishable by nature; a
plain rule violation should be *archived* (recoverable) so the warning path
works. The strike is applied either way.

### `applyStrike(admin, authorId, reportId | null)`

1. Read author's current `strikes`, compute `next = strikes + 1`.
2. `until = restrictionForStrike(next)`.
3. Update `profiles`: `strikes = next`, `restricted_until = until`, `restricted_reason = <reason>`.
4. Write a `moderation_actions` row (reuse existing audit) recording the strike + resulting restriction.
5. Best-effort email the author (reuse the payout `sendEmail` path), wrapped in try/catch — never let a mail failure roll back the strike.

### Idempotency

A single confirmed report must produce at most one strike, even though a piece
can be taken down twice (archive then delete).

- **Report-driven takedown** (`reportId` present): gate the report transition with the existing pattern —
  `update({status:'resolved'}).eq('id',reportId).eq('status','pending').select().maybeSingle()`.
  If it returns null the report was already resolved → **skip the strike**. This makes the strike fire exactly once per report.
- **Direct takedown** (`reportId` null): the admin's explicit removal is a single action → strike once, unconditionally.

`takedownContent` currently resolves the report with an ungated update; this
feature changes it to the gated form so the strike is driven off the actual
pending→resolved transition.

## Feature 2 — reputation gate (the read)

One shared helper, no per-caller logic:

```
getRestriction(supabase, userId): { restricted: boolean, until: Date | null, reason: string | null }
  restricted = restricted_until != null && restricted_until > now()
```

Throwing wrapper `assertNotRestricted(supabase, userId, action)` throws a
user-facing error when restricted. Messages:

- Temporary: `Publishing is restricted until 25 Jul 2026 — a piece was removed for a policy violation. You can appeal.`
- Permanent (`'infinity'`): `Your account is restricted. You can appeal.`
- Payout variant swaps "Publishing"/"Payouts".

### Call sites

- **Publish** — guard when `status === "published"` in `updatePiece` and `bulkUpdatePieces`.
- **Payout** — guard at the top of `requestPayout` (user chose to freeze payouts during a restriction).
- **Scheduled publish** — in `cron/publish`, for each due piece check the author's restriction; if restricted, **revert the piece `scheduled → draft`** (do not publish, do not silently hold). The creator re-schedules after the restriction lifts. Log it.

## Unblock

- **Temporary** — automatic. Once `restricted_until` passes, `getRestriction`
  returns `restricted: false`. No cron, no job.
- **Permanent** (`'infinity'`) — manual only, via the appeal review below.

`liftRestriction({ userId })` (admin action): sets `restricted_until = null`,
`restricted_reason = null`, `strikes = 0`, writes a `moderation_actions` row.

## Appeals

Restriction freezes publish + payout only. It is **not** a login lock: a
restricted or permanently-banned user can still sign in, read, edit drafts, and
submit an appeal. That is what keeps appeals reachable.

- `submitAppeal({ reason })` — creator action. Allowed only while restricted.
  Rejects if a `pending` appeal already exists for the user (one open appeal per
  restriction; prevents spam). Inserts a `restriction_appeals` row.
- `listAppeals()` — admin action, returns pending appeals joined to the user's
  handle, strikes, restricted_until, and reason.
- `resolveAppeal({ id, decision })` — admin action.
  - `lift`: mark appeal `lifted`, stamp `reviewed_by`/`reviewed_at`, call `liftRestriction`.
  - `deny`: mark appeal `denied`, stamp reviewer. Restriction stands; it still
    auto-expires on its own timer (denial does not extend it). The user cannot
    open another appeal for this restriction.

### UI

- **Creator** — a restriction banner shown in Studio when `getRestriction`
  reports restricted, with the reason and a single-textarea appeal form (hidden
  once a pending appeal exists, replaced by "Appeal under review"). Minimal
  surface, no new top-level route required beyond what Studio already renders.
- **Admin** — an "Appeals" section added to the existing moderation page
  ([app/admin/moderation](../../../app/admin/moderation)), mirroring the report
  queue: per-row Lift / Deny. This is also the manual lift surface, so
  `liftRestriction` needs no separate page.

## Docs & legal deltas (ship in the same feature commit)

- **Terms §8** ([lib/content/terms/data.ts](../../../lib/content/terms/data.ts)) —
  expand the existing "Moderation and termination" clause to describe the
  escalation ladder (warning → temporary publishing restriction → permanent
  ban), that payouts are paused while a restriction is active, and the right to
  appeal a restriction.
- **Privacy** ([lib/content/privacy/data.ts](../../../lib/content/privacy/data.ts)) —
  add to the retention clause: moderation and enforcement records (strikes,
  reasons, actions, appeals) are retained for legal and security purposes even
  after content or account deletion.
- **Docs** ([lib/content/docs/data.ts](../../../lib/content/docs/data.ts)) — a
  short "Content rules & enforcement" section for creators: what triggers a
  strike, what each rung does, how to appeal.

Whole-application legal alignment (matching Terms/Privacy to *every* feature —
payments, NSFW, code execution, exports, subscriptions, contact/leads) is a
**separate** spec. Terms and Privacy carry legal weight; the drafts here match
what the code does but should have a lawyer's review before being treated as
binding.

## Testing (node:test + tests/unit/fake-supabase)

- `restrictionForStrike`: 1–3 → null, 4 → ~now+7d, 5 → ~now+30d, 6 → `'infinity'` (pure, exact).
- `applyStrike`: increments strikes and sets the right `restricted_until` for the rung; idempotent — a takedown against an already-resolved report writes no second strike.
- `getRestriction` / `assertNotRestricted`: throws when `restricted_until` is future or `'infinity'`; passes when null or already-past.
- `requestPayout`: rejected (no row inserted) when the caller is restricted.
- `submitAppeal`: rejected when not restricted; rejected when a pending appeal already exists; inserts one row otherwise.
- `resolveAppeal`: `lift` clears the restriction and strikes; `deny` leaves the restriction intact and marks the appeal denied.

## Files touched

New:
- `supabase/migrations/2026071823XXXX_creator_strikes.sql`
- `actions/admin/restrictions.ts` (or fold into `actions/moderation.ts`) — `applyStrike`, `restrictionForStrike`, `liftRestriction`, `listAppeals`, `resolveAppeal`, `getRestriction`.
- `actions/creator/appeal.ts` — `submitAppeal` (+ a `getMyRestriction` read for the banner).
- Studio restriction banner component + admin appeals section component.
- `tests/unit/strikes.test.ts`.

Modified:
- `actions/moderation.ts` — gated report resolve + `applyStrike` call in `takedownContent`.
- `actions/content/pieces/creator/mutations.ts` — publish guards.
- `actions/monetization/payments.ts` — payout guard.
- `app/api/cron/publish/route.ts` — restricted-author revert-to-draft.
- `app/admin/moderation/*` — appeals section.
- `lib/content/{terms,privacy,docs}/data.ts` — clauses above.
- `lib/database.types.ts` — new columns + table (manual bridge; regen overwrites).
