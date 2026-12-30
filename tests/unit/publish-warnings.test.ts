import { test } from "node:test"
import assert from "node:assert/strict"
import { publishWarnings } from "@/lib/publish-warnings"
import type { BlockDraft } from "@/lib/types/composer"

const b = (kind: string, content: object = {}) => ({ uid: kind, kind, content }) as unknown as BlockDraft

test("an empty piece is called out, whatever its empty blocks are", () => {
  for (const blocks of [[], [b("paragraph")], [b("heading", { text: " " }), b("paragraph", { html: "<p>&nbsp;</p>" })]])
    assert.match(publishWarnings(blocks)[0], /empty/)
})

test("text hidden in a block turned into an image doesn't count as content", () => {
  assert.deepEqual(publishWarnings([b("image", { text: "my words" })]).length, 2)
})

test("missing pictures and descriptions are counted", () => {
  const w = publishWarnings([b("paragraph", { text: "Hi" }), b("image"), b("image"), b("image", { imageUrl: "/a.png" })])
  assert.equal(w.length, 2)
  assert.match(w[0], /^2 image blocks/)
  assert.match(w[1], /^One picture/)
})

test("a normal piece has nothing to say", () => {
  assert.deepEqual(publishWarnings([b("paragraph", { html: "<p>Hi</p>" }), b("image", { imageUrl: "/a.png", alt: "A cat" })]), [])
  assert.deepEqual(publishWarnings([b("code", { text: "x" })]), [])
})
