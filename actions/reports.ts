"use server"

import { createAdminClient } from "@/lib/supabase/server"

export async function reportContent(contentObjectId: string, reason: string) {
  const supabase = await createAdminClient()
  const { data: authData } = await supabase.auth.getUser()

  const { error } = await supabase.from("content_reports").insert({
    content_object_id: contentObjectId,
    user_id: authData?.user?.id || null,
    reason,
    status: "pending",
  })

  if (error) {
    console.error("[server] Failed to submit report:", error)
    return { success: false, error: "Failed to submit report" }
  }

  return { success: true }
}
