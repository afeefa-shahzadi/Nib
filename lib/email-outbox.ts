import type nodemailer from "nodemailer"

// Durable queue for mail we couldn't send right now (SMTP daily limit hit,
// transient failure). Drained hourly by /api/cron/email-outbox. Service role only.

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = { from(table: string): any }

export type OutboxMail = {
  to_email: string
  from_email: string
  subject: string
  html: string
  headers?: Record<string, string>
}

export const HOUR_MS = 60 * 60 * 1000
export const MAX_ATTEMPTS = 72

const later = (ms: number) => new Date(Date.now() + ms).toISOString()

/** SMTP "you've sent too much" — retrying now is pointless, wait for the reset. */
export function isRateLimitError(e: unknown): boolean {
  if (!e || typeof e !== "object") return false
  const err = e as { responseCode?: number; response?: string; message?: string }
  const text = `${err.response ?? ""} ${err.message ?? ""}`
  if (/\b5\.4\.5\b/.test(text)) return true // Gmail daily sending limit
  if (![421, 450, 451, 452, 454, 550].includes(err.responseCode ?? 0)) return false
  return /limit|quota|rate|too many|\b4\.7\.0\b/i.test(text)
}

async function serviceDb(): Promise<Db> {
  const { createServiceRoleClient } = await import("@/lib/supabase/server")
  return createServiceRoleClient()
}

/** Queue mail. Returns true when stored; logs (doesn't throw) on DB failure. */
export async function enqueueEmails(
  rows: OutboxMail[],
  delayMs = 0,
  db?: Db
): Promise<boolean> {
  if (!rows.length) return true
  const client = db ?? (await serviceDb())
  const send_after = later(delayMs)
  const { error } = await client
    .from("email_outbox")
    .insert(rows.map((r) => ({ ...r, headers: r.headers ?? {}, send_after })))
  if (error) {
    console.error(`[email-outbox] failed to queue ${rows.length} emails:`, error)
    return false
  }
  return true
}

/** Single transactional send failed: queue it for +1h if it was the SMTP limit. */
export async function queueIfRateLimited(e: unknown, mail: OutboxMail): Promise<boolean> {
  if (!isRateLimitError(e)) return false
  return enqueueEmails([mail], HOUR_MS)
}

/** Send due rows oldest first; on a rate limit, push the rest back an hour. */
export async function drainOutbox(
  db: Db,
  transporter: Pick<nodemailer.Transporter, "sendMail">,
  limit = 400
) {
  const { data, error } = await db
    .from("email_outbox")
    .select("id, to_email, from_email, subject, html, headers, attempts")
    .is("sent_at", null)
    .lt("attempts", MAX_ATTEMPTS)
    .lte("send_after", new Date().toISOString())
    .order("send_after", { ascending: true })
    .limit(limit)
  if (error) throw error
  const rows = (data ?? []) as (OutboxMail & { id: string; attempts: number })[]

  let sent = 0
  let failed = 0
  for (let k = 0; k < rows.length; k++) {
    const r = rows[k]
    try {
      await transporter.sendMail({
        from: r.from_email,
        to: r.to_email,
        subject: r.subject,
        html: r.html,
        headers: r.headers ?? {},
      })
      await db.from("email_outbox").update({ sent_at: new Date().toISOString() }).eq("id", r.id)
      sent++
    } catch (e) {
      const attempts = r.attempts + 1
      const last_error = attempts >= MAX_ATTEMPTS ? "gave up" : String((e as Error)?.message ?? e).slice(0, 500)
      if (isRateLimitError(e)) {
        await db.from("email_outbox").update({ attempts, last_error }).eq("id", r.id)
        const ids = rows.slice(k).map((x) => x.id)
        await db.from("email_outbox").update({ send_after: later(HOUR_MS) }).in("id", ids)
        return { sent, failed, rescheduled: ids.length }
      }
      failed++
      await db.from("email_outbox").update({ attempts, last_error }).eq("id", r.id)
    }
  }
  return { sent, failed, rescheduled: 0 }
}
