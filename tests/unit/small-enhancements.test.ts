/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, before, mock } from "node:test"
import assert from "node:assert/strict"
import { makeFakeClient, ResolveCtx } from "./fake-supabase"

let fake: any
mock.module("next/cache", { namedExports: { updateTag: () => {}, unstable_cache: (f: any) => f, revalidatePath: () => {}, revalidateTag: () => {} } })
mock.module("@/lib/supabase/server", {
  namedExports: { createAdminClient: async () => fake, createClient: async () => fake, createServiceRoleClient: async () => fake },
})
mock.module("@/lib/rate-limit.server", { namedExports: { checkRateLimit: async () => ({ ok: true }) } })
const struck: any[] = []
mock.module("@/lib/restrictions", {
  namedExports: { applyStrike: async (_: any, o: any) => void struck.push(o), clearRestriction: async () => {} },
})
let canRead = true
mock.module("@/actions/debate", {
  namedExports: { listMessages: async () => { if (!canRead) throw new Error("no"); return [] } },
})

let addr: typeof import("@/actions/content/pieces/creator/address")
let moved: typeof import("@/lib/old-slug.server")
let reports: typeof import("@/actions/reports")
let mod: typeof import("@/actions/moderation")
let col: typeof import("@/actions/monetization/collections")
let hydrate: typeof import("@/lib/types/composer")
before(async () => {
  addr = await import("@/actions/content/pieces/creator/address")
  moved = await import("@/lib/old-slug.server")
  reports = await import("@/actions/reports")
  mod = await import("@/actions/moderation")
  col = await import("@/actions/monetization/collections")
  hydrate = await import("@/lib/types/composer")
})
const client = (f: (c: ResolveCtx) => any, user: string | null = "me") => makeFakeClient((c) => f(c) ?? { data: null, error: null }, user)
const of = (table: string, op: string) => fake.calls.filter((c: any) => c.table === table && c.op === op)

test("an address is tidied before it is saved, and refusals are in plain words", async () => {
  fake = client(() => undefined)
  assert.deepEqual(await addr.setPieceSlug("p1", " My New Address! "), { slug: "my-new-address" })
  await assert.rejects(addr.setPieceSlug("p1", "!!"), /3 to 80/)
  fake = client(({ op }) => (op === "rpc" ? { error: { message: "taken" } } : undefined))
  await assert.rejects(addr.setPieceSlug("p1", "taken one"), /already uses that address/)
  fake = client(() => undefined, null)
  await assert.rejects(addr.setPieceSlug("p1", "anything"), /Sign in/)
})

test("an old address leads to the live piece, never to a draft or private one", async () => {
  const at = (status: string, visibility: string) =>
    client(() => ({ data: { piece: { slug: "new", status, visibility, author: { handle: "ann" } } } }))
  fake = at("published", "public")
  assert.equal(await moved.movedPiecePath(fake, "old"), "/u/ann/new")
  fake = at("draft", "public")
  assert.equal(await moved.movedPiecePath(fake, "old"), null)
  fake = at("published", "private")
  assert.equal(await moved.movedPiecePath(fake, "old"), null)
})

test("only the curator reorders a collection", async () => {
  fake = client(({ table }) => (table === "collections" ? { data: { id: "c1", curator_id: "other", is_personal: false } } : undefined))
  await assert.rejects(col.reorderCollection("c1", ["a"]), /Not your collection/)
  assert.equal(of("reorder_collection", "rpc").length, 0)
})

test("a profile report is about the person, not a piece; you can't report yourself", async () => {
  fake = client(({ table }) => (table === "profiles" ? { data: { id: "them" } } : undefined))
  assert.equal((await reports.reportContent("p1", "spam", { type: "profile", id: "them" })).success, true)
  const row = of("content_reports", "insert")[0].rows
  assert.equal(row.content_object_id, null)
  assert.equal(row.target_type, "profile")
  assert.equal((await reports.reportContent(null, "spam", { type: "profile", id: "me" })).success, false)
})

test("a debate message is reported with its piece, and only by someone who can open the room", async () => {
  const room = ({ table }: ResolveCtx) => (table === "debate_messages" ? { data: { room_id: "r1", room: { content_object_id: "p9" } } } : undefined)
  fake = client(room)
  canRead = true
  assert.equal((await reports.reportContent(null, "spam", { type: "debate_message", id: "m1" })).success, true)
  assert.equal(of("content_reports", "insert")[0].rows.content_object_id, "p9")
  fake = client(room)
  canRead = false
  assert.equal((await reports.reportContent(null, "spam", { type: "debate_message", id: "m1" })).success, false)
  assert.equal(of("content_reports", "insert").length, 0)
})

test("a report about a person or message never takes the piece down; the message goes and its writer gets the strike", async () => {
  const admin = (type: string) => ({ table, op }: ResolveCtx) => {
    if (table === "user_roles") return { data: [{ role: "admin" }] }
    if (table === "content_reports" && op === "select") return { data: { target_type: type, target_id: "m1", content_object_id: "p9" } }
    if (table === "debate_messages" && op === "delete") return { data: { user_id: "writer", body: "<p>rude</p>" } }
  }
  for (const type of ["profile", "debate_message", "comment"]) {
    fake = client(admin(type))
    assert.equal((await mod.takedownContent({ reportId: "x", contentObjectId: "p9", action: "archived" })).success, false, type)
    assert.equal(of("content_objects", "update").length, 0)
  }
  fake = client(admin("debate_message"))
  assert.equal((await mod.removeReportedComment({ reportId: "x" })).success, true)
  assert.equal(of("debate_messages", "delete").length, 1)
  assert.equal(of("piece_responses", "delete").length, 0)
  assert.equal(struck.at(-1).authorId, "writer")
  assert.equal(struck.at(-1).what, "debate message")
  fake = client(admin("profile"))
  assert.equal((await mod.removeReportedComment({ reportId: "x" })).success, false)
})

test("a question's explanation survives loading a saved block", () => {
  const draft = hydrate.decodeBlock({ id: "b", type: "exercise", content: { exerciseType: "multiple_choice", explanation: "Because." } } as any)
  assert.equal(draft.content.explanation, "Because.")
  assert.equal((hydrate.encodeBlock(draft).content as any).explanation, "Because.")
})
