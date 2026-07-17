"use server"

import { createAdminClient } from "@/lib/supabase/server"

export async function reportContent(
  contentObjectId: string,
  reason: string,
  target?: { type: "piece" | "comment" | "profile"; id: string }
) {
  const supabase = await createAdminClient()
  const { data: authData } = await supabase.auth.getUser()

  const row: Record<string, unknown> = {
    content_object_id: contentObjectId,
    user_id: authData?.user?.id || null,
    reason,
    status: "pending",
  }
  // Only set target columns when provided so piece reports keep working
  // before the 20260719000000_moderation migration is applied.
  if (target) {
    row.target_type = target.type
    row.target_id = target.id
  }

  const { error } = await supabase.from("content_reports").insert(row)

  if (error) {
    console.error("[server] Failed to submit report:", error)
    return { success: false, error: "Failed to submit report" }
  }

  return { success: true }
}
