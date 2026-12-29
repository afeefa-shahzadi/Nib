/* eslint-disable @typescript-eslint/no-explicit-any */
// Studio network: endorse a writer with a short note, edit the note, tell them once.
import { test, before, mock } from "node:test"
import assert from "node:assert/strict"
import { makeFakeClient, ResolveCtx } from "./fake-supabase"

let fake: ReturnType<typeof makeFakeClient>
mock.module("@/lib/supabase/server", {
  namedExports: {
    createAdminClient: async () => fake,
    createClient: async () => fake,
    createServiceRoleClient: async () => fake,
  },
})
let net: typeof import("@/actions/network")
before(async () => {
  net = await import("@/actions/network")
})

const client = (opts: { target?: any; insertError?: any } = {}) =>
  makeFakeClient(({ table, op, filters }: ResolveCtx): any => {
    if (table === "profiles" && filters.some(([k]) => k.startsWith("in."))) return { data: [] }
    if (table === "profiles" && op === "select")
      return { data: "target" in opts ? opts.target : { id: "w1", display_name: "Wri" } }
    if (table === "recommendations" && op === "insert") return { data: null, error: opts.insertError ?? null }
    return { data: null, error: null }
  }, "me")
const rows = (table: string, op: string) => fake.calls.filter((c: any) => c.table === table && c.op === op) as any[]

test("endorsing trims and caps the note, and notifies the writer", async () => {
  fake = client()
  await net.addRecommendation({ data: { recommendedId: "w1", blurb: "  " + "x".repeat(400) + " " } })
  const ins = rows("recommendations", "insert")[0].rows
  assert.equal(ins.blurb.length, 280)
  const n = rows("notifications", "insert")[0]?.rows
  assert.equal([n].flat()[0].type, "recommended")
  assert.equal([n].flat()[0].user_id, "w1")
})

test("endorsing someone who doesn't exist is refused without a database message", async () => {
  fake = client({ target: null })
  await assert.rejects(net.addRecommendation({ data: { recommendedId: "nope" } }), /couldn't find/i)
  assert.equal(rows("recommendations", "insert").length, 0)
})

test("a second endorsement says so and sends no notification", async () => {
  fake = client({ insertError: { code: "23505", message: "dup key" } })
  await assert.rejects(net.addRecommendation({ data: { recommendedId: "w1" } }), /already recommend/)
  assert.equal(rows("notifications", "insert").length, 0)
})

test("other database errors don't leak", async () => {
  fake = client({ insertError: { code: "XX000", message: "relation secret" } })
  await assert.rejects(net.addRecommendation({ data: { recommendedId: "w1" } }), (e: any) => !/secret/.test(e.message))
})

test("editing the note only touches your own endorsement", async () => {
  fake = client()
  await net.updateRecommendationNote({ data: { recommendedId: "w1", blurb: " Great " } })
  const u = rows("recommendations", "update")[0]
  assert.deepEqual(u.vals, { blurb: "Great" })
  assert.ok(JSON.stringify(u.filters).includes("me"))
})

test("writer search names the author link, so the pinned-piece link can't make it ambiguous", async () => {
  let sel = ""
  fake = makeFakeClient((ctx: any) => {
    if (ctx.table === "profiles") sel = ctx.columns ?? sel
    return { data: [] }
  }, "me")
  const { searchProfiles } = await import("@/actions/search")
  await searchProfiles({ data: { q: "nib" } })
  assert.match(sel, /content_objects!content_objects_author_id_profiles_id_fk!inner/)
})
