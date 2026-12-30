import { test } from "node:test"
import assert from "node:assert/strict"
import { mergeClaps } from "@/lib/clap-merge"

test("claps tapped before the count loads are added to it", () => {
  assert.equal(mergeClaps({ server: 3, shown: 2, saved: 0, cleared: false, max: 50 }), 5)
  assert.equal(mergeClaps({ server: 3, shown: 0, saved: 0, cleared: false, max: 50 }), 3)
})
test("they stay within the limit", () => {
  assert.equal(mergeClaps({ server: 49, shown: 4, saved: 0, cleared: false, max: 50 }), 50)
})
test("removing claps before the count loads removes the old ones too", () => {
  assert.equal(mergeClaps({ server: 3, shown: 0, saved: 0, cleared: true, max: 50 }), 0)
  assert.equal(mergeClaps({ server: 3, shown: 1, saved: 0, cleared: true, max: 50 }), 1)
})
