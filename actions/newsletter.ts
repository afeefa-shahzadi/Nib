/* eslint-disable @typescript-eslint/no-explicit-any */
"use server"

import { createAdminClient } from "@/lib/supabase/server"
import { render } from "react-email"
import nodemailer from "nodemailer"
import { MyceliumDispatchEmail } from "@/emails/mycelium-dispatch"
import React from "react"

export async function dispatchNewsletter(_args: { data?: any } = {}) {
  const data = _args.data as { pieceId: string; previewOnly?: boolean }
  const pieceId = data.pieceId
  const previewOnly = data.previewOnly || false

  const supabase = await createAdminClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error("Unauthorized")

  // Fetch piece details
  const { data: piece } = await supabase
    .from("content_objects")
    .select(
      "title, summary, slug, status, author_id, profiles(display_name, handle, avatar_url)"
    )
    .eq("id", pieceId)
    .single()

  if (!piece) throw new Error("Piece not found")
  if (piece.author_id !== user.id)
    throw new Error("Unauthorized to dispatch this piece")

  const profiles = Array.isArray(piece.profiles)
    ? piece.profiles[0]
    : piece.profiles
  const authorName = profiles?.display_name || "Author"
  const authorHandle = profiles?.handle || "author"
  const authorAvatar = profiles?.avatar_url || ""
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"
  const pieceUrl = `${appUrl}/u/${authorHandle}/${piece.slug}`

  // Fetch audience: followers + guest email subscribers.
  const { getAuthorRecipientEmails } = await import(
    "@/lib/newsletter-recipients"
  )
  const recipientEmails = await getAuthorRecipientEmails(supabase, user.id)
  const recipientsCount = recipientEmails.length

  // Render the email template to HTML string
  const html = await render(
    React.createElement(MyceliumDispatchEmail, {
      authorName,
      authorAvatar,
      pieceTitle: piece.title,
      pieceSummary: piece.summary || "A new piece has been published.",
      pieceUrl,
    })
  )

  const subject = `${authorName} published: ${piece.title}`

  if (previewOnly) {
    return { success: true, html, subject, recipientsCount }
  }

  // Never email a draft/scheduled piece — the link would 404 and recipients
  // can't be un-emailed. Gate on the server so no caller can bypass it.
  if (piece.status !== "published") {
    return {
      success: false,
      error: "Publish the piece before sending it as a newsletter.",
    }
  }

  if (recipientEmails.length === 0) {
    return { success: false, error: "No followers with email addresses yet." }
  }

  const { getTransporter } = await import("@/lib/email")
  const transporter = await getTransporter()

  // Send the email
  const info = await transporter.sendMail({
    from: `"${authorName} on Mycelium" <${process.env.EMAIL_FROM ?? "noreply@mycelium.com"}>`,
    bcc: recipientEmails,
    subject,
    html,
  })

  // Log to database
  await supabase.from("newsletter_dispatches").insert({
    author_id: user.id,
    piece_id: pieceId,
    subject,
    recipient_count: recipientsCount,
    status: "sent",
  })

  return {
    success: true,
    messageId: info.messageId,
    previewUrl: nodemailer.getTestMessageUrl(info),
    recipientsCount,
  }
}
