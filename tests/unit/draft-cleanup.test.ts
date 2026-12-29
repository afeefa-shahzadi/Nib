/* eslint-disable @typescript-eslint/no-explicit-any */
import { test } from "node:test"
import assert from "node:assert/strict"
import { isAbandonedDraft, cleanupEmptyDrafts } from "../../lib/draft-cleanup"
import { makeFakeClient } from "./fake-supabase"

const NOW = Date.parse("2026-12-29T12:00:00Z")
const OLD = "2026-12-27T12:00:00Z"
const FRESH = "2026-12-29T11:00:00Z"
const empty = { type: "paragraph", content: { text: "" } }
const base = { status: "draft", title: "Untitled piece", updated_at: OLD }

test("empty untitled draft older than 24h is abandoned", () => {
  assert.equal(isAbandonedDraft(base, [empty, { type: "paragraph", content: { html: "<p> </p>" } }], NOW), true)
  assert.equal(isAbandonedDraft(base, [], NOW), true)
})

test("never flags drafts with a title, content, other blocks, recent edits or non-draft status", () => {
  assert.equal(isAbandonedDraft({ ...base, title: "My essay" }, [empty], NOW), false)
  assert.equal(isAbandonedDraft(base, [{ type: "paragraph", content: { text: "hi" } }], NOW), false)
  assert.equal(isAbandonedDraft(base, [{ type: "paragraph", content: { html: "<p>x</p>" } }], NOW), false)
  assert.equal(isAbandonedDraft(base, [{ type: "image", content: {} }], NOW), false)
  assert.equal(isAbandonedDraft({ ...base, updated_at: FRESH }, [empty], NOW), false)
  assert.equal(isAbandonedDraft({ ...base, status: "scheduled" }, [empty], NOW), false)
  assert.equal(isAbandonedDraft({ ...base, summary: "a summary" }, [empty], NOW), false)
})

test("cleanupEmptyDrafts deletes only the abandoned ids, with draft guard", async () => {
  const c = makeFakeClient(({ table, op }) => {
    if (table === "content_objects" && op === "select")
      return { data: [{ id: "a", ...base }, { id: "b", ...base }, { id: "c", ...base, title: "Kept" }] }
    if (table === "blocks") return { data: [{ content_object_id: "b", type: "paragraph", content: { text: "words" } }] }
    return { data: null }
  })
  const ids = await cleanupEmptyDrafts(c, NOW)
  assert.deepEqual(ids, ["a"])
  const del = c.calls.find((x: any) => x.op === "delete") as any
  assert.deepEqual(del.filters.find((f: any) => f[0] === "in.id")[1], ["a"])
  assert.ok(del.filters.some((f: any) => f[0] === "status" && f[1] === "draft"))
})
