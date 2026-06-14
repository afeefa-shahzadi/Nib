"use server"

import { createClient } from "@/lib/supabase/server"

/**
 * Logs a piece read for the user, updating their daily streak.
 * Awards insight points if streak milestones are reached.
 */
export async function logPieceRead() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) return

  const userId = user.id
  const today = new Date().toISOString().slice(0, 10)

  // Fetch current streak
  const { data: streak } = await supabase
    .from("reading_streaks")
    .select("*")
    .eq("user_id", userId)
    .single()

  let currentStreak = streak?.current_streak || 0
  let longestStreak = streak?.longest_streak || 0
  const lastRead = streak?.last_read_date

  if (lastRead === today) {
    // Already read today, do nothing
    return { ok: true, streak: currentStreak }
  }

  // Check if yesterday was read
  const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10)

  if (lastRead === yesterday) {
    currentStreak += 1
  } else {
    currentStreak = 1
  }

  if (currentStreak > longestStreak) {
    longestStreak = currentStreak
  }

  // Update streak
  await supabase.from("reading_streaks").upsert({
    user_id: userId,
    current_streak: currentStreak,
    longest_streak: longestStreak,
    last_read_date: today,
    updated_at: new Date().toISOString(),
  })

  // Check for daily quest (read_piece)
  const { data: quest } = await supabase
    .from("daily_quests")
    .select("id")
    .eq("user_id", userId)
    .eq("quest_key", "read_piece")
    .gte("completed_at", today + "T00:00:00.000Z")
    .single()

  if (!quest) {
    // Award 50 points for reading a piece today
    await supabase.from("daily_quests").insert({
      user_id: userId,
      quest_key: "read_piece",
      quest_type: "read",
      points_awarded: 50,
      completed_at: new Date().toISOString(),
    } as never)

    await supabase.from("insight_points").insert({
      user_id: userId,
      points: 50,
      reason: "quest_complete_read",
    } as never)
  }

  // Bonus points for streaks
  if ([3, 7, 30, 100].includes(currentStreak)) {
    const bonus = currentStreak * 10
    await supabase.from("insight_points").insert({
      user_id: userId,
      points: bonus,
      reason: `streak_bonus_${currentStreak}`,
    } as never)
  }

  return { ok: true, streak: currentStreak }
}

/**
 * Awards 10 insight points to the author of an annotation when it is upvoted.
 */
export async function awardAnnotationUpvotePoints(annotationAuthorId: string) {
  const supabase = await createClient()

  // Ensure points are awarded using service role or just standard client
  // Since we don't have service role directly exposed easily, we just write using the user's token.
  // In a stricter system, this would need an RPC or edge function.
  // We'll insert it directly as the authenticated user can potentially write to insight_points.
  await supabase.from("insight_points").insert({
    user_id: annotationAuthorId,
    points: 10,
    reason: "annotation_upvoted",
  } as never)

  return { ok: true }
}
