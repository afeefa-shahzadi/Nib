import { mock, test } from "node:test"
import assert from "node:assert/strict"

const calls: { authorIds: string[]; pieceIds: string[] }[] = []
let fail = false
mock.module("@/actions/reader-state", {
  namedExports: {
    getReaderState: async (q: (typeof calls)[number]) => {
      calls.push(q)
      if (fail) throw new Error("down")
      return {
        follows: Object.fromEntries(q.authorIds.map((id) => [id, { followers: 1, following: id === "a" }])),
        claps: Object.fromEntries(q.pieceIds.map((id) => [id, { total: 9, mine: 2 }])),
      }
    },
  },
})

test("buttons that ask together share one request, and later ones ask again", async () => {
  const { readFollow, readClaps } = await import("@/lib/reader-state")
  const [a, again, b, p] = await Promise.all([readFollow("a"), readFollow("a"), readFollow("b"), readClaps("p")])
  assert.deepEqual(calls, [{ authorIds: ["a", "b"], pieceIds: ["p"] }])
  assert.deepEqual([a.following, again.following, b.following, p.mine], [true, true, false, 2])

  fail = true
  await assert.rejects(readFollow("a"))
  fail = false
  assert.equal((await readFollow("a")).following, true)
  assert.equal(calls.length, 3)
})
