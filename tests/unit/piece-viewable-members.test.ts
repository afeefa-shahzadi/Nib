// A members-only piece opens for the author's members and stays closed to
// everyone else. The database value is "members_only".
import { test, before, mock } from "node:test"
import assert from "node:assert/strict"
import { makeFakeClient } from "./fake-supabase"

let member = false
const fake = makeFakeClient(({ table }) => {
  if (table === "memberships") return { data: member ? [{ id: "m1", status: "active" }] : [] }
  return { data: member ? [{ id: "x" }] : [] }
})
mock.module("@/lib/supabase/server", {
  namedExports: { createAdminClient: async () => fake, createClient: async () => fake, createServiceRoleClient: async () => fake },
})
let h: typeof import("@/actions/content/helpers")
before(async () => {
  h = await import("@/actions/content/helpers")
})
const piece = { status: "published", visibility: "members_only", author_id: "a1" }

test("a signed-out reader can't open a members-only piece once launch gating is on", async () => {
  process.env.LAUNCH_FREE = "0"
  member = false
  assert.equal(await h.isPieceViewable(piece, null), false)
})

test("an active member can open a members-only piece", async () => {
  process.env.LAUNCH_FREE = "0"
  member = true
  assert.equal(await h.isPieceViewable(piece, "u1"), true)
})

test("the free launch opens paid blocks, not members-only pieces", async () => {
  delete process.env.LAUNCH_FREE
  member = false
  assert.equal(await h.isPieceViewable(piece, null), false)
  assert.equal(await h.isPieceViewable(piece, "u1"), false)
  assert.equal(await h.viewerHasAuthorAccess(null, "a1"), true)
})

test("the author can open their members-only piece", async () => {
  assert.equal(await h.isPieceViewable(piece, "a1"), true)
})
