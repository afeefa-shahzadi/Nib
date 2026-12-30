/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, before, mock } from "node:test"
import assert from "node:assert/strict"
import { makeFakeClient, type ResolveCtx } from "./fake-supabase"

let fake: ReturnType<typeof makeFakeClient>
const client = async () => fake
mock.module("@/lib/supabase/server", { namedExports: { createAdminClient: client, createClient: client, createServiceRoleClient: client } })
mock.module("@/lib/parental-consent", { namedExports: { assertCanPost: async () => {} } })
mock.module("@/lib/activity-notifications", { namedExports: { insertNotifications: async () => {}, notifyPieceMentions: async () => {} } })
mock.module("next/cache", { namedExports: { revalidatePath: () => {}, updateTag: () => {} } })

let blocks: any, mutations: any, queries: any, pendingActions: any, versions: any
before(async () => {
  blocks = await import("@/actions/content/blocks")
  mutations = await import("@/actions/content/pieces/creator/mutations")
  queries = await import("@/actions/content/pieces/creator/queries")
  versions = await import("@/actions/content/pieces/creator/versions")
  pendingActions = await import("@/actions/content/pieces/creator/pending")
})

const live = { id: "p1", author_id: "u1", title: "Live", summary: "s", canonical_thesis: null, tags: ["a"], cover_image_url: null, visibility: "public" }
const para = { id: "b1", type: "paragraph", content: { text: "words" }, mode_visibility: {}, monetization_eligible: false, is_dirty: true }
const setup = (status: string, pending: any = null, user = "u1") => {
  fake = makeFakeClient(({ table, op }: ResolveCtx): any => {
    if (table === "content_objects") return { data: { ...live, status } }
    if (table === "piece_pending_edits" && op === "select") return { data: pending }
    if (table === "piece_versions") return { data: { id: "v1", piece_id: "p1", message: "m", blocks_snapshot: [para] } }
    if (table === "blocks" && op === "select") return { data: [{ ...para, content_object_id: "p1" }] }
    return { data: null, error: null }
  }, user)
}
const writes = (table: string) => fake.calls.filter((c) => c.table === table && c.op !== "rpc") as any[]
const save = () => blocks.saveBlocks({ data: { content_object_id: "p1", blocks: [para] } })

test("saving a published piece holds the text back from readers", async () => {
  setup("published")
  assert.equal((await save()).held, true)
  assert.equal(writes("blocks").length, 0)
  assert.equal(writes("piece_pending_edits")[0].rows.blocks[0].content.text, "words")
  assert.equal("is_dirty" in writes("piece_pending_edits")[0].rows.blocks[0], false)
})

test("saving a draft still writes the piece itself", async () => {
  setup("draft")
  assert.ok(!(await save()).held)
  assert.ok(writes("blocks").some((c) => c.op === "upsert"))
})

test("published details wait, settings apply at once", async () => {
  setup("published")
  const r = await mutations.updatePiece({ data: { id: "p1", hold: true, title: "New", tags: ["a"], tips_enabled: false } })
  assert.equal(r.held, true)
  assert.equal(writes("piece_pending_edits")[0].rows.meta.title, "New")
  assert.deepEqual(writes("content_objects")[0].vals, { tips_enabled: false })
})

test("details that match the live piece leave nothing waiting", async () => {
  setup("published")
  const r = await mutations.updatePiece({ data: { id: "p1", hold: true, title: "Live", summary: "s", canonical_thesis: null, tags: ["a"], cover_image_url: null, tips_enabled: true } })
  assert.equal(r.held, false)
  assert.equal(writes("piece_pending_edits")[0].rows.meta, null)
})

test("the composer opens the waiting edits, not the live text", async () => {
  setup("published", { blocks: [{ ...para, content: { text: "newer" } }], meta: { title: "New" } })
  const r = await queries.getMyPiece({ data: { id: "p1" } })
  assert.equal(r.unpublished, true)
  assert.equal(r.piece.title, "New")
  assert.equal(r.blocks[0].content.text, "newer")
})

test("Update applies the waiting edits, only for the author and only if publishable", async () => {
  setup("published", { blocks: [para], meta: null })
  assert.deepEqual(await pendingActions.publishPieceUpdate({ data: { id: "p1" } }), { updated: true })
  assert.ok(fake.calls.some((c) => c.table === "apply_piece_update"))
  setup("published", { blocks: [{ ...para, content: { text: "" } }], meta: null })
  await assert.rejects(pendingActions.publishPieceUpdate({ data: { id: "p1" } }), /empty/)
  setup("published", { blocks: [para], meta: null }, "u2")
  await assert.rejects(pendingActions.publishPieceUpdate({ data: { id: "p1" } }), /authorized/)
  await assert.rejects(pendingActions.discardPieceEdits({ data: { id: "p1" } }), /authorized/)
})

test("unpublishing from the composer keeps the waiting edits in the draft", async () => {
  setup("published", { blocks: [para], meta: null })
  await mutations.updatePiece({ data: { id: "p1", hold: true, status: "draft", title: "New" } })
  const order = fake.calls.map((c) => `${c.table}:${c.op}`)
  assert.ok(order.indexOf("content_objects:update") < order.indexOf("apply_piece_update:rpc"))
  assert.equal(writes("content_objects")[0].vals.title, "New")
})

test("restoring a version of a published piece waits for Update too", async () => {
  setup("published")
  const r = await versions.restorePieceVersion({ data: { version_id: "v1" } })
  assert.equal(writes("blocks").length, 0)
  assert.equal(r.held, true)
  assert.equal(r.blocks[0].content.text, "words")
})
