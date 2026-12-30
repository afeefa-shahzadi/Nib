/* eslint-disable @typescript-eslint/no-explicit-any */
import { mock, test } from "node:test"
import assert from "node:assert/strict"
import JSZip from "jszip"
import { fetchAll, fetchAllFor } from "@/lib/export/fetch-all"

const table = Array.from({ length: 2300 }, (_, i) => i)
const slice = async (from: number, to: number) => ({ data: table.slice(from, Math.min(to + 1, from + 1000)), error: null })

test("reads past the 1,000-row cap, and fails rather than return part", async () => {
  assert.deepEqual(await fetchAll(slice), table)
  await assert.rejects(fetchAll(async (from) => (from ? { data: null, error: new Error("down") } : slice(0, 999))), /down/)
  const asked: number[] = []
  await fetchAllFor(table.slice(0, 250).map(String), async (ids) => (asked.push(ids.length), { data: [], error: null }))
  assert.deepEqual(asked, [100, 100, 50])
})

let user: { id: string } | null = { id: "u1" }
let allowed = true
let broken = ""
const PIECE = (status: string, visibility: string) => ({ id: "p", title: "Title", slug: "s", status, visibility, author: { handle: "nib" } })
const asked: string[] = []
const rows: Record<string, any[]> = {
  profiles: [{ id: "u1", handle: "wren", plan: "free", byok_api_key: "SECRET" }],
  content_objects: [{ id: "a", title: "One", slug: "same" }, { id: "b", title: "Two", slug: "same" }],
  blocks: [{ content_object_id: "a", type: "paragraph", content: { text: "hello" } }],
  branches: [],
  piece_responses: [{ id: "c1", body: "nice", piece: PIECE("published", "public") }],
  debate_messages: [{ id: "d1", body: "no", stance: "against", room: { piece: PIECE("published", "public") } }],
  reader_highlights: [{ id: "h1", text: "moss", notes: [{ user_id: "u1", note: "mine" }, { user_id: "other", note: "THEIRS" }], piece: PIECE("published", "private") }],
  saves: [{ id: "s1", piece: PIECE("draft", "public") }],
  piece_claps: [{ id: "k1", count: 3, piece: PIECE("published", "members_only") }],
  follows: [{ created_at: "2026", person: { handle: "nib", display_name: "Nib" } }],
  piece_response_votes: [{ vote_type: -1, comment: { id: "c9", piece: PIECE("published", "public") } }],
  poll_votes: [
    { choice: "Yes", block: { question: "Open?", piece: PIECE("published", "public") } },
    { choice: "No", block: { question: "HIDDEN QUESTION", piece: PIECE("draft", "public") } },
  ],
  collections: [{ id: "l1", title: "List" }],
  collection_items: [{ collection_id: "l1", created_at: "2026", piece: PIECE("published", "private") }],
}
const client = {
  auth: { getUser: async () => ({ data: { user } }) },
  from: (name: string) => {
    const result = () => (broken === name ? { data: null, error: new Error("down") } : { data: rows[name], error: null })
    const q: any = { select: () => q, eq: (c: string, v: string) => (asked.push(`${name}.${c}=${v}`), q), in: () => q, order: () => q, range: () => q, single: async () => ({ ...result(), data: result().data?.[0] ?? null }), then: (r: any, x: any) => Promise.resolve(result()).then(r, x) }
    return q
  },
}
mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => client, createServiceRoleClient: async () => client } })
mock.module("@/lib/rate-limit.server", { namedExports: { checkRateLimit: async () => ({ ok: allowed }) } })

test("a free account gets all of its data, without the stored API key", async () => {
  process.env.LAUNCH_FREE = "0" // payments open: the free launch isn't what lets it through
  const { GET } = await import("@/app/api/export/route")
  const res = await GET()
  assert.equal(res.status, 200)
  const zip = await JSZip.loadAsync(await res.arrayBuffer())
  const json = await zip.file("data.json")!.async("string")
  assert.equal(JSON.parse(json).content_objects.length, 2)
  assert.ok(!json.includes("SECRET"))

  // Reading activity: their own only, and no title of a piece that's no longer public.
  const d = JSON.parse(json)
  for (const t of ["piece_responses", "debate_messages", "reader_highlights", "saves", "piece_claps"])
    assert.ok(asked.includes(`${t}.user_id=u1`), t)
  assert.ok(d.comments[0].piece.url.endsWith("/u/nib/s"))
  assert.equal(d.debate_replies[0].piece.title, "Title")
  assert.equal(d.claps[0].piece.title, "Title")
  assert.deepEqual(d.highlights[0].piece, { id: "p" })
  assert.deepEqual(d.saves[0].piece, { id: "p" })
  assert.deepEqual(d.highlights[0].notes.map((n: any) => n.note), ["mine"])
  for (const q of ["follows.follower_id=u1", "piece_response_votes.user_id=u1", "poll_votes.voter=u1", "collections.curator_id=u1"]) assert.ok(asked.includes(q), q)
  assert.equal(d.following[0].person.handle, "nib")
  assert.equal(d.comment_votes[0].vote, "down")
  assert.equal(d.comment_votes[0].piece.title, "Title")
  assert.equal(d.poll_answers[0].question, "Open?")
  assert.equal(d.poll_answers[1].choice, "No")
  assert.ok(!json.includes("HIDDEN QUESTION"))
  assert.deepEqual(d.collections[0].pieces, [{ added_at: "2026", piece: { id: "p" } }])
  // Two pieces with one slug must not overwrite each other.
  assert.equal(Object.keys(zip.files).filter((f) => f.endsWith(".md")).length, 2)
})

test("signed-out, too many, and failed reads are refused", async () => {
  const { GET } = await import("@/app/api/export/route")
  broken = "blocks"
  assert.equal((await GET()).status, 500)
  broken = ""
  allowed = false
  assert.equal((await GET()).status, 429)
  user = null
  assert.equal((await GET()).status, 401)
})
