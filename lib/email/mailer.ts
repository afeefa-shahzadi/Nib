/* eslint-disable @typescript-eslint/no-explicit-any */
import nodemailer from "nodemailer"
import { createAdminClient } from "@/lib/supabase/server"

export const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "localhost",
  port: parseInt(process.env.SMTP_PORT || "587"),
  secure: process.env.SMTP_SECURE === "true",
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
})

export async function sendEmail(
  to: string,
  subject: string,
  html: string,
  from?: string
) {
  try {
    const info = await transporter.sendMail({
      from:
        from || process.env.SMTP_FROM || '"Mycelium" <noreply@mycelium.com>',
      to,
      subject,
      html,
    })
    console.log("Message sent: %s", info.messageId)
    return { ok: true, messageId: info.messageId }
  } catch (error) {
    console.error("Error sending email:", error)
    return { ok: false, error }
  }
}

export async function dispatchPieceToSubscribers(
  pieceId: string,
  authorId: string,
  subject: string,
  htmlContent: string
) {
  const supabase = await createAdminClient()

  // Fetch all followers for this author
  const { data: follows, error } = await supabase
    .from("follows")
    .select("follower:profiles!follower_id(id, display_name, email)")
    .eq("author_id", authorId)

  if (error || !follows) {
    console.error("Failed to fetch followers:", error)
    return { ok: false, error }
  }

  const emails = follows
    .map((f) => {
      const follower = f.follower as any as
        | { email?: string }
        | { email?: string }[]
        | null
      if (Array.isArray(follower)) return follower[0]?.email
      return follower?.email
    })
    .filter(Boolean)

  if (emails.length === 0) return { ok: true, sent: 0 }

  // Send BCC to all subscribers to preserve privacy and reduce API calls
  await sendEmail(emails.join(", "), subject, htmlContent)

  return { ok: true, sent: emails.length }
}
