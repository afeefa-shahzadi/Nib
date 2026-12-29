/* eslint-disable @typescript-eslint/no-explicit-any */
// Regression tests from the December QA pass: piece takeover through bulk
// updates, scheduling around the consent gate, self-sponsorship, paid poll leak.
import { test, before, beforeEach, mock } from "node:test"
import assert from "node:assert/strict"
import { makeFakeClient, ResolveCtx } from "./fake-supabase"

let fake: ReturnType<typeof makeFakeClient>
let consentChecks = 0
mock.module("@/lib/supabase/server", {
  namedExports: {
    createAdminClient: async () => fake,
    createClient: async () => fake,
    createServiceRoleClient: async () => fake,
  },
})
mock.module("@/lib/parental-consent", {
  namedExports: { assertCanPost: async () => { consentChecks++ } },
})
mock.module("next/cache", {
  namedExports: { revalidatePath: () => {}, updateTag: () => {}, revalidateTag: () => {} },
})

let mutations: typeof import("@/actions/content/pieces/creator/mutations")
let sponsor: typeof import("@/actions/monetization/payments")
let polls: typeof import("@/actions/polls")
before(async () => {
  mutations = await import("@/actions/content/pieces/creator/mutations")
  sponsor = await import("@/actions/monetization/payments")
  polls = await import("@/actions/polls")
})
beforeEach(() => {
  consentChecks = 0
  process.env.LAUNCH_FREE = "0"
})
const updates = (f: any, t: string) => f.calls.filter((c: any) => c.table === t && c.op === "update")

test("bulk update only writes status, visibility and tags (no author_id takeover)", async () => {
  fake = makeFakeClient(() => ({ data: null, error: null }), "coauthor")
  await mutations.bulkUpdatePieces({
    data: { ids: ["p1"], patch: { tags: ["a"], author_id: "coauthor", price_paise: 1, org_id: "o" } },
  })
  const u = updates(fake, "content_objects")
  assert.equal(u.length, 1)
  assert.deepEqual(u[0].vals, { tags: ["a"] })
})

test("scheduling goes through the consent gate, like publishing", async () => {
  fake = makeFakeClient(() => ({ data: null, error: null }), "u1")
  await mutations.bulkUpdatePieces({ data: { ids: ["p1"], patch: { status: "scheduled" } } })
  assert.equal(consentChecks, 1)
  consentChecks = 0
  await mutations.updatePiece({ data: { id: "p1", status: "scheduled" } }).catch(() => {})
  assert.equal(consentChecks, 1)
})

test("an author can't sponsor their own piece, and the amount must be whole paise", async () => {
  fake = makeFakeClient(({ table }: ResolveCtx): any =>
    table === "content_objects" ? { data: { author_id: "u1" } } : { data: null }, "u1")
  await assert.rejects(
    sponsor.createSponsorshipOrder({ data: { contentObjectId: "p1", amountPaise: 100000, sponsorName: "x" } }),
    /own piece/
  )
  for (const amountPaise of [NaN, 100000.5, "100000"]) {
    await assert.rejects(
      sponsor.createSponsorshipOrder({ data: { contentObjectId: "p1", amountPaise, sponsorName: "x" } as any }),
      /Minimum sponsorship/
    )
  }
})

test("a paid poll's options and tallies stay hidden from readers without access", async () => {
  const blockId = "11111111-1111-4111-8111-111111111111"
  fake = makeFakeClient(({ table }: ResolveCtx): any => {
    if (table === "blocks")
      return { data: { content_object_id: "p1", type: "exercise", monetization_eligible: true, content: { exerciseType: "poll", options: [{ text: "A" }] } } }
    if (table === "content_objects")
      return { data: { id: "p1", author_id: "a1", status: "published", visibility: "public" } }
    return { data: null }
  }, "reader")
  assert.equal(await polls.getPollResults(blockId), null)
})
