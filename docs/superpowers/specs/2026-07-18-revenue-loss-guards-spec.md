# Revenue loss guards — build spec

Date: 2026-07-18
Status: proposed
Scope: stop money leaking out of the payout rail. NOT new revenue — plugging holes.

## TL;DR — what's already done vs. what to build

| Guard | State | Action |
|---|---|---|
| Reconciliation alert (Razorpay truth vs ledger) | **Built** — `lib/reconcile.ts` + `app/api/cron/reconcile` | none |
| Pool-sum = budget (no leak/overpay) | **Built** — `distributePool` last-creator-absorbs-remainder | add 1 runtime `assert` |
| **Payout hold period + chargeback clawback** | **Missing** | build (Guard A + B) |
| **TDS 1% withholding at payout** (Sec 194-O) | **Missing** | build (Guard C) |
| GST 18% on platform fee | accounting, not code | note for CA (Guard D) |
| Micro-txn fee floor | partial (`MIN_PAYOUT_PAISE`, ₹1000 sponsor min) | 1-line tip floor (Guard E) |

Two real builds: **A+B (hold + clawback)** and **C (TDS)**. Rest is asserts + a min-amount constant + a CA note. Do NOT rebuild reconcile.

All balance math already funnels through ONE function — `computeWithdrawableBalancePaise` in `actions/monetization/payments.ts`. Every guard hooks there or into the webhook. That chokepoint is why this is a small diff.

---

## Guard A — Payout hold period (chargeback window)

**Problem (example).** Reader buys a ₹1,000 piece with a stolen card. `settlePaidPurchase` credits the creator `net_paise` immediately, status `available`. Creator withdraws ₹900 in the next payout run. Two weeks later the cardholder disputes; Razorpay claws back ₹1,000 from *you*. Creator is gone with the cash. You eat ₹1,000 + dispute fee.

**Fix.** Sale earnings aren't withdrawable until they age past the dispute window (7 days). Money still *shows* as lifetime earnings — just not `available` yet.

**Where.** `computeWithdrawableBalancePaise` — the one chokepoint. Split ledger/tips into *matured* (older than hold) and *held*.

Example — before:
```ts
const lifetimeNet =
  (tipsIn ?? []).reduce((s, r) => s + (r.net_paise || 0), 0) +
  (ledger ?? []).reduce((s, r) => s + (r.net_paise || 0), 0)
// availablePaise = lifetimeNet - reservedPaise
```

Example — after (add `created_at` to both selects, then):
```ts
const HOLD_MS = 7 * 24 * 3600_000
const cutoff = Date.now() - HOLD_MS

const matured = (rows) =>
  rows.reduce((s, r) => s + (new Date(r.created_at).getTime() <= cutoff ? (r.net_paise || 0) : 0), 0)
const held = (rows) =>
  rows.reduce((s, r) => s + (new Date(r.created_at).getTime() > cutoff ? (r.net_paise || 0) : 0), 0)

const maturedNet = matured(tipsIn) + matured(ledger)   // withdrawable
const heldPaise  = held(tipsIn) + held(ledger)          // still cooling
const lifetimeNet = maturedNet + heldPaise

return {
  lifetimeNet,
  heldPaise,                                    // surface in getMyEarnings for the UI
  reservedPaise,
  availablePaise: maturedNet - reservedPaise,   // <-- only matured money can leave
  hasOpenRequest,
}
```

Note: negative rows (`studio_credit` debit, and Guard B clawback) are dated too — a debit matures on its own date, which is correct: a clawback written today immediately reduces `held`, and once matured reduces `available`. No special-casing.

UI (example): earnings page shows "₹X available · ₹Y clearing (available in N days)". One extra line, reads off `heldPaise`.

Self-check: a ledger row created now contributes to `heldPaise`, 0 to `availablePaise`; the same row backdated 8 days flips entirely to `available`. One `assert` in the existing `payments.test.ts`.

`ponytail:` 7-day flat hold, not per-method (UPI disputes differ from cards). Flat is the lazy correct default; tune the constant if dispute data says so.

---

## Guard B — Chargeback / refund clawback (the other half of A)

**Problem (example).** Same dispute fires, but now the Razorpay webhook sends `payment.dispute.created` / `refund.processed`. Today nothing listens — the ledger still shows the creator earned ₹900 net. Balance is a lie.

**Fix.** Webhook writes a *negative* `earnings_ledger` row reversing the original net. Balance self-corrects through the same chokepoint. If it drives `availablePaise` negative (already withdrawn), alert ops — that's a recovery case, not an auto-action.

**Where.** `app/api/webhooks/razorpay/route.ts` — add dispute/refund cases next to the existing capture handling.

Example:
```ts
// razorpay webhook, new event branch
if (event === "refund.processed" || event === "payment.dispute.created") {
  const orderId = payload.payment?.entity?.order_id
  const { data: purchase } = await supabaseAdmin
    .from("purchases")
    .select("author_id, net_paise, status, razorpay_order_id")
    .eq("razorpay_order_id", orderId)
    .maybeSingle()
  if (!purchase?.author_id) return ok()   // not a creator sale; ignore

  // Idempotent: one reversal per order. Gated on a marker so a replayed
  // webhook can't double-reverse.
  const { data: reversed } = await supabaseAdmin
    .from("purchases")
    .update({ status: "reversed" })
    .eq("razorpay_order_id", orderId)
    .neq("status", "reversed")
    .select("id")
    .maybeSingle()
  if (!reversed) return ok()              // already reversed

  await supabaseAdmin.from("earnings_ledger").insert({
    user_id: purchase.author_id,
    source: "chargeback",
    gross_paise: -purchase.net_paise,      // reverse what we credited
    net_paise: -purchase.net_paise,
    status: "available",
  })

  const { availablePaise } = await computeWithdrawableBalancePaise(supabaseAdmin, purchase.author_id)
  if (availablePaise < 0)
    await alertOps(`[chargeback] creator ${purchase.author_id} balance negative ₹${availablePaise/100} after reversal — funds already withdrawn, manual recovery`, { orderId })
  return ok()
}
```

Guard A shrinks how often this hurts (most disputes fire inside the 7-day hold, before withdrawal). Guard B catches the ones that slip past. They're a pair — A alone leaves post-hold disputes unhandled, B alone lets fast withdrawers escape.

Self-check: reversal row makes `lifetimeNet` drop by exactly the credited net; second identical webhook is a no-op (gated `neq("status","reversed")`).

`ponytail:` reversal is a negative ledger row, not a `purchases` delete — keeps the audit trail and reuses the existing balance math. No new table.

---

## Guard C — TDS 1% withholding at payout (Sec 194-O)

**Problem (example).** As the e-commerce operator you're required to deduct **1% TDS** on the gross amount credited to a resident creator and deposit it with the govt. Creator requests ₹10,000 payout; you send ₹10,000; at year end you owe ₹100/creator-payout in TDS you never withheld — plus interest + penalty. Silent liability that compounds.

**Fix.** At settlement, withhold 1%, pay the creator the rest, record the withheld amount for the quarterly TDS return.

**Where.** `settlePayout` in `actions/admin/payouts.ts` (the state machine already there).

Example — record the split when marking `paid`:
```ts
const TDS_RATE = 0.01
// ... inside settlePayout, status === "paid" branch
const tds = Math.round(row.amount_paise * TDS_RATE)
const netToCreator = row.amount_paise - tds

await supabaseAdmin.from("tds_withholdings").insert({
  user_id: row.user_id,
  payout_id: id,
  gross_paise: row.amount_paise,
  tds_paise: tds,
  net_paise: netToCreator,
  quarter: fyQuarter(new Date()),   // e.g. "2026-Q2"; pure helper
})
// The reference/UTR the admin enters is now for `netToCreator`, not gross —
// the payout email should quote net + "₹X.XX withheld as TDS".
```

Minimal table (example migration):
```sql
create table tds_withholdings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id),
  payout_id uuid not null references payout_requests(id),
  gross_paise int not null,
  tds_paise int not null,
  net_paise int not null,
  quarter text not null,
  created_at timestamptz default now()
);
create index tds_withholdings_quarter_idx on tds_withholdings(quarter);
```

The admin payout UI shows gross / TDS / net so the operator disburses the *net* out-of-band. Quarterly, export `sum(tds_paise) group by quarter` for the Form 26Q filing.

`ponytail:` flat 1%, no PAN-missing 5% branch, no threshold exemption (194-O has a ₹5L/yr small-seller floor). Start withholding on everyone — over-withholding is refundable to the creator and legally safe; under-withholding is your penalty. Add the PAN/threshold logic only when a CA says the floor matters for your volume. **This is the one guard that needs CA sign-off before switching on** — rate and applicability are entity-specific.

---

## Guard D — GST on platform fee (note, not code)

Your take (the 10%/20%/15% cut in `calculateAuthorNetPaise`) is a taxable service → **18% GST** liability on the *fee*, not the gross. Not collected = you absorb it out of margin. This is an invoicing/registration item for your CA once you cross ₹20L fee revenue — flagged here so it's not a year-end surprise. No code today beyond eventually itemising GST on the fee in receipts.

## Guard E — Micro-txn fee floor (1 line)

Tip of ₹5: Razorpay's per-txn fee (~2% + GST, min ~₹2–3) can exceed your 10% cut → you clear the payment at a loss. Payout side is already floored (`MIN_PAYOUT_PAISE = ₹400`). Add the same on the tip/purchase entry:

```ts
const MIN_TIP_PAISE = 2_000  // ₹20 — below this the gateway fee eats the platform cut
if (data.amountPaise < MIN_TIP_PAISE) throw new Error("Minimum tip is ₹20")
```

`ponytail:` one constant + one guard at order creation. No config table for a number that changes once a year.

---

## The invariant already holding (add one assert)

`distributePool` guarantees `sum(splits) === budget` by construction (last creator absorbs the remainder). Make it load-bearing with a runtime check so a future refactor can't silently start leaking pool money:

```ts
// end of distributePool, before return
const sum = out.reduce((s, x) => s + x.amount, 0)
if (out.length && sum !== budget)
  throw new Error(`pool split leak: ${sum} !== ${budget}`)  // never fires today; guards future edits
```

Cheap insurance on pass-through money. No behaviour change.

---

## Structural note (the real fix, out of scope for this spec)

All of the above are patches on a rail where **you custody creator funds** (money lands in your Razorpay account, you disburse manually). Migrating to **Razorpay Route** (split-settlement — Razorpay holds + splits, you never touch creator money) removes Guard A/B almost entirely (Razorpay owns the dispute liability on the split) and reduces the PA-license exposure. That's a rail migration, not a guard — separate spec. Build these guards now for the current rail; plan Route for scale.

## Build order

1. Guard A + B together (hold + clawback) — one PR, they're a pair. Biggest actual loss vector.
2. Guard E + the `distributePool` assert — trivial, same PR or a chore commit.
3. Guard C (TDS) — separate PR, **gated on CA confirmation** of rate/applicability.
4. Guard D — hand to CA, no build.
