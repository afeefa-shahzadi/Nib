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
      "title, summary, slug, author_id, profiles(display_name, handle, avatar_url)"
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

  // Fetch audience (emails of followers)
  const { data: followers } = await supabase
    .from("follows")
    .select("follower_id")
    .eq("author_id", user.id)

  const followerIds = new Set(
    (followers ?? []).map((f: { follower_id: string }) => f.follower_id)
  )
  // ponytail: listUsers pages at 50 by default; move follower emails onto
  // profiles or a proper join once audiences outgrow this
  const { data: users } = await supabase.auth.admin.listUsers({
    perPage: 1000,
  })
  const recipientEmails = (users?.users ?? [])
    .filter((u) => followerIds.has(u.id) && u.email)
    .map((u) => u.email!)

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
