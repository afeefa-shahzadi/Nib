"use server"

import { createAdminClient, createClient } from "@/lib/supabase/server"
import { listMessages } from "@/actions/debate"
import { checkRateLimit } from "@/lib/rate-limit.server"

export async function reportContent(
  contentObjectId: string | null,
  reason: string,
  target?: { type: "piece" | "comment" | "profile" | "debate_message"; id: string }
) {
  const supabase = await createAdminClient()
  const { data: authData } = await (await createClient()).auth.getUser()

  // Require a signed-in reporter. Anonymous reports let a bot flood the
  // moderation queue and pressure takedowns of a target with no accountability.
  const userId = authData?.user?.id
  if (!userId) {
    return { success: false, error: "Sign in to report content." }
  }

  // Cap report volume per user so the queue can't be flooded.
  const rl = await checkRateLimit("report_content", userId, 20, 3600)
  if (!rl.ok) {
    return { success: false, error: "Too many reports. Please try again later." }
  }

  reason = String(reason ?? "").trim()
  if (!reason) return { success: false, error: "Tell us what's wrong." }
  if (reason.length > 1_000) return { success: false, error: "Keep the reason under 1,000 characters." }
  // A comment report must point at a comment on this piece; a piece report at the piece.
  if (target?.type === "comment") {
    const { data: c } = await supabase.from("piece_responses").select("piece_id").eq("id", target.id).maybeSingle()
    if (!c || c.piece_id !== contentObjectId) return { success: false, error: "That response no longer exists." }
  } else if (target?.type === "profile") {
    if (target.id === userId) return { success: false, error: "You can't report yourself." }
    const { data: p } = await supabase.from("profiles").select("id").eq("id", target.id).maybeSingle()
    if (!p) return { success: false, error: "That profile no longer exists." }
    contentObjectId = null // about a person, not a piece
  } else if (target?.type === "debate_message") {
    const gone = { success: false, error: "That message no longer exists." }
    const { data: m } = await supabase
      .from("debate_messages")
      .select("room_id, room:debate_rooms(content_object_id)")
      .eq("id", target.id)
      .maybeSingle()
    if (!m) return gone
    // Refuses anyone who can't open the room, so a report can't probe a private one.
    const canRead = await listMessages({ data: { room_id: m.room_id } }).then(() => true, () => false)
    if (!canRead) return gone
    contentObjectId = (m.room as unknown as { content_object_id: string | null } | null)?.content_object_id ?? null
  } else {
    const { data: p } = await supabase.from("content_objects").select("id").eq("id", contentObjectId).maybeSingle()
    if (!p) return { success: false, error: "That piece no longer exists." }
    target = undefined
  }

  const row: Record<string, unknown> = {
    content_object_id: contentObjectId,
    user_id: userId,
    reason,
    status: "pending",
  }
  // Only set target columns when provided so piece reports keep working
  // before the 20260719000000_moderation migration is applied.
  if (target) {
    row.target_type = target.type
    row.target_id = target.id
  }

  // De-dupe: one open report per user per target. A repeated report on the same
  // item is a no-op success, not another queue entry.
  const dedupe = supabase
    .from("content_reports")
    .select("id")
    .eq("user_id", userId)
    .eq("status", "pending")
  if (target) {
    dedupe.eq("target_type", target.type).eq("target_id", target.id)
  } else {
    dedupe.eq("content_object_id", contentObjectId)
  }
  const { data: existing } = await dedupe.limit(1).maybeSingle()
  if (existing) {
    return { success: true }
  }

  const { error } = await supabase.from("content_reports").insert(row)

  if (error) {
    console.error("[server] Failed to submit report:", error)
    return { success: false, error: "Failed to submit report" }
  }

  return { success: true }
}
