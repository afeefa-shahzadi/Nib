/* eslint-disable @typescript-eslint/no-explicit-any */
// Clap counts follow the piece: a draft or private piece reports nothing to
// people who can't open it.
import { test, before, mock } from "node:test"
import assert from "node:assert/strict"
import { makeFakeClient } from "./fake-supabase"

let fake: ReturnType<typeof makeFakeClient>
mock.module("@/lib/supabase/server", {
  namedExports: { createAdminClient: async () => fake, createClient: async () => fake, createServiceRoleClient: async () => fake },
})
let claps: typeof import("@/actions/claps")
before(async () => {
  claps = await import("@/actions/claps")
})
const ID = "11111111-1111-4111-8111-111111111111"
const world = (status: string, author = "someone", viewer: string | null = "u1") =>
  makeFakeClient(({ table, op }) => {
    if (table === "content_objects") return { data: { id: ID, status, visibility: "public", author_id: author } }
    if (op === "rpc") return { data: { total: 7, supporters: 3 } }
    return { data: null }
  }, viewer)

test("a draft's clap counts are hidden from readers", async () => {
  fake = world("draft")
  assert.deepEqual(await claps.getPieceClapStats({ data: { piece_id: ID } }), { total: 0, supporters: 0 })
})

test("a published piece's clap counts are shown", async () => {
  fake = world("published")
  assert.deepEqual(await claps.getPieceClapStats({ data: { piece_id: ID } }), { total: 7, supporters: 3 })
})
