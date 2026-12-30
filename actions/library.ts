"use server"
import { createAdminClient, createClient } from "@/lib/supabase/server"
import { UserError } from "@/lib/user-error"

async function forget(pieceId?: string) {
  const { data } = await (await createClient()).auth.getUser()
  if (!data.user) throw new UserError("Sign in first.")
  const q = (await createAdminClient()).from("reading_history").delete().eq("user_id", data.user.id)
  const { error } = await (pieceId === undefined ? q : q.eq("content_object_id", pieceId))
  if (error) {
    console.error("[library]", error)
    throw new UserError("Request failed. Please try again.")
  }
  return { ok: true }
}

export async function removeFromHistory(pieceId: string) {
  // Without this check a missing id would clear everything.
  if (typeof pieceId !== "string" || !pieceId) throw new UserError("Pick a piece to remove.")
  return forget(pieceId)
}

export async function clearHistory() {
  return forget()
}
