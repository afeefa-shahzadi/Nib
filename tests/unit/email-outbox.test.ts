/* eslint-disable @typescript-eslint/no-explicit-any */
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { makeFakeClient } from "./fake-supabase"
import { isRateLimitError, drainOutbox } from "@/lib/email-outbox"
import { sendBulkDispatch } from "@/lib/newsletter-send"

process.env.EMAIL_TOKEN_SECRET ??= "test-secret"

const rateErr = Object.assign(new Error("550 5.4.5 Daily user sending limit exceeded"), {
  responseCode: 550,
  response: "550 5.4.5 Daily user sending limit exceeded.",
})

function fakeTransporter(fail: (to: string, n: number) => Error | null) {
  const sent: string[] = []
  let n = 0
  return {
    sent,
    sendMail: async (m: { to: string }) => {
      const e = fail(m.to, n++)
      if (e) throw e
      sent.push(m.to)
      return { messageId: `id-${m.to}` }
    },
  }
}

test("isRateLimitError table", () => {
  const cases: [unknown, boolean][] = [
    [rateErr, true],
    [{ responseCode: 421, response: "421 4.7.0 Try again later, too many connections" }, true],
    [{ responseCode: 454, response: "454 4.7.0 Too many login attempts" }, true],
    [{ responseCode: 452, response: "452 Rate limit exceeded" }, true],
    [{ responseCode: 451, response: "451 quota exceeded" }, true],
    [{ responseCode: 550, response: "550 5.1.1 No such user" }, false],
    [{ responseCode: 535, response: "535 auth failed, limit" }, false],
    [new Error("ECONNRESET"), false],
    [null, false],
  ]
  for (const [e, want] of cases) assert.equal(isRateLimitError(e), want, JSON.stringify(e))
})

test("sendBulkDispatch: rate limit mid-batch queues failed + remaining with future send_after", async () => {
  const db = makeFakeClient(() => ({ error: null }))
  const t = fakeTransporter((_to, n) => (n >= 2 ? rateErr : null))
  const recipients = ["a@x", "b@x", "c@x", "d@x", "e@x"]
  const r = await sendBulkDispatch({
    transporter: t as any,
    from: "f@x",
    subject: "s",
    recipients,
    authorId: "auth1",
    appUrl: "http://app",
    html: (u) => `<a href="${u}">u</a>`,
    concurrency: 1,
    db: db as any,
  })
  assert.equal(r.sent, 2)
  assert.equal(r.queued, 3)
  const rows = db.calls.filter((c) => c.table === "email_outbox").flatMap((c: any) => c.rows)
  assert.deepEqual(rows.map((x: any) => x.to_email), ["c@x", "d@x", "e@x"])
  for (const row of rows) {
    assert.ok(new Date(row.send_after).getTime() > Date.now() + 50 * 60_000)
    assert.match(row.html, /unsubscribe/)
    assert.ok(row.headers["List-Unsubscribe"])
  }
})

test("sendBulkDispatch: non-rate error queues just that one and continues", async () => {
  const db = makeFakeClient(() => ({ error: null }))
  const t = fakeTransporter((to) => (to === "b@x" ? new Error("ECONNRESET") : null))
  const r = await sendBulkDispatch({
    transporter: t as any,
    from: "f@x",
    subject: "s",
    recipients: ["a@x", "b@x", "c@x"],
    authorId: "auth1",
    appUrl: "http://app",
    html: () => "h",
    concurrency: 1,
    db: db as any,
  })
  assert.equal(r.sent, 2)
  assert.equal(r.queued, 1)
  assert.deepEqual(t.sent, ["a@x", "c@x"])
  const rows = db.calls.filter((c) => c.table === "email_outbox").flatMap((c: any) => c.rows)
  assert.deepEqual(rows.map((x: any) => x.to_email), ["b@x"])
})

const row = (id: string, attempts = 0) => ({
  id,
  to_email: `${id}@x`,
  from_email: "f@x",
  subject: "s",
  html: "h",
  headers: {},
  attempts,
})

test("drainOutbox: sends due rows, marks sent_at", async () => {
  const db = makeFakeClient(({ op }) => (op === "select" ? { data: [row("r1"), row("r2")] } : { error: null }))
  const t = fakeTransporter(() => null)
  const r = await drainOutbox(db as any, t as any)
  assert.deepEqual(t.sent, ["r1@x", "r2@x"])
  assert.equal(r.sent, 2)
  const ups = db.calls.filter((c: any) => c.op === "update") as any[]
  assert.equal(ups.length, 2)
  for (const u of ups) assert.ok(u.vals.sent_at)
})

test("drainOutbox: stops on rate limit and reschedules failed + remaining +1h", async () => {
  const db = makeFakeClient(({ op }) =>
    op === "select" ? { data: [row("r1"), row("r2"), row("r3")] } : { error: null }
  )
  const t = fakeTransporter((to) => (to === "r2@x" ? rateErr : null))
  const r = await drainOutbox(db as any, t as any)
  assert.deepEqual(t.sent, ["r1@x"])
  assert.equal(r.sent, 1)
  assert.equal(r.rescheduled, 2)
  const resched = (db.calls as any[]).find((c) => c.op === "update" && c.vals.send_after)
  assert.ok(resched)
  assert.ok(new Date(resched.vals.send_after).getTime() > Date.now() + 50 * 60_000)
  assert.deepEqual(resched.filters.find((f: any) => f[0] === "in.id")[1], ["r2", "r3"])
})

test("drainOutbox: gives up after 72 attempts", async () => {
  const db = makeFakeClient(({ op }) => (op === "select" ? { data: [row("r1", 71)] } : { error: null }))
  const t = fakeTransporter(() => new Error("ECONNRESET"))
  await drainOutbox(db as any, t as any)
  const u = (db.calls as any[]).find((c) => c.op === "update")
  assert.equal(u.vals.attempts, 72)
  assert.equal(u.vals.last_error, "gave up")
})

test("vercel.json: no cron more frequent than daily", () => {
  const { crons } = JSON.parse(readFileSync("vercel.json", "utf8"))
  for (const c of crons) {
    const [min, hour] = c.schedule.split(" ")
    assert.match(min, /^\d+$/, c.path)
    assert.match(hour, /^\d+$/, c.path)
  }
})
