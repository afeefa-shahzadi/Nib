"use server"
import { createClient } from "@/lib/supabase/server"

export async function subscribeToAuthor(args: { author_id: string; email: string }) {
  const supabase = await createClient()
  const { data: _auth } = await supabase.auth.getUser()

  const { error } = await supabase
    .from("author_subscribers")
    .insert({
      author_id: args.author_id,
      subscriber_email: args.email,
      subscriber_id: _auth?.user?.id ?? null,
    })

  if (error) {
    if (error.code === "23505") { // unique violation
      return { ok: true, message: "Already subscribed" }
    }
    console.error("[subscribeToAuthor] Error:", error)
    return { ok: false, error: "Failed to subscribe. Please try again." }
  }

  return { ok: true, message: "Subscribed successfully" }
}

export async function markNewsletterModalSeen() {
  const supabase = await createClient()
  const { data: _auth } = await supabase.auth.getUser()
  if (!_auth?.user) return { ok: false }

  await supabase
    .from("user_stats")
    .update({ has_seen_newsletter_modal: true })
    .eq("user_id", _auth.user.id)

  return { ok: true }
}

export async function getNewsletterModalSeen() {
  const supabase = await createClient()
  const { data: _auth } = await supabase.auth.getUser()
  if (!_auth?.user) return false

  const { data: stats } = await supabase
    .from("user_stats")
    .select("has_seen_newsletter_modal")
    .eq("user_id", _auth.user.id)
    .maybeSingle()

  return stats?.has_seen_newsletter_modal ?? false
}
