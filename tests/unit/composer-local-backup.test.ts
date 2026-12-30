import test from "node:test"
import assert from "node:assert/strict"
import { DEFAULT_META, metaFromPiece, metaToUpdate, snapshotKey, recoveryFor } from "@/components/composer/local-backup"
import { autosaveDelay } from "@/components/composer/save-queue"
import { piecePriceProblem } from "@/lib/piece-price"
import { decodeBlock, encodeBlock, makeBlock } from "@/lib/types/composer"

const block = (text: string, id?: string) => {
  const b = makeBlock("paragraph", { text, html: `<p>${text}</p>` })
  return id ? { ...b, id, uid: id } : b
}
const meta = { ...DEFAULT_META, title: "My piece", tags: "a,b" }

test("autosave waits for a pause, but never longer than the maximum", () => {
  assert.equal(autosaveDelay(1000, 1000), 3000)
  assert.equal(autosaveDelay(1000, 5000), 3000)
  assert.equal(autosaveDelay(1000, 9500), 1500) // 10s cap at 11000
  assert.equal(autosaveDelay(1000, 60000), 0)
})

test("a price outside the range is reported, empty and in-range are fine", () => {
  assert.equal(piecePriceProblem(""), null)
  assert.equal(piecePriceProblem(" 49 "), null)
  assert.match(piecePriceProblem("5")!, /₹10 and ₹10000/)
  assert.match(piecePriceProblem("-20")!, /₹10/)
  assert.match(piecePriceProblem("abc")!, /₹10/)
})

test("a bad price is left out so the other details still save", () => {
  const u = metaToUpdate({ ...meta, price: "5", summary: "S" })
  assert.equal("price_paise" in u, false)
  assert.equal(u.summary, "S")
  assert.deepEqual(u.tags, ["a", "b"])
  assert.equal(metaToUpdate({ ...meta, price: "49" }).price_paise, 4900)
  assert.equal(metaToUpdate(meta).price_paise, null)
})

test("details survive a round trip through the server row", () => {
  const u = metaToUpdate({ ...meta, price: "49", summary: "S" })
  assert.deepEqual(metaToUpdate(metaFromPiece(u)), u)
})

test("the snapshot key ignores ids and key order, which the server changes on save", () => {
  const mine = [block("hello")]
  const enc = encodeBlock(mine[0])
  const row = { ...enc, id: "srv", content: Object.fromEntries(Object.entries(enc.content).reverse()) }
  const server = [decodeBlock(row as Parameters<typeof decodeBlock>[0])]
  assert.equal(snapshotKey(mine, meta), snapshotKey(server, { ...meta, tags: "a, b" }))
  assert.notEqual(snapshotKey(mine, meta), snapshotKey([block("hello!")], meta))
})

test("a leftover copy is dropped, restored, or offered depending on what the server holds", () => {
  const old = [block("one", "b1")]
  const newer = [block("one two", "b1")]
  const backup = { at: 1, base: snapshotKey(old, meta), blocks: newer, meta }
  assert.equal(recoveryFor(backup, newer, meta), "none") // the save did land
  assert.equal(recoveryFor(backup, old, meta), "apply") // it never landed
  assert.equal(recoveryFor(backup, [block("other", "b1")], meta), "ask") // changed elsewhere since
  assert.equal(recoveryFor(null, old, meta), "none")
})
