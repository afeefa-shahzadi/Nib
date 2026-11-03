/* eslint-disable @typescript-eslint/no-explicit-any */
// Studio debates: the writer sees every room on their pieces and can edit a
// room's title and prompt (never who can join).
import { test, before, mock } from "node:test"
import assert from "node:assert/strict"
import { makeFakeClient, ResolveCtx } from "./fake-supabase"

let currentFake: ReturnType<typeof makeFakeClient>
mock.module("@/lib/supabase/server", {
  namedExports: {
    createAdminClient: async () => currentFake,
    createClient: async () => currentFake,
    createServiceRoleClient: async () => currentFake,
  },
})
mock.module("@/lib/parental-consent", { namedExports: { assertCanPost: async () => {} } })

let debate: typeof import("@/actions/debate")
before(async () => {
  debate = await import("@/actions/debate")
})

const room = { id: "r1", created_by: "author", access_mode: "public" }
const updates = (f: any) => f.calls.filter((c: any) => c.table === "debate_rooms" && c.op === "update")

test("the room's creator can change its title and prompt, and nothing else", async () => {
  currentFake = makeFakeClient(({ table }: ResolveCtx): any =>
    table === "debate_rooms" ? { data: room, error: null } : { data: null }, "author")
  await debate.updateRoom({ data: { id: "r1", title: "  New title ", prompt: "", access_mode: "invite" } })
  const u = updates(currentFake)
  assert.equal(u.length, 1)
  assert.deepEqual(u[0].vals, { title: "New title", prompt: null })
})

test("someone else can't edit the room, and a blank title is refused", async () => {
  currentFake = makeFakeClient(({ table }: ResolveCtx): any =>
    table === "debate_rooms" ? { data: room, error: null } : { data: null }, "u2")
  await assert.rejects(debate.updateRoom({ data: { id: "r1", title: "x" } }), /Not authorized/)
  currentFake = makeFakeClient(({ table }: ResolveCtx): any =>
    table === "debate_rooms" ? { data: room, error: null } : { data: null }, "author")
  await assert.rejects(debate.updateRoom({ data: { id: "r1", title: "   " } }), /title/)
  assert.equal(updates(currentFake).length, 0)
})

test("listMyRooms returns rooms on the writer's pieces with piece, reply count and last activity", async () => {
  currentFake = makeFakeClient(({ table, filters }: ResolveCtx): any => {
    if (table === "content_objects") {
      assert.deepEqual(filters, [["author_id", "author"]])
      return { data: [{ id: "p1", title: "Piece", slug: "piece" }] }
    }
    if (table === "profiles") return { data: { handle: "ann" } }
    if (table === "debate_rooms") {
      assert.deepEqual(filters, [["in.content_object_id", ["p1"]]])
      return { data: [{ id: "r1", content_object_id: "p1", title: "R", created_at: "2026-01-01T00:00:00Z" }] }
    }
    if (table === "debate_messages")
      return { data: [
        { room_id: "r1", created_at: "2026-02-01T00:00:00Z" },
        { room_id: "r1", created_at: "2026-03-01T00:00:00Z" },
      ] }
    return { data: null }
  }, "author")
  const res: any = await debate.listMyRooms()
  assert.equal(res.handle, "ann")
  assert.equal(res.rooms[0].piece.slug, "piece")
  assert.equal(res.rooms[0].reply_count, 2)
  assert.equal(res.rooms[0].last_activity, "2026-03-01T00:00:00Z")
})
