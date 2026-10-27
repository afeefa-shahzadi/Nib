/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, before, mock } from "node:test"
import assert from "node:assert/strict"
import { makeFakeClient } from "./fake-supabase"

let fake: ReturnType<typeof makeFakeClient>
let role = "reader"

mock.module("@/lib/supabase/server", {
  namedExports: {
    createAdminClient: async () => fake,
    createClient: async () => fake,
    createServiceRoleClient: async () => fake,
  },
})
mock.module("@/actions/content/profile", {
  namedExports: { getMyRole: async () => ({ primary: role }) },
})

let wl: typeof import("@/actions/waitlist")
before(async () => {
  wl = await import("@/actions/waitlist")
})

const upserts = () => fake.calls.filter((c) => c.op === "upsert") as any[]

test("joinWaitlist stores signed-in user's email", async () => {
  fake = makeFakeClient(() => ({ error: null }), "u1", "a@b.co")
  const r = await wl.joinWaitlist({ data: { item: "studio", email: "other@x.y" } })
  assert.deepEqual(r, { ok: true })
  const row = upserts()[0].rows
  assert.equal(row.email, "a@b.co")
  assert.equal(row.user_id, "u1")
  assert.equal(row.item, "studio")
})

test("joinWaitlist normalises anon email", async () => {
  fake = makeFakeClient(() => ({ error: null }), null)
  await wl.joinWaitlist({ data: { item: "tip", email: "  A@B.Co " } })
  const row = upserts()[0].rows
  assert.equal(row.email, "a@b.co")
  assert.equal(row.user_id, null)
})

test("joinWaitlist rejects unknown item", async () => {
  fake = makeFakeClient(() => ({ error: null }), null)
  const r: any = await wl.joinWaitlist({ data: { item: "boost" as any, email: "a@b.co" } })
  assert.ok(r.error)
  assert.equal(upserts().length, 0)
})

test("joinWaitlist rejects bad email", async () => {
  fake = makeFakeClient(() => ({ error: null }), null)
  for (const email of ["", "nope", "a@b"]) {
    const r = await wl.joinWaitlist({ data: { item: "studio", email } })
    assert.deepEqual(r, { error: "Enter a valid email" })
  }
  assert.equal(upserts().length, 0)
})

test("joinWaitlist duplicate is success", async () => {
  fake = makeFakeClient(() => ({ error: null }), null)
  const r = await wl.joinWaitlist({ data: { item: "org", email: "a@b.co" } })
  assert.deepEqual(r, { ok: true })
  assert.deepEqual(upserts()[0].opts, { onConflict: "email,item", ignoreDuplicates: true })
})

test("joinWaitlist db error", async () => {
  fake = makeFakeClient(() => ({ error: { message: "x" } }), null)
  const r = await wl.joinWaitlist({ data: { item: "org", email: "a@b.co" } })
  assert.deepEqual(r, { error: "Could not join the waitlist" })
})

test("listWaitlist non-admin gets empty", async () => {
  role = "reader"
  fake = makeFakeClient(() => ({ data: [{ item: "studio", email: "a@b.co", created_at: "t" }] }))
  assert.deepEqual(await wl.listWaitlist(), [])
})
