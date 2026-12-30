"use server"
import { createClient, createServiceRoleClient } from "@/lib/supabase/server"
import { checkRateLimit } from "@/lib/rate-limit.server"
import { signEmailToken } from "@/lib/email-tokens"
import { sendEmail } from "@/lib/email"
import { escapeHtml, nibButton } from "@/lib/email-layout"

type SubscribeResult = {
  ok: boolean
  /** Nothing is sent until they open the link in the confirmation email. */
  pending?: boolean
  message?: string
  error?: string
}

export async function subscribeToAuthor(args: { author_id: string; email: string }): Promise<SubscribeResult> {
  const supabase = await createClient()
  const { data: _auth } = await supabase.auth.getUser()

  const email = args.email.trim().toLowerCase()
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return { ok: false, error: "Enter a valid email address." }
  }

  const user = _auth?.user
  // A signed-in user subscribing with their own verified account email has
  // already proven ownership — no need to double opt-in. A raw guest email must
  // confirm. Insert via the service role so this server-decided confirmed_at
  // survives the BEFORE INSERT trigger that forces everyone else to pending.
  const selfConfirmed = !!user?.email && user.email.toLowerCase() === email
  const svc = await createServiceRoleClient()

  const { error } = await svc.from("author_subscribers").insert({
    author_id: args.author_id,
    subscriber_email: email,
    subscriber_id: user?.id ?? null,
    confirmed_at: selfConfirmed ? new Date().toISOString() : null,
  })

  const pending = { ok: true, pending: true, message: "Check your email to confirm your subscription." }
  if (error?.code === "23505") {
    const existing = () =>
      svc.from("author_subscribers").select("confirmed_at").eq("author_id", args.author_id).eq("subscriber_email", email).maybeSingle()
    if ((await existing()).data?.confirmed_at) return { ok: true, message: "You're already subscribed." }
    if (selfConfirmed) {
      await svc
        .from("author_subscribers")
        .update({ confirmed_at: new Date().toISOString(), subscriber_id: user!.id })
        .eq("author_id", args.author_id)
        .eq("subscriber_email", email)
      return { ok: true, message: "Subscribed." }
    }
    // Never confirmed: send the link again, but don't let anyone flood that inbox.
    if (!(await checkRateLimit("subscribe-confirm", email, 3, 3600)).ok) return pending
  } else if (error) {
    console.error("[subscribeToAuthor] Error:", error)
    return { ok: false, error: "Failed to subscribe. Please try again." }
  }

  if (selfConfirmed) {
    return { ok: true, message: "Subscribed." }
  }

  // Double opt-in: email a confirm link before this address receives anything.
  try {
    const { data: author } = await svc
      .from("profiles")
      .select("display_name, handle")
      .eq("id", args.author_id)
      .maybeSingle()
    const name = author?.display_name || author?.handle || "this author"
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"
    const token = signEmailToken("confirm", email, args.author_id)
    const confirmUrl = `${appUrl}/api/newsletter/confirm?e=${encodeURIComponent(email)}&a=${args.author_id}&t=${token}`
    const mail = await sendEmail(
      email,
      `Confirm your subscription to ${name}`,
      `<h1>Confirm your subscription</h1><p>Tap below to confirm you'd like new pieces from <strong>${escapeHtml(name)}</strong> by email.</p>` +
        nibButton("Confirm subscription", confirmUrl) +
        `<p class="nib-muted">If you didn't request this, ignore this email. Nothing will be sent.</p>`,
      undefined,
      { eyebrow: "One more step" }
    )
    if (mail.ok) return pending
  } catch (e) {
    console.error("[subscribeToAuthor] confirm email failed:", e)
  }

  return { ok: false, error: "We couldn't send the confirmation email. Please try again in a few minutes." }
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
