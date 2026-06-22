"use server"
import { createAdminClient } from "@/lib/supabase/server"
import { ActionContext } from "@/lib/types/actions"
import {
  QUEST_POINTS,
  tickQuest,
  getQuestProgress,
  READER_QUESTS,
  AUTHOR_QUESTS,
  type QuestKey,
} from "@/lib/quests.server"

// ---------- READING STREAK + QUESTS ----------
export async function tickReadingStreak() {
  const supabaseAdmin = await createAdminClient()
  const { data: _auth } = await supabaseAdmin.auth.getUser()
  const context: ActionContext = {
    user: _auth?.user,
    userId: _auth?.user?.id,
    supabase: supabaseAdmin,
  }

  const __handler = async ({ context }: { context: ActionContext }) => {
    const { userId } = context
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const { data: cur } = await supabaseAdmin
      .from("reading_streaks")
      .select("current_streak, longest_streak, last_read_date")
      .eq("user_id", userId!)
      .maybeSingle()
    const yesterday = new Date(today)
    yesterday.setDate(yesterday.getDate() - 1)
    let streak = 1
    if (cur?.last_read_date) {
      const last = new Date(cur.last_read_date)
      if (last.getTime() === today.getTime())
        return { streak: cur.current_streak, awarded: false }
      if (last.getTime() === yesterday.getTime())
        streak = cur.current_streak + 1
    }
    const longest = Math.max(streak, cur?.longest_streak ?? 0)
    await supabaseAdmin.from("reading_streaks").upsert({
      user_id: userId!,
      current_streak: streak,
      longest_streak: longest,
      last_read_date: today.toISOString().slice(0, 10),
      updated_at: new Date().toISOString(),
    })
    let bonus = 0
    if (streak === 100) bonus = 1000
    else if (streak > 0 && streak % 30 === 0) bonus = 250
    else if (streak > 0 && streak % 7 === 0) bonus = 50
    if (bonus > 0) {
      await supabaseAdmin.from("insight_points").insert({
        user_id: userId!,
        points: bonus,
        reason: `streak_${streak}d`,
      })
    }
    return { streak, longest, awarded: bonus > 0, bonus }
  }
  return await __handler({ context })
}

export async function completeQuest(args: { data?: unknown } = {}) {
  const supabaseAdmin = await createAdminClient()
  const { data: _auth } = await supabaseAdmin.auth.getUser()
  const context: ActionContext = {
    user: _auth?.user,
    userId: _auth?.user?.id,
    supabase: supabaseAdmin,
  }

  const __handler = async ({
    data,
    context,
  }: {
    data: { quest_key: QuestKey }
    context: ActionContext
  }) => {
    const r = await tickQuest(context.userId!, data.quest_key)
    return r
  }
  return await __handler({
    data: args?.data as { quest_key: QuestKey },
    context,
  })
}

export async function myQuestStatus() {
  const supabaseAdmin = await createAdminClient()
  const { data: _auth } = await supabaseAdmin.auth.getUser()
  const context: ActionContext = {
    user: _auth?.user,
    userId: _auth?.user?.id,
    supabase: supabaseAdmin,
  }

  const __handler = async ({ context }: { context: ActionContext }) => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const [{ data: quests }, { data: streak }, { data: pts }, questProgress] =
      await Promise.all([
        supabaseAdmin
          .from("daily_quests")
          .select("quest_key, points_awarded, completed_at")
          .eq("user_id", context.userId!)
          .gte("completed_at", today.toISOString()),
        supabaseAdmin
          .from("reading_streaks")
          .select("current_streak, longest_streak")
          .eq("user_id", context.userId!)
          .maybeSingle(),
        supabaseAdmin
          .from("insight_points")
          .select("points")
          .eq("user_id", context.userId!),
        getQuestProgress(context.userId!),
      ])
    const totalPoints = (pts ?? []).reduce(
      (s: number, r: { points: number }) => s + r.points,
      0
    )
    return {
      questsCompleted: (quests ?? []).map(
        (q: { quest_key: string }) => q.quest_key
      ),
      streak: streak?.current_streak ?? 0,
      longest: streak?.longest_streak ?? 0,
      totalPoints,
      progress: questProgress,
      points: QUEST_POINTS,
      reader: READER_QUESTS,
      author: AUTHOR_QUESTS,
    }
  }
  return await __handler({ context })
}

export async function monthlyLeaderboard() {
  const supabaseAdmin = await createAdminClient()
  await supabaseAdmin.auth.getUser()

  const __handler = async () => {
    const start = new Date()
    start.setDate(1)
    start.setHours(0, 0, 0, 0)
    const { data: rows } = await supabaseAdmin
      .from("insight_points")
      .select("user_id, points")
      .gte("created_at", start.toISOString())
    const totals = new Map<string, number>()
    for (const r of rows ?? [])
      totals.set(r.user_id, (totals.get(r.user_id) ?? 0) + r.points)
    const top = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)
    if (top.length === 0)
      return { entries: [], monthStart: start.toISOString() }
    const { data: profiles } = await supabaseAdmin
      .from("profiles")
      .select("id, handle, display_name, avatar_url")
      .in(
        "id",
        top.map(([id]) => id)
      )
    const pmap = new Map(
      (profiles ?? []).map(
        (p: {
          id: string
          handle: string | null
          display_name: string
          avatar_url: string | null
        }) => [p.id, p]
      )
    )
    return {
      monthStart: start.toISOString(),
      entries: top.map(([id, points], i) => ({
        rank: i + 1,
        userId: id,
        points,
        handle: pmap.get(id)?.handle ?? null,
        displayName: pmap.get(id)?.display_name ?? "Anonymous",
        avatarUrl: pmap.get(id)?.avatar_url ?? null,
      })),
    }
  }
  return await __handler()
}
