/* eslint-disable @typescript-eslint/no-explicit-any */
"use server"
import { createAdminClient } from "@/lib/supabase/server"
import { ActionContext } from "@/lib/types/actions"
import { SupabaseClient } from "@supabase/supabase-js"

// Reader Pass is ₹199/mo. Platform keeps 15%; the remaining 85% becomes the
// reader's monthly pool budget, split among the creators they clapped for.
// Config constants so the split can be tuned without a migration.
const READER_PRICE_PAISE = 19_900
export const PLATFORM_POOL_CUT = 0.15
export const POOL_BUDGET_PAISE = Math.floor(
  READER_PRICE_PAISE * (1 - PLATFORM_POOL_CUT)
) // 16_915

/**
 * Split `budget` paise across creators proportional to their weights.
 * Integer paise only; the last creator (stable sort order) absorbs the
 * rounding remainder so the full budget is always distributed, never leaked.
 * Returns [] when there is no positive weight (caller sends budget to platform).
 */
export function distributePool(
  budget: number,
  weights: { creatorId: string; weight: number }[]
): { creatorId: string; amount: number; weight: number }[] {
  const positive = weights.filter((w) => w.weight > 0)
  const total = positive.reduce((s, w) => s + w.weight, 0)
  if (total <= 0 || budget <= 0) return []

  // Stable order: heaviest first, id as tiebreak, so remainder assignment is
  // deterministic (important for the self-check and for reproducibility).
  const sorted = [...positive].sort(
    (a, b) => b.weight - a.weight || a.creatorId.localeCompare(b.creatorId)
  )

  const out: { creatorId: string; amount: number; weight: number }[] = []
  let assigned = 0
  for (let i = 0; i < sorted.length; i++) {
    const w = sorted[i]
    const amount =
      i === sorted.length - 1
        ? budget - assigned // last absorbs remainder
        : Math.floor((budget * w.weight) / total)
    assigned += amount
    out.push({ creatorId: w.creatorId, amount, weight: w.weight })
  }
  return out
}

/**
 * Settle the reader pool for one calendar month [periodStart, periodEnd).
 * Deterministic: takes explicit ISO bounds so it is testable and re-runnable.
 *
 * For every active Reader Pass whose budget for this month is unsettled:
 *  1. atomically claim the month by advancing pool_settled_until (a re-run or
 *     concurrent run claims zero rows and does nothing),
 *  2. weight creators by the reader's clap `count` that month (self-claps
 *     excluded; deleted pieces / null authors skipped),
 *  3. credit each creator's earnings_ledger (source='reader_pool') and write
 *     the transparency rows.
 *
 * ponytail: at-most-once on a mid-settlement crash — the claim advances before
 * the credit, so a crash after claim drops that reader's month (logged loudly,
 * not double-paid). Add a reversal/retry table only if this ever bites in prod.
 */
export async function settleReaderPools(
  supabaseAdmin: SupabaseClient,
  periodStart: string,
  periodEnd: string
): Promise<{
  settled: number
  readersWithNoClaps: number
  distributedPaise: number
}> {
  const { data: candidates, error } = await supabaseAdmin
    .from("reader_subscriptions")
    .select("id, user_id, pool_settled_until, created_at")
    .in("status", ["active", "authenticated"])
    .lt("created_at", periodEnd)
    .or(`pool_settled_until.is.null,pool_settled_until.lt.${periodEnd}`)

  if (error) {
    console.error("[reader-pool] candidate fetch failed", error)
    throw new Error("Reader pool settlement failed")
  }

  let settled = 0
  let readersWithNoClaps = 0
  let distributedPaise = 0

  for (const sub of candidates ?? []) {
    // 1. Atomic claim: only the caller that flips pool_settled_until forward
    // proceeds. Guards against double-runs and concurrent crons.
    const { data: claimed } = await supabaseAdmin
      .from("reader_subscriptions")
      .update({ pool_settled_until: periodEnd })
      .eq("id", sub.id)
      .or(`pool_settled_until.is.null,pool_settled_until.lt.${periodEnd}`)
      .select("id")
      .maybeSingle()
    if (!claimed) continue
    settled++

    // 2. Weight creators by this reader's claps in the window.
    const { data: claps } = await supabaseAdmin
      .from("piece_claps")
      .select("count, piece:content_objects(author_id)")
      .eq("user_id", sub.user_id)
      .gte("created_at", periodStart)
      .lt("created_at", periodEnd)

    const weightByCreator = new Map<string, number>()
    for (const c of (claps ?? []) as any[]) {
      const authorId = c.piece?.author_id as string | undefined
      if (!authorId || authorId === sub.user_id) continue // skip null + self
      weightByCreator.set(
        authorId,
        (weightByCreator.get(authorId) ?? 0) + (c.count ?? 0)
      )
    }

    const splits = distributePool(
      POOL_BUDGET_PAISE,
      [...weightByCreator].map(([creatorId, weight]) => ({ creatorId, weight }))
    )

    if (splits.length === 0) {
      // No claps this month: budget stays with the platform. Reader still got
      // read-access value. Marker already advanced, so this won't re-run.
      readersWithNoClaps++
      continue
    }

    // 3. Credit creators + write the audit trail. Pool cut was already removed
    // at the budget level, so net == gross here.
    const ledgerRows = splits.map((s) => ({
      user_id: s.creatorId,
      source: "reader_pool",
      gross_paise: s.amount,
      net_paise: s.amount,
      status: "available",
    }))
    const distRows = splits.map((s) => ({
      reader_id: sub.user_id,
      creator_id: s.creatorId,
      period_end: periodEnd,
      amount_paise: s.amount,
      weight: s.weight,
    }))

    const { error: ledgerErr } = await supabaseAdmin
      .from("earnings_ledger")
      .insert(ledgerRows)
    if (ledgerErr) {
      // Loud: the month was claimed but credit failed. Manual reconcile needed.
      console.error(
        `[reader-pool] LEDGER CREDIT FAILED for reader ${sub.user_id} period ${periodEnd}`,
        ledgerErr
      )
      continue
    }
    await supabaseAdmin.from("reader_pool_distributions").insert(distRows)
    distributedPaise += splits.reduce((s, x) => s + x.amount, 0)
  }

  return { settled, readersWithNoClaps, distributedPaise }
}

/**
 * Reader-facing transparency: where did my most recent pool budget go?
 * Returns the latest settled period's per-creator split.
 */
export async function getMyReaderImpact() {
  const supabaseAdmin = await createAdminClient()
  const { data: _auth } = await supabaseAdmin.auth.getUser()
  const context: ActionContext = {
    user: _auth?.user,
    userId: _auth?.user?.id,
    supabase: supabaseAdmin,
  }

  const __handler = async ({ context }: { context: ActionContext }) => {
    if (!context.userId) return { periodEnd: null, total: 0, splits: [] }

    // Most recent settled period for this reader.
    const { data: latest } = await supabaseAdmin
      .from("reader_pool_distributions")
      .select("period_end")
      .eq("reader_id", context.userId)
      .order("period_end", { ascending: false })
      .limit(1)
      .maybeSingle()
    if (!latest) return { periodEnd: null, total: 0, splits: [] }

    const { data: rows } = await supabaseAdmin
      .from("reader_pool_distributions")
      .select(
        "amount_paise, creator:profiles!reader_pool_distributions_creator_id_fkey(display_name, handle)"
      )
      .eq("reader_id", context.userId)
      .eq("period_end", latest.period_end)
      .order("amount_paise", { ascending: false })

    const splits = ((rows ?? []) as any[]).map((r) => ({
      amountPaise: r.amount_paise as number,
      name: (r.creator?.display_name as string) ?? "Creator",
      handle: (r.creator?.handle as string) ?? null,
    }))
    const total = splits.reduce((s, x) => s + x.amountPaise, 0)
    return { periodEnd: latest.period_end as string, total, splits }
  }
  return await __handler({ context })
}

/**
 * Creator-facing transparency: how much did Reader Pass members send me last
 * settled period, and how many members. The other half of "both wins
 * celebrated" — the creator sees who valued them.
 */
export async function getMyCreatorPoolImpact() {
  const supabaseAdmin = await createAdminClient()
  const { data: _auth } = await supabaseAdmin.auth.getUser()
  const context: ActionContext = {
    user: _auth?.user,
    userId: _auth?.user?.id,
    supabase: supabaseAdmin,
  }

  const __handler = async ({ context }: { context: ActionContext }) => {
    if (!context.userId) return { periodEnd: null, total: 0, members: 0 }

    const { data: latest } = await supabaseAdmin
      .from("reader_pool_distributions")
      .select("period_end")
      .eq("creator_id", context.userId)
      .order("period_end", { ascending: false })
      .limit(1)
      .maybeSingle()
    if (!latest) return { periodEnd: null, total: 0, members: 0 }

    const { data: rows } = await supabaseAdmin
      .from("reader_pool_distributions")
      .select("amount_paise, reader_id")
      .eq("creator_id", context.userId)
      .eq("period_end", latest.period_end)

    const list = (rows ?? []) as { amount_paise: number; reader_id: string }[]
    const total = list.reduce((s, r) => s + r.amount_paise, 0)
    const members = new Set(list.map((r) => r.reader_id)).size
    return { periodEnd: latest.period_end as string, total, members }
  }
  return await __handler({ context })
}
