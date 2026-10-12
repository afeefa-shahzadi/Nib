# DMCA / Copyright-Grievance Takedown — Design Spec

Date: 2026-10-12
Status: draft for review
Branch: `fix/gamification-economy`

This is an engineering plan, not a legal opinion. Every legal claim is marked
**[human-legal-verify]** and must be reviewed by counsel before launch. Grounded
in the code as it exists on 2026-10-12.

---

## 1. Purpose and intent

Give rightsholders a lawful way to report infringing content on Mycelium, and
give the platform a defensible safe-harbor posture under **US DMCA §512** and the
**India IT Rules 2021** grievance mechanism. Success = a rightsholder can file a
structured notice; an admin can one-click disable the piece; the author is
notified and can file a counter-notice; and every action leaves an audit trail —
all with **zero paid dependencies**.

### Locked decisions (from brainstorm)

- **Hybrid legal standard**: US DMCA §512 notice + counter-notice *and* India
  grievance-officer intake. One intake, a `notice_type` discriminator.
- **$0 build**: reuses Supabase, existing SMTP (`lib/email.ts`), existing admin
  moderation queue, existing `creator_strikes`/restrictions, existing
  rate-limiter. The only non-free item is the optional one-time **$6 USCO
  designated-agent registration**, which is a user legal filing, not a code
  dependency.
- **Admin-gated disable**: a valid notice *queues* for a human. No auto-takedown.
  The admin one-click disables. This is deliberate abuse protection — a filed
  notice never removes content on its own.

### Scope

- **v1 target: pieces (`content_objects`) and their embedded images.** Archiving a
  piece hides its blocks and images via the existing read-path RLS, so no separate
  image takedown is needed for v1.
- **Deferred**: comments, profiles, collections. The `content_reports` table
  already carries `target_type`/`target_id`, so extending later is additive.

---

## 2. What exists today (reused, not rebuilt)

| Primitive | Location | Reused for |
|---|---|---|
| `takedownContent({reportId?, contentObjectId, action})` | `actions/moderation.ts:71` | Disable = flip piece to `archived` |
| `restoreContent({contentObjectId})` | `actions/moderation.ts:239` | Restore after counter-notice |
| `moderation_actions` audit table | `actions/moderation.ts:113` | New `dmca_*` action rows |
| `requireAdmin()` | `actions/moderation.ts:11` | Gate all admin DMCA actions |
| `applyStrike()` | `lib/restrictions.ts` | Repeat-infringer termination |
| `content_status` enum (`archived`/`deleted`/`published`) | `supabase/schema.sql:101` | No new content state needed |
| read-path RLS hides non-`published` | `supabase/schema.sql:3064` | Disabled piece disappears automatically |
| `checkRateLimit(bucket, id, limit, windowSeconds)` | `lib/rate-limit.server.ts:8` | Throttle public notice intake |
| `sendEmail(to, subject, html)` | `lib/email.ts:46` | Author + complainant notifications |
| admin moderation queue page | `app/admin/moderation/` | Add a DMCA section |

**No change to `content_objects`.** Disable = `status='archived'` (reversible),
restore = `status='published'`, both through the existing moderation actions.

---

## 3. Data model

Two new tables. Both are **evidence** — rows are never hard-deleted.

### 3.1 `dmca_notices`

The inbound §512 / grievance notice.

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | |
| `created_at` | timestamptz default now() | |
| `notice_type` | text check (`dmca`,`grievance`) | US §512 vs India IT Rules intake |
| `target_content_object_id` | uuid fk → content_objects(id) | the piece complained about |
| `complainant_name` | text not null | |
| `complainant_email` | text not null | |
| `complainant_address` | text not null | §512(c)(3)(A) requires a physical/contact address |
| `complainant_role` | text check (`owner`,`agent`) | owner vs authorized agent |
| `work_identification` | text not null | the copyrighted work claimed |
| `infringing_urls` | text[] not null | URLs/locations on Mycelium |
| `good_faith_statement` | boolean not null | §512(c)(3)(A)(v) good-faith belief |
| `accuracy_statement` | boolean not null | §512(c)(3)(A)(vi) accuracy + perjury + authority |
| `signature` | text not null | typed signature (electronic) |
| `status` | text check (`received`,`actioned`,`rejected`,`withdrawn`) default `received` | |
| `admin_note` | text | reviewer note |
| `actioned_by` | uuid fk → auth.users | admin who disabled/rejected |
| `actioned_at` | timestamptz | |

RLS: **insert = anyone** (public intake, like `content_reports`). **No public
SELECT** — admins read via service-role client (same pattern as `listReports`).

### 3.2 `dmca_counter_notices`

The author's §512(g) counter-notice.

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | |
| `created_at` | timestamptz default now() | |
| `notice_id` | uuid fk → dmca_notices(id) not null | the notice being countered |
| `author_id` | uuid fk → profiles(id) not null | must own the disabled piece |
| `statement` | text not null | counter-statement |
| `consent_jurisdiction` | boolean not null | §512(g)(3)(D) consent to jurisdiction |
| `good_faith` | boolean not null | §512(g)(3)(C) good-faith + perjury |
| `signature` | text not null | |
| `contact` | text not null | name/address/phone for forwarding to complainant |
| `restore_eligible_at` | timestamptz not null | created_at + 10 business days **[human-legal-verify: 10–14 business days]** |
| `status` | text check (`received`,`forwarded`,`restored`,`rejected`) default `received` | |
| `restored_at` | timestamptz | |

RLS: insert = authenticated author who owns the piece; admin reads via
service-role.

**Migration**: one SQL file, created via
`cat file.sql | docker exec -i supabase_db_mycelium-next psql -U postgres -d postgres`
locally, then pushed. Follows existing migration naming
(`20261012NNNNNN_dmca.sql`).

---

## 4. Server actions (`actions/dmca.ts`)

### Public (unauthenticated allowed)

- **`fileDmcaNotice(input)`** — validates ALL required §512 fields are present and
  both sworn booleans are `true`; rejects otherwise. Rate-limited via
  `checkRateLimit("dmca_notice", ip-or-email, N, window)`. Honeypot field on the
  form (bot trap). Inserts `dmca_notices` with `status='received'`.
  **Does not disable anything.** Returns a reference id.

### Admin (`requireAdmin()`-gated)

- **`listDmcaNotices(status?)`** — service-role read, joined to target piece +
  author handle (mirrors `listReports`).
- **`actionDmcaNotice({ id, decision: "disable" | "reject", note? })`** —
  - `disable`: call the existing takedown path to set the piece `archived`, write a
    `moderation_actions` row (`action: "dmca_disable"`), set notice
    `status='actioned'`, email the author (counter-notice link) via `sendEmail`,
    and apply a repeat-infringer strike through `applyStrike` on the author's Nth
    actioned notice **[human-legal-verify: strike threshold]**.
  - `reject`: set `status='rejected'` + `admin_note`. No content change.
- **`restoreFromCounterNotice({ counterNoticeId })`** — admin, only valid once
  `now >= restore_eligible_at`; calls `restoreContent`, sets counter-notice
  `status='restored'` + `restored_at`, writes `moderation_actions`
  (`action: "dmca_restore"`).

### Authenticated author

- **`fileCounterNotice(input)`** — caller must own the piece tied to the notice and
  the piece must currently be `archived` by a DMCA action. Validates required
  fields + booleans. Computes `restore_eligible_at` (business-day math, unit
  tested). Inserts `dmca_counter_notices`. Emails the complainant the forwarded
  counter-notice (§512(g)(2) requires forwarding) and sets `status='forwarded'`.

New `moderation_actions` action strings: `dmca_disable`, `dmca_restore`. (The
column is free text today; no enum migration needed.)

---

## 5. Public surfaces

- **`/dmca`** (new, public) — designated-agent contact block + the notice form
  (all §512 fields, two mandatory sworn-statement checkboxes, honeypot). Posts to
  `fileDmcaNotice`.
- **India grievance** — same page with `notice_type='grievance'`, or a sibling
  `/legal/grievance` page listing the named India grievance officer + duties.
  Routes into the same `dmca_notices` table and the same admin queue.
- **Counter-notice** — surfaced in the author's dashboard for a DMCA-disabled
  piece, and/or `/dmca/counter/[noticeId]` (auth-gated, ownership-checked). Posts
  to `fileCounterNotice`.
- **Reader page for a disabled piece** — shows "Removed following a copyright
  claim." To the piece's author (only), a counter-notice CTA.
- **Admin queue** — a DMCA section in `app/admin/moderation/` listing notices
  (`received` first) with one-click Disable / Reject, and a counter-notice list
  showing "eligible to restore on `<date>`" with a Restore button enabled only
  after that date.

### Config (not secrets)

`lib/legal/contacts.ts` — a plain constants module the user fills: designated-agent
name/email/address, India grievance-officer name/email/address. Ships with
`[human-legal-verify]` placeholders. Rendered on `/dmca` and `/legal/grievance`.

---

## 6. $0 / no-cron constraint

No scheduler. The §512(g) restore clock is **not** auto-fired: the admin queue
surfaces each counter-notice's `restore_eligible_at`, and a human clicks Restore on
or after that date. This keeps the build dependency-free and also keeps a human in
the loop for the "unless the complainant files suit" §512(g)(2)(C) carve-out
(the admin withholds restore if notified of a lawsuit). Automate later only if
notice volume demands it.

All other pieces reuse already-installed infrastructure. **Net new runtime
dependencies: zero.**

---

## 7. Abuse protection

- Admin-gated disable (no filed notice ever auto-removes content).
- Public intake rate-limited (`checkRateLimit`) + honeypot field + mandatory
  perjury/good-faith checkboxes (legal deterrent + required for validity).
- Notices and counter-notices retained as evidence (never hard-deleted).
- No CAPTCHA (paid/unsolvable by policy); rate-limit + honeypot are the free
  defense.

---

## 8. Error handling

- Validation failures return a field-level error object; nothing is inserted.
- `fileCounterNotice` ownership/eligibility failures return a safe generic error;
  details logged server-side only (existing `console.error("[server]", …)`
  pattern).
- `restoreFromCounterNotice` before `restore_eligible_at` is rejected.
- Email send failures (`sendEmail` returns `{ok:false}`) are logged but do not roll
  back the DB action (the disable/restore already happened; the queue reflects
  truth). `ponytail:` not transactional — matches existing `takedownContent`
  posture; wrap in an RPC only if audit/email atomicity ever matters.

---

## 9. Testing

- **Unit** (`tests/unit/`): notice-field validation (missing field / false sworn
  boolean rejects); business-day `restore_eligible_at` computation (the one piece
  of non-trivial logic — weekends/offset).
- **Authz**: `actionDmcaNotice` / `restoreFromCounterNotice` reject non-admins;
  `fileCounterNotice` rejects a non-owner.
- No new framework; follows the existing `tests/unit/*.test.ts` layout.

---

## 10. Legal caveats carried to implementation — [human-legal-verify]

- Exact §512(c)(3) required-element wording and §512(g) counter-notice wording.
- Restore window (10 vs 14 business days) and the suit-filed carve-out handling.
- India IT Rules grievance-officer duties, acknowledgement/resolution windows.
- Repeat-infringer strike threshold and termination policy (§512(i)).
- Whether the $6 USCO designated-agent registration is filed (user action; a real
  §512 safe harbor requires a registered agent).
- ToS/policy copy must not overstate compliance until counsel signs off.

---

## 11. Build surface summary

- 1 migration (`dmca_notices`, `dmca_counter_notices` + RLS).
- 1 server-action file (`actions/dmca.ts`).
- 1 config module (`lib/legal/contacts.ts`).
- Public pages: `/dmca` (+ grievance view), author counter-notice form.
- Admin queue: a DMCA section reusing the existing moderation page.
- Tests: validation + restore-clock + authz.

Everything else reuses existing primitives. No new runtime dependency.
