/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, before, mock } from "node:test"
import assert from "node:assert/strict"
import { makeFakeClient, ResolveCtx } from "./fake-supabase"

// Actions build clients via the supabase factories; intercept them. Also stub
// email + rate-limit so no network/SMTP is touched.
let currentFake: ReturnType<typeof makeFakeClient>
mock.module("@/lib/supabase/server", {
  namedExports: {
    createAdminClient: async () => currentFake,
    createClient: async () => currentFake,
    createServiceRoleClient: async () => currentFake,
  },
})
let rlOk = true
mock.module("@/lib/rate-limit.server", {
  namedExports: {
    checkRateLimit: async () => ({ ok: rlOk, remaining: 0, resetAt: new Date() }),
  },
})
const sent: { to: string; subject: string }[] = []
mock.module("@/lib/email", {
  namedExports: {
    sendEmail: async (to: string, subject: string) => {
      sent.push({ to, subject })
      return { ok: true }
    },
  },
})

let dmca: typeof import("@/actions/dmca")
before(async () => {
  dmca = await import("@/actions/dmca")
})

const goodNotice = {
  notice_type: "dmca" as const,
  target_content_object_id: "11111111-1111-1111-1111-111111111111",
  complainant_name: "Jane",
  complainant_email: "JANE@example.com",
  complainant_address: "1 Main St",
  complainant_role: "owner" as const,
  work_identification: "My work",
  infringing_urls: ["https://mycelium.test/x"],
  good_faith_statement: true,
  accuracy_statement: true,
  signature: "Jane",
}

test("fileDmcaNotice: inserts a received notice and returns a reference", async () => {
  rlOk = true
  currentFake = makeFakeClient(({ table, op }: ResolveCtx): any => {
    if (table === "dmca_notices" && op === "insert") return { data: { id: "n1" } }
    return { data: null, error: null }
  })
  const r = await dmca.fileDmcaNotice(goodNotice)
  assert.equal(r.success, true)
  assert.equal(r.reference, "n1")
  const ins = currentFake.calls.find((c) => c.table === "dmca_notices" && c.op === "insert") as any
  assert.equal(ins.rows.status, "received")
  assert.equal(ins.rows.complainant_email, "jane@example.com", "email lower-cased")
})

test("fileDmcaNotice: honeypot filled -> no insert, fake success", async () => {
  currentFake = makeFakeClient((): any => ({ data: null }))
  const r = await dmca.fileDmcaNotice({ ...goodNotice, website: "bot" })
  assert.equal(r.success, true)
  assert.equal(currentFake.calls.length, 0, "no DB write on honeypot hit")
})

test("fileDmcaNotice: invalid notice -> errors, no insert", async () => {
  currentFake = makeFakeClient((): any => ({ data: null }))
  const r = await dmca.fileDmcaNotice({ ...goodNotice, accuracy_statement: false })
  assert.equal(r.success, false)
  assert.ok(r.errors?.accuracy_statement)
  assert.equal(currentFake.calls.length, 0)
})

test("fileDmcaNotice: rate-limited -> rejected", async () => {
  rlOk = false
  currentFake = makeFakeClient((): any => ({ data: { id: "n1" } }))
  const r = await dmca.fileDmcaNotice(goodNotice)
  assert.equal(r.success, false)
  assert.match(r.error ?? "", /too many/i)
  rlOk = true
})
