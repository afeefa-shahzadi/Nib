// Internal quest helpers — called from other *.functions.ts handlers.
// Never imported on the client (filename ends in .server.ts).
//
// These take an already-verified userId and do no auth, so they use the TRUE
// service-role client. createAdminClient is NOT service-role inside a logged-in
// request — it forwards the user's cookies, so PostgREST runs as the
// `authenticated` role. insight_points/daily_quests have no INSERT policy for
// that role (writes are system-only), so awarding via createAdminClient was
// silently RLS-denied and no IP was ever granted to real users. See server.ts.
import { createServiceRoleClient } from "@/lib/supabase/server"

// Rebalanced so a dedicated reader+author can clear the ₹400 payout floor
// in roughly 2–3 months of daily activity (≈58 IP/day max ≈ ₹5.8/day).
// Funded by Studio subs, the 10% Free-tier fee on tips/boosts/sponsorships,
// and the Boost pool — quests are a small slice of that, not the whole pie.
export const QUEST_POINTS = {
  // Reader quests — max 25 IP/day (≈ ₹2.5)
  read_3: 8,
  annotate_1: 10,
  clap_5: 4,
  follow_1: 3,
  // Author quests — max 33 IP/day (≈ ₹3.3)
  publish_1: 20,
  reply_1: 8,
  boost_1: 5,
} as const

export type QuestKey = keyof typeof QUEST_POINTS

export const READER_QUESTS: QuestKey[] = [
  "read_3",
  "annotate_1",
  "clap_5",
  "follow_1",
]
export const AUTHOR_QUESTS: QuestKey[] = ["publish_1", "reply_1", "boost_1"]

function startOfTodayISO() {
  const t = new Date()
  t.setHours(0, 0, 0, 0)
  return t.toISOString()
}

/** Idempotently award one quest for today. Safe to call from any handler. */
export async function tickQuest(userId: string, key: QuestKey) {
  try {
    const supabase = await createServiceRoleClient()
    const today = startOfTodayISO()
    const { data: existing } = await supabase
      .from("daily_quests")
      .select("id")
      .eq("user_id", userId)
      .eq("quest_key", key)
      .gte("completed_at", today)
      .maybeSingle()
    if (existing) return { already: true, points: 0 }
    const points = QUEST_POINTS[key]
    await supabase.from("daily_quests").insert({
      // quest_type is a legacy NOT-NULL column the code otherwise ignores in
      // favour of quest_key; set it to the same value so the completion row
      // actually persists (without it the insert 400s and the quest is never
      // recorded, so its daily cap never applies and IP can be re-awarded).
      quest_type: key,
      user_id: userId,
      quest_key: key,
      points_awarded: points,
    })
    await supabase.from("insight_points").insert({
      user_id: userId,
      points,
      reason: "daily_quest",
    })
    return { already: false, points }
  } catch (e) {
    console.error("[tickQuest]", key, e)
    return { already: false, points: 0 }
  }
}

/** Returns the per-quest progress counts for today (for UI display). */
export async function getQuestProgress(userId: string) {
  const supabase = await createServiceRoleClient()
  const today = startOfTodayISO()
  const [reads, claps, follows, annots, publishes, todaysAnnotations, boosts] =
    await Promise.all([
      supabase
        .from("telemetry_events")
        .select("piece_id")
        .eq("viewer_id", userId)
        .eq("event", "view")
        .gte("created_at", today),
      supabase
        .from("piece_claps")
        .select("piece_id")
        .eq("user_id", userId)
        .gte("updated_at", today),
      supabase
        .from("follows")
        .select("id")
        .eq("follower_id", userId)
        .gte("created_at", today),
      supabase
        .from("block_annotations")
        .select("id")
        .eq("user_id", userId)
        .gte("created_at", today),
      supabase
        .from("content_objects")
        .select("id")
        .eq("author_id", userId)
        .eq("status", "published")
        .gte("published_at", today),
      supabase
        .from("block_annotations")
        .select("content_object_id")
        .eq("user_id", userId)
        .gte("created_at", today),
      supabase
        .from("boosts")
        .select("id")
        .eq("author_id", userId)
        .eq("status", "active")
        .gte("created_at", today),
    ])
  const distinctReads = new Set((reads.data ?? []).map((r) => r.piece_id)).size
  const distinctClaps = new Set((claps.data ?? []).map((r) => r.piece_id)).size
  // reply_1: annotations the user made today on their own pieces
  const annotPieceIds = Array.from(
    new Set((todaysAnnotations.data ?? []).map((r) => r.content_object_id))
  )
  let replyOwn = 0
  if (annotPieceIds.length) {
    const { data: ownPieces } = await supabase
      .from("content_objects")
      .select("id")
      .eq("author_id", userId)
      .in("id", annotPieceIds)
    const ownSet = new Set((ownPieces ?? []).map((p) => p.id))
    replyOwn = (todaysAnnotations.data ?? []).filter((r) =>
      ownSet.has(r.content_object_id)
    ).length
  }
  return {
    read_3: { current: Math.min(distinctReads, 3), target: 3 },
    annotate_1: { current: Math.min((annots.data ?? []).length, 1), target: 1 },
    clap_5: { current: Math.min(distinctClaps, 5), target: 5 },
    follow_1: { current: Math.min((follows.data ?? []).length, 1), target: 1 },
    publish_1: {
      current: Math.min((publishes.data ?? []).length, 1),
      target: 1,
    },
    reply_1: { current: Math.min(replyOwn, 1), target: 1 },
    boost_1: { current: Math.min((boosts.data ?? []).length, 1), target: 1 },
  }
}

/** Check threshold quests and tick if reached. Cheap; call inline from handlers. */
export async function checkClapThreshold(userId: string) {
  const supabase = await createServiceRoleClient()
  const today = startOfTodayISO()
  const { data } = await supabase
    .from("piece_claps")
    .select("piece_id")
    .eq("user_id", userId)
    .gte("updated_at", today)
  const distinct = new Set((data ?? []).map((r) => r.piece_id)).size
  if (distinct >= 5) await tickQuest(userId, "clap_5")
}

/**
 * Bump a lifetime user_stats counter. These feed the "Avid Reader" (pieces_read)
 * and "Valued Creator" (tips_received) quest ladders, which had no writer before.
 */
export async function bumpUserStat(
  userId: string,
  stat: "pieces_read" | "tips_received",
  delta = 1
) {
  // ponytail: read-modify-write, not atomic. Fine for a per-user counter bumped
  // by that user's own low-concurrency actions (own full-reads; tip settlement
  // is already gated to run once). Upgrade to a SQL increment RPC if it contends.
  const supabase = await createServiceRoleClient()
  await supabase
    .from("user_stats")
    .upsert({ user_id: userId }, { onConflict: "user_id", ignoreDuplicates: true })
  const { data } = await supabase
    .from("user_stats")
    .select("pieces_read, tips_received")
    .eq("user_id", userId)
    .maybeSingle()
  const cur = (data?.[stat] as number | null) ?? 0
  await supabase
    .from("user_stats")
    .update({ [stat]: cur + delta, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
}

export async function checkReadThreshold(viewerId: string) {
  const supabase = await createServiceRoleClient()
  const today = startOfTodayISO()
  const { data } = await supabase
    .from("telemetry_events")
    .select("piece_id")
    .eq("viewer_id", viewerId)
    .eq("event", "view")
    .gte("created_at", today)
  const distinct = new Set((data ?? []).map((r) => r.piece_id)).size
  if (distinct >= 3) await tickQuest(viewerId, "read_3")
}
