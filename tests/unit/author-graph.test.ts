/* eslint-disable @typescript-eslint/no-explicit-any */
// Studio's own graph shows every published piece and branch; the public graph
// shows public ones only, whatever the caller asks for.
import { test, before, mock } from "node:test"
import assert from "node:assert/strict"
import { makeFakeClient } from "./fake-supabase"

let fake: ReturnType<typeof makeFakeClient>
mock.module("@/lib/supabase/server", {
  namedExports: {
    createAdminClient: async () => fake,
    createClient: async () => fake,
    createServiceRoleClient: async () => fake,
  },
})
let d: typeof import("@/actions/debate")
before(async () => {
  d = await import("@/actions/debate")
})

let seen: { table: string; filters: any[] }[] = []
const client = () =>
  makeFakeClient((ctx: any) => {
    seen.push({ table: ctx.table, filters: ctx.filters })
    if (ctx.table === "content_objects") return { data: [{ id: "p1", reposted_from: null }] }
    return { data: [] }
  }, "me")
const visFilter = (table: string) =>
  seen.filter((s) => s.table === table).some((s) => s.filters.some(([k, v]: any) => k === "visibility" && v === "public"))

test("the public graph stays public even if asked for more", async () => {
  seen = []
  fake = client()
  await d.getAuthorGraph({ data: { author_id: "a", includeNonPublic: true, all: true } })
  assert.ok(visFilter("content_objects"))
  assert.ok(visFilter("branches"))
})

test("your own graph includes members-only and private published work", async () => {
  seen = []
  fake = client()
  await d.getMyAuthorGraph()
  assert.ok(!visFilter("content_objects"))
  assert.ok(!visFilter("branches"))
  assert.ok(seen.some((s) => s.table === "content_objects" && s.filters.some(([k, v]: any) => k === "author_id" && v === "me")))
})
