// Internal quest helpers — called from other *.functions.ts handlers.
// Never imported on the client (filename ends in .server.ts).
import { createAdminClient } from "@/lib/supabase/server"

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
    const today = startOfTodayISO()
    const { data: existing } = await (await createAdminClient())
      .from("daily_quests")
      .select("id")
      .eq("user_id", userId)
      .eq("quest_key", key)
      .gte("completed_at", today)
      .maybeSingle()
    if (existing) return { already: true, points: 0 }
    const points = QUEST_POINTS[key]
    await (await createAdminClient()).from("daily_quests").insert({
      user_id: userId,
      quest_key: key,
      points_awarded: points,
    })
    await (await createAdminClient()).from("insight_points").insert({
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
  const today = startOfTodayISO()
  const [reads, claps, follows, annots, publishes, todaysAnnotations, boosts] =
    await Promise.all([
      (await createAdminClient())
        .from("telemetry_events")
        .select("piece_id")
        .eq("viewer_id", userId)
        .eq("event", "view")
        .gte("created_at", today),
      (await createAdminClient())
        .from("piece_claps")
        .select("piece_id")
        .eq("user_id", userId)
        .gte("updated_at", today),
      (await createAdminClient())
        .from("follows")
        .select("id")
        .eq("follower_id", userId)
        .gte("created_at", today),
      (await createAdminClient())
        .from("block_annotations")
        .select("id")
        .eq("user_id", userId)
        .gte("created_at", today),
      (await createAdminClient())
        .from("content_objects")
        .select("id")
        .eq("author_id", userId)
        .eq("status", "published")
        .gte("published_at", today),
      (await createAdminClient())
        .from("block_annotations")
        .select("content_object_id")
        .eq("user_id", userId)
        .gte("created_at", today),
      (await createAdminClient())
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
    const { data: ownPieces } = await (await createAdminClient())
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
  const today = startOfTodayISO()
  const { data } = await (await createAdminClient())
    .from("piece_claps")
    .select("piece_id")
    .eq("user_id", userId)
    .gte("updated_at", today)
  const distinct = new Set((data ?? []).map((r) => r.piece_id)).size
  if (distinct >= 5) await tickQuest(userId, "clap_5")
}

export async function checkReadThreshold(viewerId: string) {
  const today = startOfTodayISO()
  const { data } = await (await createAdminClient())
    .from("telemetry_events")
    .select("piece_id")
    .eq("viewer_id", viewerId)
    .eq("event", "view")
    .gte("created_at", today)
  const distinct = new Set((data ?? []).map((r) => r.piece_id)).size
  if (distinct >= 3) await tickQuest(viewerId, "read_3")
}
