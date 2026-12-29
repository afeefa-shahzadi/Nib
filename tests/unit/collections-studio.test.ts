/* eslint-disable @typescript-eslint/no-explicit-any */
// Studio collections: the curator edits and deletes their own collections;
// the personal "Saved" list can't be edited or deleted.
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
let col: typeof import("@/actions/monetization/collections")
before(async () => {
  col = await import("@/actions/monetization/collections")
})

const own = { id: "c1", curator_id: "me", is_personal: false }
const client = (row: any, user = "me") =>
  makeFakeClient(({ table, op }: ResolveCtx): any =>
    table === "collections" && op === "select" ? { data: row } : { data: null, error: null }, user)
const writes = (f: any, op: string) => f.calls.filter((c: any) => c.table === "collections" && c.op === op)

test("the curator can edit title, description, type and visibility, nothing else", async () => {
  fake = client(own)
  await col.updateCollection({
    data: { id: "c1", title: " Path ", description: "", collection_type: "course", is_public: false, curator_id: "x", price_paise: 999 },
  })
  assert.deepEqual(writes(fake, "update")[0].vals, {
    title: "Path", description: null, collection_type: "course", is_public: false,
  })
})

test("editing is refused for someone else's collection, the Saved list, a short title or an unknown type", async () => {
  fake = client(own, "other")
  await assert.rejects(col.updateCollection({ data: { id: "c1", title: "Okay" } }), /Not your collection/)
  fake = client({ ...own, is_personal: true })
  await assert.rejects(col.updateCollection({ data: { id: "c1", title: "Okay" } }), /Saved/)
  fake = client(own)
  await assert.rejects(col.updateCollection({ data: { id: "c1", title: "x" } }), /title/)
  await assert.rejects(col.updateCollection({ data: { id: "c1", title: "Okay", collection_type: "zine" } }), /type/)
  assert.equal(writes(fake, "update").length, 0)
})

test("delete removes your own collection but not someone else's or the Saved list", async () => {
  fake = client(own)
  await col.deleteCollection({ data: { id: "c1" } })
  assert.equal(writes(fake, "delete").length, 1)
  fake = client(own, "other")
  await assert.rejects(col.deleteCollection({ data: { id: "c1" } }), /Not your collection/)
  fake = client({ ...own, is_personal: true })
  await assert.rejects(col.deleteCollection({ data: { id: "c1" } }), /Saved/)
})

test("myCollections includes piece counts and marks the Saved list", async () => {
  fake = makeFakeClient(({ table }: ResolveCtx): any => {
    if (table === "collections") return { data: [{ id: "c1", is_personal: false }, { id: "s", is_personal: true }] }
    if (table === "collection_items") return { data: [{ collection_id: "c1" }, { collection_id: "c1" }] }
    return { data: null }
  }, "me")
  const rows: any[] = await col.myCollections()
  assert.equal(rows[0].piece_count, 2)
  assert.equal(rows[1].piece_count, 0)
  assert.equal(rows[1].is_personal, true)
})
