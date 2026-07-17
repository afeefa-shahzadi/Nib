import nodemailer from "nodemailer"

// Lazily initialized transporter: real SMTP when SMTP_HOST is set,
// Ethereal test account otherwise (dev/preview).
let transporter: nodemailer.Transporter | null = null

export async function getTransporter() {
  if (transporter) return transporter

  if (process.env.SMTP_HOST) {
    const port = Number(process.env.SMTP_PORT ?? 587)
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
    })
    return transporter
  }

  const testAccount = await nodemailer.createTestAccount()
  transporter = nodemailer.createTransport({
    host: "smtp.ethereal.email",
    port: 587,
    secure: false,
    auth: {
      user: testAccount.user,
      pass: testAccount.pass,
    },
  })

  return transporter
}

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"
const EMAIL_FROM = process.env.EMAIL_FROM ?? "noreply@mycelium.com"

/**
 * Sends an email notification to subscribers when a new piece is published.
 * Uses Ethereal Email (free) for testing and logs the preview URL.
 */
export async function sendPublishEmail({
  authorName,
  authorHandle,
  pieceTitle,
  pieceSummary,
  pieceSlug,
  recipientEmails,
}: {
  authorName: string
  authorHandle: string
  pieceTitle: string
  pieceSummary: string
  pieceSlug: string
  recipientEmails: string[]
}) {
  if (!recipientEmails || recipientEmails.length === 0) return

  try {
    const t = await getTransporter()

    const pieceUrl = `${APP_URL}/u/${authorHandle}/${pieceSlug}`

    // Send one email to multiple Bcc recipients (standard newsletter pattern)
    // Or send individual emails if personalization is needed. Here we Bcc.
    const info = await t.sendMail({
      from: `"${authorName} on Mycelium" <${EMAIL_FROM}>`,
      bcc: recipientEmails, // use bcc for subscribers
      subject: `New piece: ${pieceTitle}`,
      text: `${authorName} published a new piece.\n\n${pieceTitle}\n\n${pieceSummary}\n\nRead it here: ${pieceUrl}`,
      html: `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; color: #333;">
          <p style="text-transform: uppercase; letter-spacing: 0.1em; font-size: 12px; color: #777;">
            New from ${authorName}
          </p>
          <h1 style="font-size: 24px; margin-top: 10px;">${pieceTitle}</h1>
          <p style="font-size: 16px; line-height: 1.5; color: #555;">
            ${pieceSummary || "A new piece has been published."}
          </p>
          <div style="margin-top: 30px;">
            <a href="${pieceUrl}" style="background-color: #000; color: #fff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 500;">
              Read the full piece
            </a>
          </div>
          <hr style="border: none; border-top: 1px solid #eaeaea; margin-top: 40px; margin-bottom: 20px;" />
          <p style="font-size: 12px; color: #999;">
            You received this because you follow @${authorHandle} on Mycelium.
          </p>
        </div>
      `,
    })

    console.log("Message sent: %s", info.messageId)
    // Preview only available when sending through an Ethereal account
    console.log("Preview URL: %s", nodemailer.getTestMessageUrl(info))
  } catch (error) {
    console.error("[Email API] Failed to send publish email", error)
  }
}

/**
 * Sends an email notification to a user when they subscribe/follow an author.
 */
export async function sendSubscriptionEmail({
  authorName,
  authorHandle,
  recipientEmail,
}: {
  authorName: string
  authorHandle: string
  recipientEmail: string
}) {
  if (!recipientEmail) return

  try {
    const t = await getTransporter()

    const authorUrl = `${APP_URL}/u/${authorHandle}`

    const info = await t.sendMail({
      from: `"${authorName} on Mycelium" <${EMAIL_FROM}>`,
      to: recipientEmail,
      subject: `You are now subscribed to ${authorName}`,
      text: `Hi there,\n\nYou have successfully subscribed to ${authorName} (@${authorHandle}). You will now receive their latest pieces directly in your inbox.\n\nVisit their studio: ${authorUrl}`,
      html: `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; color: #333;">
          <h1 style="font-size: 24px; margin-top: 10px;">Successfully Subscribed!</h1>
          <p style="font-size: 16px; line-height: 1.5; color: #555;">
            You have successfully subscribed to <strong>${authorName}</strong> (@${authorHandle}).
            You will now receive their latest pieces directly in your inbox.
          </p>
          <div style="margin-top: 30px;">
            <a href="${authorUrl}" style="background-color: #000; color: #fff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 500;">
              Visit ${authorName}'s Studio
            </a>
          </div>
          <hr style="border: none; border-top: 1px solid #eaeaea; margin-top: 40px; margin-bottom: 20px;" />
          <p style="font-size: 12px; color: #999;">
            This email was sent because you followed @${authorHandle} on Mycelium.
          </p>
        </div>
      `,
    })

    console.log("Subscription email sent: %s", info.messageId)
    console.log("Preview URL: %s", nodemailer.getTestMessageUrl(info))
  } catch (error) {
    console.error("[Email API] Failed to send subscription email", error)
  }
}
