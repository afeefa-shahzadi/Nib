/* eslint-disable @typescript-eslint/no-explicit-any */
// A refunded or disputed sponsorship comes down and the creator's share is
// taken back exactly once.
import { test, before, mock } from "node:test"
import assert from "node:assert/strict"
import { makeFakeClient } from "./fake-supabase"

let fake: ReturnType<typeof makeFakeClient>
mock.module("@/lib/supabase/server", {
  namedExports: { createAdminClient: async () => fake, createClient: async () => fake, createServiceRoleClient: async () => fake },
})
mock.module("@/lib/alerts", { namedExports: { alertOps: async () => {} } })
mock.module("next/cache", { namedExports: { revalidatePath: () => {}, unstable_noStore: () => {}, updateTag: () => {} } })
let pay: typeof import("@/actions/monetization/payments")
before(async () => {
  pay = await import("@/actions/monetization/payments")
})

const world = (wasActive: boolean) =>
  makeFakeClient(({ table, op }) => {
    if (table === "sponsorships" && op === "update")
      return { data: wasActive ? { id: "s1", amount_paise: 10000, piece: { author_id: "a1" } } : null }
    if (table === "profiles") return { data: { plan: "free" } }
    return { data: [] }
  })

test("refunding an active sponsorship ends it and claws back the creator's share", async () => {
  fake = world(true)
  assert.equal(await pay.reverseSponsorship(fake as any, "order_1"), true)
  const upd = fake.calls.find((c) => c.table === "sponsorships" && c.op === "update") as any
  assert.equal(upd.vals.status, "refunded")
  const led = fake.calls.find((c) => c.table === "earnings_ledger") as any
  assert.equal(led.rows.user_id, "a1")
  assert.ok(led.rows.net_paise < 0)
  assert.equal(led.rows.source, "chargeback")
})

test("a replayed refund does nothing the second time", async () => {
  fake = world(false)
  assert.equal(await pay.reverseSponsorship(fake as any, "order_1"), false)
  assert.ok(!fake.calls.some((c) => c.table === "earnings_ledger"))
})
