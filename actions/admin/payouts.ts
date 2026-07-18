"use server"

import { createAdminClient, createServiceRoleClient } from "@/lib/supabase/server"
import { sendEmail } from "@/lib/email/mailer"
import {
  tdsOnPayoutPaise,
  gstFromInclusiveFeePaise,
  indianFyQuarter,
  fyQuarterBounds,
} from "@/lib/tax"

// ponytail: requireAdmin is duplicated from actions/moderation.ts. Extract to a
// shared lib only when a third admin domain needs it — two copies of a ~15-line
// guard isn't worth a refactor yet.
// Identity comes from the cookie-aware client; the role check and all admin work
// run on a true service-role client, since createAdminClient forwards the user
// JWT and is bound by RLS/grants (which would empty the payout queue / block writes).
async function requireAdmin() {
  const auth = await createAdminClient()
  const { data: authData } = await auth.auth.getUser()
  const userId = authData?.user?.id
  if (!userId) throw new Error("Unauthorized")

  const supabaseAdmin = await createServiceRoleClient()
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
  if (error || !(data ?? []).some((r: { role: string }) => r.role === "admin")) {
    throw new Error("Unauthorized")
  }
  return { supabaseAdmin, userId }
}

export type PendingPayout = {
  id: string
  user_id: string | null
  amount_paise: number | null
  destination: string | null
  status: string
  created_at: string | null
  handle: string | null
}

// Open payouts (requested / processing) for the admin to pay out-of-band.
export async function listPendingPayouts(): Promise<PendingPayout[]> {
  const { supabaseAdmin } = await requireAdmin()

  const { data: rows, error } = await supabaseAdmin
    .from("payout_requests")
    .select("id, user_id, amount_paise, destination, status, created_at")
    .in("status", ["requested", "processing"])
    .order("created_at", { ascending: true })
  if (error) {
    console.error("[server] listPendingPayouts failed:", error)
    throw new Error("Request failed. Please try again.")
  }

  const userIds = [
    ...new Set((rows ?? []).map((r) => r.user_id).filter(Boolean)),
  ] as string[]
  const handleById = new Map<string, string | null>()
  if (userIds.length) {
    const { data: profiles } = await supabaseAdmin
      .from("profiles")
      .select("id, handle")
      .in("id", userIds)
    for (const p of profiles ?? []) handleById.set(p.id, p.handle)
  }

  return (rows ?? []).map((r) => ({
    ...r,
    handle: r.user_id ? (handleById.get(r.user_id) ?? null) : null,
  }))
}

// Record the outcome of a manual payout. This is the whole state machine:
// requested/processing -> paid | failed. On 'failed' the reserved funds return to
// the creator's available balance automatically (computeWithdrawableBalancePaise
// excludes failed rows) — no ledger write here.
//
// ponytail: manual settle. To automate, swap the body for a RazorpayX
// /v1/payouts call and let its webhook drive paid/failed — the state machine and
// admin surface stay the same.
export async function settlePayout(args: {
  data: {
    id: string
    status: "paid" | "failed"
    reference?: string
    failureReason?: string
  }
}) {
  const { supabaseAdmin, userId } = await requireAdmin()
  const { id, status, reference, failureReason } = args.data
  if (status !== "paid" && status !== "failed")
    throw new Error("Invalid status")
  if (status === "paid" && !reference?.trim())
    throw new Error("A payment reference (UTR / txn id) is required to mark a payout paid.")

  // Gated transition: only an open row can be settled, so a double-submit can't
  // re-settle or flip an already-paid payout. Same idempotency shape as
  // settlePaidPurchase's created->paid guard.
  const { data: row, error } = await supabaseAdmin
    .from("payout_requests")
    .update({
      status,
      reference: status === "paid" ? reference!.trim() : null,
      failure_reason: status === "failed" ? failureReason?.trim() || null : null,
      processed_by: userId,
      processed_at: new Date().toISOString(),
    })
    .eq("id", id)
    .in("status", ["requested", "processing"])
    .select("user_id, amount_paise, status")
    .maybeSingle()
  if (error) {
    console.error("[server] settlePayout failed:", error)
    throw new Error("Settle failed. Please try again.")
  }
  if (!row) throw new Error("Payout not found or already settled.")

  // Guard C — TDS (Sec 194-O): on a paid payout, withhold 1% of the gross the
  // creator requested and record it for the quarterly return. The admin
  // disburses the NET out-of-band; the withheld amount is owed to the govt
  // against the creator's PAN (they reclaim it in their ITR). Balance math is
  // untouched — the full gross still leaves the creator's available balance.
  const gross = row.amount_paise ?? 0
  const tds = status === "paid" ? tdsOnPayoutPaise(gross) : 0
  const netToCreator = gross - tds
  if (status === "paid" && tds > 0) {
    // Unique index on payout_id makes this idempotent under a settle replay.
    const { error: tdsErr } = await supabaseAdmin.from("tds_withholdings").insert({
      user_id: row.user_id,
      payout_id: id,
      gross_paise: gross,
      tds_paise: tds,
      net_paise: netToCreator,
      quarter: indianFyQuarter(new Date()),
    })
    if (tdsErr && tdsErr.code !== "23505")
      console.error("[server] TDS record failed (payout already settled):", tdsErr)
  }

  // Best-effort creator notification. Never block or fail settlement on email.
  try {
    const { data: u } = await supabaseAdmin.auth.admin.getUserById(
      row.user_id as string
    )
    const email = u?.user?.email
    if (email) {
      const inr = (p: number) => `₹${(p / 100).toLocaleString("en-IN")}`
      const [subject, html] =
        status === "paid"
          ? [
              `Your ${inr(netToCreator)} payout is on its way`,
              `<p>Your payout of <strong>${inr(netToCreator)}</strong> has been sent.</p>` +
                `<p>${inr(gross)} gross, less <strong>${inr(tds)}</strong> withheld as 1% TDS (Sec 194-O) — claim it as a TDS credit in your return.</p>` +
                `<p>Reference: ${reference!.trim()}</p>`,
            ]
          : [
              `Your ${inr(gross)} payout couldn't be processed`,
              `<p>Your payout of <strong>${inr(gross)}</strong> was not processed; the amount is back in your available balance.</p>${
                failureReason?.trim() ? `<p>Reason: ${failureReason.trim()}</p>` : ""
              }`,
            ]
      await sendEmail(email, subject, html)
    }
  } catch (e) {
    console.error("[server] payout notify failed (non-blocking):", e)
  }

  return { success: true }
}

// Guard D — GST/TDS liability report for the CA. Read-only: sums the platform
// fee taken over a period, the GST contained in it (fee treated as inclusive),
// and the TDS withheld. Defaults to the current Indian FY quarter.
//
// ponytail: fee is derived as gross-net on earnings_ledger + tips, which
// captures purchase/sponsorship/tip fees. The Reader-Pass pool's 15% cut is
// taken at the budget level and never lands as a gross/net pair in the ledger,
// so it is NOT in this figure — noted so the CA adds it from pool volume.
export async function getTaxSummary(args?: {
  data?: { fromISO?: string; toISO?: string }
}) {
  const { supabaseAdmin } = await requireAdmin()
  const bounds = fyQuarterBounds(new Date())
  const fromISO = args?.data?.fromISO ?? bounds.startISO
  const toISO = args?.data?.toISO ?? bounds.endISO

  const [{ data: ledger }, { data: tips }, { data: tds }] = await Promise.all([
    supabaseAdmin
      .from("earnings_ledger")
      .select("gross_paise, net_paise")
      .gte("created_at", fromISO)
      .lt("created_at", toISO),
    supabaseAdmin
      .from("tips")
      .select("amount_paise, net_paise")
      .eq("status", "paid")
      .gte("created_at", fromISO)
      .lt("created_at", toISO),
    supabaseAdmin
      .from("tds_withholdings")
      .select("tds_paise")
      .gte("created_at", fromISO)
      .lt("created_at", toISO),
  ])

  // Fee = gross - net, only where positive (skips the studio_credit debit and
  // chargeback reversal rows, whose gross==net==negative give a 0 fee anyway).
  let feePaise = 0
  for (const r of (ledger ?? []) as { gross_paise: number; net_paise: number }[])
    feePaise += Math.max(0, r.gross_paise - r.net_paise)
  for (const t of (tips ?? []) as { amount_paise: number; net_paise: number }[])
    feePaise += Math.max(0, t.amount_paise - t.net_paise)

  const tdsWithheldPaise = ((tds ?? []) as { tds_paise: number }[]).reduce(
    (s, r) => s + r.tds_paise,
    0
  )

  return {
    fromISO,
    toISO,
    quarter: indianFyQuarter(new Date(fromISO)),
    feePaise,
    gstOnFeePaise: gstFromInclusiveFeePaise(feePaise),
    tdsWithheldPaise,
  }
}
