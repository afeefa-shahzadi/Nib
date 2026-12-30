"use server"
import { createAdminClient, createClient } from "@/lib/supabase/server"
import { UserError } from "@/lib/user-error"

// Marks the caller's welcome step as done (Continue and Skip both land here).
export async function completeOnboarding() {
  const { data } = await (await createClient()).auth.getUser()
  if (!data.user) throw new UserError("Sign in first.")
  const { error } = await (await createAdminClient())
    .from("profiles")
    .update({ onboarded_at: new Date().toISOString() })
    .eq("id", data.user.id)
    .is("onboarded_at", null)
  if (error) {
    console.error("[onboarding]", error)
    throw new UserError("Request failed. Please try again.")
  }
  return { ok: true }
}
