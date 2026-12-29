/* eslint-disable @typescript-eslint/no-explicit-any */
// Studio notifications page in pages of 50: `before` asks for older rows only.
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
let n: typeof import("@/actions/social/notifications")
before(async () => {
  n = await import("@/actions/social/notifications")
})

let seen: any[] = []
const client = () =>
  makeFakeClient((ctx: any) => {
    if (ctx.table === "notifications" && !ctx.head) seen.push(ctx.filters)
    return { data: [] } as any
  }, "me")
const listCall = () => seen[0]

test("before limits the list to older notifications", async () => {
  seen = []; fake = client()
  await n.listNotifications({ before: "2026-12-01T00:00:00Z" })
  assert.ok(JSON.stringify(listCall()).includes("lt.created_at") && JSON.stringify(listCall()).includes("2026-12-01T00:00:00Z"))
})

test("without before, no date filter is added", async () => {
  seen = []; fake = client()
  await n.listNotifications()
  assert.ok(!JSON.stringify(listCall()).includes("lt.created_at"))
})
