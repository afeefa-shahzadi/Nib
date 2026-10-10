import type nodemailer from "nodemailer"
import { signEmailToken } from "@/lib/email-tokens"

// Build a recipient's personalized, signed unsubscribe URL.
export function unsubscribeUrl(
  appUrl: string,
  email: string,
  authorId: string
): string {
  const token = signEmailToken("unsubscribe", email, authorId)
  return `${appUrl}/api/newsletter/unsubscribe?e=${encodeURIComponent(email)}&a=${authorId}&t=${token}`
}

// Send one personalized email per recipient, each with its own working
// unsubscribe link + RFC 8058 one-click headers (CAN-SPAM / Gmail+Yahoo
// bulk-sender rules require a per-recipient opt-out — BCC can't personalize the
// link). Bounded concurrency so a large audience doesn't open hundreds of SMTP
// connections at once; a single failure is logged and skipped, not fatal.
// ponytail: still bounded by the serverless function timeout for very large
// lists — move to a queue/worker when an author's audience gets big.
export async function sendBulkDispatch(opts: {
  transporter: nodemailer.Transporter
  from: string
  subject: string
  recipients: string[]
  authorId: string
  appUrl: string
  /** Render the email HTML for one recipient, given their unsubscribe URL. */
  html: (unsubUrl: string) => string
  concurrency?: number
}): Promise<{ sent: number; lastInfo: nodemailer.SentMessageInfo | null }> {
  const { transporter, from, subject, recipients, authorId, appUrl, html } = opts
  const concurrency = opts.concurrency ?? 8
  let i = 0
  let sent = 0
  let lastInfo: nodemailer.SentMessageInfo | null = null

  async function worker() {
    while (i < recipients.length) {
      const email = recipients[i++]
      try {
        const url = unsubscribeUrl(appUrl, email, authorId)
        lastInfo = await transporter.sendMail({
          from,
          to: email,
          subject,
          html: html(url),
          headers: {
            "List-Unsubscribe": `<${url}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          },
        })
        sent++
      } catch (e) {
        console.error("[bulk-email] send failed:", e)
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, recipients.length) }, worker)
  )
  return { sent, lastInfo }
}
