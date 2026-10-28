import { test } from "node:test"
import assert from "node:assert/strict"
import { createSaveQueue } from "@/components/composer/save-queue"

const tick = () => new Promise((r) => setTimeout(r, 5))

test("a save queued before a version restore never posts; the in-flight one finishes first", async () => {
  const q = createSaveQueue()
  const posted: string[] = []
  let releaseA!: () => void
  const aDone = new Promise<void>((r) => (releaseA = r))

  // A is in flight, B (pre-restore blocks) is queued behind it.
  void q.enqueue(async () => {
    await aDone
    posted.push("A")
  })
  await tick() // A has started (request on the wire)
  void q.enqueue(async () => {
    posted.push("B-stale")
  })

  let restoreStarted = false
  const begin = q.beginRestore().then(() => (restoreStarted = true))
  await tick()
  assert.equal(restoreStarted, false, "restore must wait for the in-flight save")
  releaseA()
  await begin
  await tick()
  assert.deepEqual(posted, ["A"], "the queued pre-restore save must be dropped")

  // While the restore runs, nothing saves.
  assert.equal(q.paused, true)
  await q.enqueue(async () => {
    posted.push("during")
  })
  assert.deepEqual(posted, ["A"])

  q.endRestore()
  await q.enqueue(async () => {
    posted.push("after")
  })
  assert.deepEqual(posted, ["A", "after"])
})
