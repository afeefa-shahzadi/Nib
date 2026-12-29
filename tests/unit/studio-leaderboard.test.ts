/* eslint-disable @typescript-eslint/no-explicit-any */
// Studio leaderboard: hidden people and 0 XP stay off, stale streaks don't
// count, and you get your own rank even outside the list.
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
let q: typeof import("@/actions/monetization/quests")
before(async () => {
  q = await import("@/actions/monetization/quests")
})

let seen: { table: string; filters: any[]; columns?: string }[] = []
const client = (fn: (ctx: any) => any) =>
  makeFakeClient((ctx: any) => {
    seen.push({ table: ctx.table, filters: ctx.filters, columns: ctx.columns })
    return fn(ctx)
  }, "me")
const has = (table: string, key: string, val?: any) =>
  seen.some((s) => s.table === table && s.filters.some(([k, v]) => k === key && (val === undefined || v === val)))

test("XP ranking skips hidden people and 0 XP, and ranks you", async () => {
  seen = []
  fake = client(({ table, filters }) => {
    if (table !== "profiles") return { data: [] }
    if (filters.some(([k]: any) => k === "id")) return { data: { xp: 1500 } }
    if (filters.some(([k]: any) => k === "gt.xp" )) {
      const v = filters.find(([k]: any) => k === "gt.xp")[1]
      return v === 0 ? { data: [{ id: "a", xp: 3000, level: 4, handle: "a", display_name: "A" }] } : { data: null, count: 6 }
    }
    return { data: [] }
  })
  const r: any = await q.monthlyLeaderboard()
  assert.ok(has("profiles", "hide_from_leaderboard", false))
  assert.ok(has("profiles", "gt.xp", 0))
  assert.equal(r.entries.length, 1)
  assert.deepEqual(r.me, { rank: 7, points: 1500, hidden: false })
})

test("streaks only count if active today or yesterday", async () => {
  seen = []
  fake = client(() => ({ data: [] }))
  await q.streakLeaderboard()
  assert.ok(seen.some((s) => s.table === "user_stats" && s.filters.some(([k]: any) => k === "gte.last_active_date")))
  assert.ok(seen.some((s) => s.table === "user_stats" && /hide_from_leaderboard/.test(JSON.stringify(s.filters))))
})
