import { test } from "node:test"
import assert from "node:assert/strict"
import { saveStatus, createSaveQueue } from "@/components/composer/save-queue"

const base = { saving: false, offline: false, failed: false, savedAgo: "—" }

test("offline never claims a save", () => {
  const s = saveStatus({ ...base, offline: true, savedAgo: "just now" })
  assert.equal(s.tone, "warn")
  assert.doesNotMatch(s.label, /^Saved/)
})

test("a failed save says so, even after an earlier success", () => {
  const s = saveStatus({ ...base, failed: true, savedAgo: "1m ago" })
  assert.equal(s.label, "Couldn't save")
})

test("saving wins over everything else", () => {
  assert.equal(saveStatus({ ...base, saving: true, failed: true, offline: true }).label, "Saving…")
})

test("nothing saved this session is not reported as saved", () => {
  assert.equal(saveStatus(base).label, "No changes yet")
  assert.equal(saveStatus({ ...base, savedAgo: "5s ago" }).label, "Saved · 5s ago")
})

test("a failing save in the queue doesn't block the next one", async () => {
  const q = createSaveQueue()
  const ran: string[] = []
  void q.enqueue(async () => { throw new Error("boom") })
  await q.enqueue(async () => { ran.push("second") })
  assert.deepEqual(ran, ["second"])
})
