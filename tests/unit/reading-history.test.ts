/* eslint-disable @typescript-eslint/no-explicit-any */
import { test } from "node:test"
import assert from "node:assert/strict"
import { recordRead, getContinueReading } from "../../lib/reading-history.server"
import { makeFakeClient } from "./fake-supabase"

test("recordRead upserts for the signed-in reader only", async () => {
  const c = makeFakeClient(() => ({ error: null }))
  await recordRead(c, null, "p1")
  assert.equal(c.calls.length, 0)
  await recordRead(c, "u1", "p1")
  const up = c.calls[0] as any
  assert.equal(up.table, "reading_history")
  assert.equal(up.rows.user_id, "u1")
  assert.equal(up.opts.onConflict, "user_id,content_object_id")
})

test("getContinueReading scopes to the user and drops unpublished pieces", async () => {
  let filters: any[] = []
  const piece = (id: string, status: string) => ({
    last_read_at: "2026-12-29",
    piece: { id, title: "T", slug: id, status, visibility: "public", author: { handle: "h" } },
  })
  const c = makeFakeClient((ctx) => {
    filters = ctx.filters
    return { data: [piece("a", "published"), piece("b", "draft")] }
  })
  assert.deepEqual(await getContinueReading(c, null), [])
  const rows = await getContinueReading(c, "u1")
  assert.deepEqual(filters, [["user_id", "u1"]])
  assert.deepEqual(rows.map((r) => r.href), ["/u/h/a"])
})
