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
const rows: Record<string, any[]> = {
  profiles: [{ id: "u1", handle: "wren", plan: "free", byok_api_key: "SECRET" }],
  content_objects: [{ id: "a", title: "One", slug: "same" }, { id: "b", title: "Two", slug: "same" }],
  blocks: [{ content_object_id: "a", type: "paragraph", content: { text: "hello" } }],
  branches: [],
}
const client = {
  auth: { getUser: async () => ({ data: { user } }) },
  from: (name: string) => {
    const result = () => (broken === name ? { data: null, error: new Error("down") } : { data: rows[name], error: null })
    const q: any = { select: () => q, eq: () => q, in: () => q, order: () => q, range: () => q, single: async () => ({ ...result(), data: result().data?.[0] ?? null }), then: (r: any, x: any) => Promise.resolve(result()).then(r, x) }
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
