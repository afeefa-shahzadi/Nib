/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, before, beforeEach, mock } from "node:test"
import assert from "node:assert/strict"
import { makeFakeClient, type ResolveCtx } from "./fake-supabase"
import { readPercent, isFullRead } from "@/lib/read-progress"

let fake: ReturnType<typeof makeFakeClient>
let earlier = 0
const client = async () => fake
mock.module("@/lib/supabase/server", { namedExports: { createAdminClient: client, createClient: client, createServiceRoleClient: client } })
let record: any
before(async () => { record = (await import("@/actions/telemetry")).recordTelemetry })
const signIn = (id: string | null) => {
  fake = makeFakeClient(({ table, op }: ResolveCtx): any => {
    if (table === "content_objects") return { data: { id: "p1", author_id: "author" } }
    if (table === "telemetry_events" && op === "select") return { data: [{ piece_id: "a" }, { piece_id: "b" }, { piece_id: "p1" }], count: earlier }
    return { data: true, error: null }
  }, id)
}
beforeEach(() => { earlier = 0 })
const inserted = () => (fake.calls.find((c: any) => c.table === "telemetry_events" && c.op === "insert") as any)?.rows
const rpcs = () => fake.calls.filter((c) => c.op === "rpc").map((c) => c.table)
const send = (event: string, extra = {}) => record({ data: { piece_id: "p1", event, ...extra } })

test("a signed-in read is saved against the reader and counts for the quest", async () => {
  signIn("reader")
  await send("view")
  assert.equal(inserted().viewer_id, "reader")
  assert.ok(rpcs().includes("tick_quest"))
})

test("the reader comes from the session, never from the request", async () => {
  signIn("reader")
  await send("view", { viewer_id: "someone-else" })
  assert.equal(inserted().viewer_id, "reader")
  signIn(null)
  await send("full_read", { viewer_id: "someone-else" })
  assert.equal(inserted().viewer_id, null)
  assert.deepEqual(rpcs(), [])
})

test("finishing a piece counts once in the lifetime total, not on every re-read", async () => {
  signIn("reader")
  await send("full_read")
  assert.ok(rpcs().includes("bump_user_stat"))
  earlier = 1
  signIn("reader")
  await send("full_read")
  assert.ok(!rpcs().includes("bump_user_stat"))
})

test("a piece that fits on the screen can be read to the end", () => {
  assert.equal(readPercent({ height: 400, top: 80, viewport: 800 }), 100)
  assert.equal(readPercent({ height: 1800, top: 0, viewport: 800 }), 0)
  assert.equal(readPercent({ height: 1800, top: -500, viewport: 800 }), 50)
  assert.equal(readPercent({ height: 1800, top: -1000, viewport: 800 }), 100)
})

test("reaching the end early still counts once enough time has passed", () => {
  assert.equal(isFullRead({ words: 330, seconds: 5 }), false)
  assert.equal(isFullRead({ words: 330, seconds: 80 }), true)
  assert.equal(isFullRead({ words: 3, seconds: 7 }), false)
  assert.equal(isFullRead({ words: 3, seconds: 8 }), true)
})
