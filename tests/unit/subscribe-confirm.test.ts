/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, mock, beforeEach } from "node:test"
import assert from "node:assert/strict"
import { makeFakeClient } from "./fake-supabase"

let existing: null | { confirmed_at: string | null } = null
let mailOk = true
let allowed = true
const sent: string[] = []
const client = () =>
  makeFakeClient((c: any): any => {
    if (c.table !== "author_subscribers") return { data: { display_name: "Nib", handle: "nib" } }
    if (c.op === "insert") return existing ? { data: null, error: { code: "23505" } } : { data: null }
    return { data: existing }
  })
mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => client(), createServiceRoleClient: async () => client() } })
mock.module("@/lib/email", { namedExports: { sendEmail: async (to: string) => (sent.push(to), { ok: mailOk }) } })
mock.module("@/lib/email-tokens", { namedExports: { signEmailToken: () => "t" } })
mock.module("@/lib/rate-limit.server", { namedExports: { checkRateLimit: async () => ({ ok: allowed }) } })

const subscribe = async () => (await import("@/actions/social/subscriptions")).subscribeToAuthor({ author_id: "a1", email: "Guest@x.test" })
beforeEach(() => { existing = null; mailOk = true; allowed = true; sent.length = 0 })

test("a guest is told to confirm, not that they are subscribed", async () => {
  const r = await subscribe()
  assert.equal(r.ok, true)
  assert.equal(r.pending, true)
  assert.match(r.message!, /Check your email/)
  assert.deepEqual(sent, ["guest@x.test"])
})

test("asking again before confirming sends the link again, but not without limit", async () => {
  existing = { confirmed_at: null }
  assert.equal((await subscribe()).pending, true)
  assert.equal(sent.length, 1)
  allowed = false
  assert.equal((await subscribe()).pending, true)
  assert.equal(sent.length, 1)
})

test("someone who already confirmed gets no email", async () => {
  existing = { confirmed_at: "2026-01-01" }
  const r = await subscribe()
  assert.match(r.message!, /already subscribed/)
  assert.ok(!r.pending)
  assert.equal(sent.length, 0)
})

test("if the email can't be sent, say so", async () => {
  mailOk = false
  const r = await subscribe()
  assert.equal(r.ok, false)
  assert.match(r.error!, /couldn't send/i)
})
