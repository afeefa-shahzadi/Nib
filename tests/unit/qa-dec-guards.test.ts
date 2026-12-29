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
  await mutations.bulkUpdatePieces({ data: { ids: ["p1"], patch: { status: "scheduled" } } }).catch(() => {})
  assert.equal(consentChecks, 1)
  consentChecks = 0
  await mutations.updatePiece({ data: { id: "p1", status: "scheduled" } }).catch(() => {})
  assert.equal(consentChecks, 1)
})

test("an untitled or empty piece can't be published or scheduled", async () => {
  fake = makeFakeClient(({ table }: ResolveCtx): any =>
    table === "blocks" ? { data: [{ type: "paragraph", content: { text: "" } }] } : { data: { title: "Untitled piece" } }, "u1")
  await assert.rejects(mutations.updatePiece({ data: { id: "p1", status: "published" } }), /title/)
  await assert.rejects(mutations.updatePiece({ data: { id: "p1", status: "published", title: "Real" } }), /empty/)
  await assert.rejects(mutations.bulkUpdatePieces({ data: { ids: ["p1"], patch: { status: "scheduled" } } }), /title/)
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

test("a captured sponsorship payment activates once and credits the author once", async () => {
  let status = "pending"
  fake = makeFakeClient(({ table, op }: ResolveCtx): any => {
    if (table === "sponsorships" && op === "select")
      return { data: { id: "s1", status, amount_paise: 100000, piece: { author_id: "a1" } } }
    if (table === "sponsorships" && op === "update") {
      if (status !== "pending") return { data: null }
      status = "active"
      return { data: { id: "s1" } }
    }
    if (op === "rpc") return { data: null, error: { code: "42883" } }
    return { data: null, error: null }
  }, null)
  await sponsor.activateSponsorship(fake as any, "order_1", "pay_1")
  await sponsor.activateSponsorship(fake as any, "order_1", "pay_1")
  const credits = fake.calls.filter((c: any) => c.table === "earnings_ledger" && c.op === "insert")
  assert.equal(status, "active")
  assert.equal(credits.length, 1)
})

test("activateSponsorship ignores orders that aren't sponsorships", async () => {
  fake = makeFakeClient(() => ({ data: null, error: null }), null)
  assert.equal(await sponsor.activateSponsorship(fake as any, "order_x", "pay_x"), null)
})

test("an org subscription needs a whole number of seats, at least one", async () => {
  const subs = await import("@/actions/subscriptions")
  fake = makeFakeClient(({ table }: ResolveCtx): any =>
    table === "org_members" ? { data: { role: "owner" } } : { data: null }, "u1", "u1@x.test")
  for (const seats of [0, -3, 2.5, NaN]) {
    await assert.rejects(subs.createOrgSubscription({ data: { org_id: "o1", seats, currency: "INR" } }), /seats/)
  }
})

test("a piece's visibility can be set to members only, and only to known values", async () => {
  fake = makeFakeClient((): any => ({ data: { id: "p1", author_id: "u1", status: "published", visibility: "public", title: "T", slug: "t" } }), "u1")
  await mutations.updatePiece({ data: { id: "p1", visibility: "members_only" } })
  const upd = fake.calls.find((c: any) => c.table === "content_objects" && c.op === "update") as any
  assert.equal(upd.vals.visibility, "members_only")
  for (const visibility of ["member", "cohort", "anything"]) {
    await assert.rejects(mutations.updatePiece({ data: { id: "p1", visibility } }), /visibility/i)
  }
})

test("bulk edits refuse unknown visibility values", async () => {
  fake = makeFakeClient((): any => ({ data: [{ id: "p1", author_id: "u1" }] }), "u1")
  await assert.rejects(mutations.bulkUpdatePieces({ data: { ids: ["p1"], patch: { visibility: "member" } } }), /visibility/i)
})
