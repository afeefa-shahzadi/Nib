/* eslint-disable @typescript-eslint/no-explicit-any */
"use server"

import { CONTACT_EMAIL } from "@/lib/brand"
import { createAdminClient, createClient } from "@/lib/supabase/server"
import { render } from "react-email"
import nodemailer from "nodemailer"
import { NibDispatchEmail } from "@/emails/nib-dispatch"
import { sendBulkDispatch } from "@/lib/newsletter-send"
import { fromName } from "@/lib/email-layout"
import React from "react"
import { assertNotRestricted } from "@/lib/restrictions"
import { UserError } from "@/lib/user-error"
import { checkRateLimit } from "@/lib/rate-limit.server"

export async function dispatchNewsletter(_args: { data?: any } = {}) {
  const data = _args.data as { pieceId: string; previewOnly?: boolean }
  const pieceId = data.pieceId
  const previewOnly = data.previewOnly || false

  const supabase = await createAdminClient()
  const {
    data: { user },
  } = await (await createClient()).auth.getUser()
  if (!user) throw new UserError("Unauthorized")

  // Fetch piece details
  const { data: piece } = await supabase
    .from("content_objects")
    .select(
      "title, summary, slug, status, visibility, author_id, profiles!content_objects_author_id_profiles_id_fk(display_name, handle, avatar_url)"
    )
    .eq("id", pieceId)
    .single()

  if (!piece) throw new UserError("Piece not found")
  if (piece.author_id !== user.id)
    throw new UserError("Unauthorized to dispatch this piece")
  if (!previewOnly) await assertNotRestricted(supabase, user.id, "publish")

  const profiles = Array.isArray(piece.profiles)
    ? piece.profiles[0]
    : piece.profiles
  const authorName = profiles?.display_name || "Author"
  const authorHandle = profiles?.handle || "author"
  const authorAvatar = profiles?.avatar_url || ""
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"
  const pieceUrl = `${appUrl}/u/${authorHandle}/${piece.slug}`

  // Fetch audience: followers + CONFIRMED guest subscribers, minus unsubscribes.
  // Needs the service role (listUsers + RLS-locked suppression table).
  const svc = supabase
  const { getAuthorRecipientEmails } = await import(
    "@/lib/newsletter-recipients"
  )
  const recipientEmails = await getAuthorRecipientEmails(svc, user.id)
  const recipientsCount = recipientEmails.length

  // Render once with a sentinel unsubscribe URL, then swap in each recipient's
  // personalized link per-send — one render, N cheap string replacements.
  const UNSUB_SENTINEL = "__NIB_UNSUB__"
  const html = await render(
    React.createElement(NibDispatchEmail, {
      authorName,
      authorAvatar,
      pieceTitle: piece.title,
      pieceSummary: piece.summary || "A new piece has been published.",
      pieceUrl,
      unsubscribeUrl: UNSUB_SENTINEL,
    })
  )

  const subject = `${authorName} published: ${piece.title}`

  if (previewOnly) {
    // Preview gets a dead unsubscribe link — it's not a real send.
    return {
      success: true,
      html: html.split(UNSUB_SENTINEL).join("#"),
      subject,
      recipientsCount,
    }
  }

  // Never email a draft/scheduled piece — the link would 404 and recipients
  // can't be un-emailed. Gate on the server so no caller can bypass it.
  if (piece.status !== "published") {
    return {
      success: false,
      error: "Publish the piece before sending it as a newsletter.",
    }
  }

  if (piece.visibility === "private") {
    return {
      success: false,
      error: "This piece is private, so readers couldn't open the link. Change who can read it first.",
    }
  }

  if (recipientEmails.length === 0) {
    return { success: false, error: "No followers with email addresses yet." }
  }

  const { getTransporter } = await import("@/lib/email")
  const transporter = await getTransporter()
  if (!transporter) {
    console.warn("[email] SMTP_HOST not set; newsletter not sent")
    return { success: false, error: "Email sending is not configured." }
  }
  const from = `"${fromName(authorName)} on Nib" <${process.env.EMAIL_FROM ?? CONTACT_EMAIL}>`

  // One personalized email per recipient so each carries its own working
  // unsubscribe link + one-click headers.
  const { sent, queued, lost, lastInfo } = await sendBulkDispatch({
    transporter,
    from,
    subject,
    recipients: recipientEmails,
    authorId: user.id,
    appUrl,
    html: (unsubUrl) => html.split(UNSUB_SENTINEL).join(unsubUrl),
  })

  // Log to database
  await supabase.from("newsletter_dispatches").insert({
    author_id: user.id,
    piece_id: pieceId,
    subject,
    recipient_count: sent,
    status: lost > 0 ? "partial" : queued > 0 ? "queued" : "sent",
  })

  return {
    success: true,
    messageId: lastInfo?.messageId,
    previewUrl: lastInfo ? nodemailer.getTestMessageUrl(lastInfo) : undefined,
    recipientsCount: sent,
    queuedCount: queued,
    lostCount: lost,
  }
}

async function myPiece(pieceId: string) {
  const { data } = await (await createClient()).auth.getUser()
  if (!data.user) throw new UserError("Sign in first.")
  const db = await createAdminClient()
  const { data: piece } = await db
    .from("content_objects")
    .select("slug, author_id, author:profiles!content_objects_author_id_profiles_id_fk(display_name, handle)")
    .eq("id", pieceId)
    .maybeSingle()
  if (!piece || piece.author_id !== data.user.id) throw new UserError("Piece not found.")
  const author = (Array.isArray(piece.author) ? piece.author[0] : piece.author) as { display_name: string | null; handle: string }
  return { db, user: data.user, slug: piece.slug as string, author }
}

/** Publish screen: how many people are emailed when this goes live. Publishing skips the email with no followers. */
export async function getPublishAudience(pieceId: string): Promise<{ emails: number }> {
  const { db, user } = await myPiece(pieceId)
  const { count } = await db.from("follows").select("id", { count: "exact", head: true }).eq("author_id", user.id)
  if (!count) return { emails: 0 }
  const { getAuthorRecipientEmails } = await import("@/lib/newsletter-recipients")
  return { emails: (await getAuthorRecipientEmails(db, user.id)).length }
}

/** One copy of the publish email, to the writer only, with what the publish screen shows. */
export async function sendTestEmail(pieceId: string, draft: { title: string; summary: string }) {
  const { user, slug, author } = await myPiece(pieceId)
  if (!user.email) return { ok: false as const, error: "Your account has no email address." }
  if (!(await checkRateLimit("test-email", user.id, 5, 600)).ok)
    return { ok: false as const, error: "You've sent a few tests already. Try again in a few minutes." }
  const { getTransporter, publishEmail } = await import("@/lib/email")
  const transporter = await getTransporter()
  if (!transporter) return { ok: false as const, error: "Email sending isn't set up on Nib yet." }
  const mail = publishEmail({
    authorName: author.display_name || author.handle,
    authorHandle: author.handle,
    pieceTitle: String(draft?.title ?? "").trim().slice(0, 300) || "Untitled piece",
    pieceSummary: String(draft?.summary ?? "").trim().slice(0, 500),
    pieceSlug: slug,
  })
  try {
    await transporter.sendMail({ ...mail, subject: `[Test] ${mail.subject}`, to: user.email })
  } catch (e) {
    console.error("[email] test send failed", e)
    return { ok: false as const, error: "The test email couldn't be sent. Try again later." }
  }
  return { ok: true as const, to: user.email }
}
