/* eslint-disable @typescript-eslint/no-explicit-any */
// A members-only piece shows non-members its title, summary and a join prompt,
// never its blocks.
import { test, before, mock } from "node:test"
import assert from "node:assert/strict"
import { makeFakeClient } from "./fake-supabase"

let fake: ReturnType<typeof makeFakeClient>
mock.module("@/lib/supabase/server", {
  namedExports: { createAdminClient: async () => fake, createClient: async () => fake, createServiceRoleClient: async () => fake },
})
let pub: typeof import("@/actions/content/pieces/public")
before(async () => {
  pub = await import("@/actions/content/pieces/public")
})
const piece = { id: "p1", author_id: "a1", title: "Deep dive", summary: "Why it matters", slug: "deep-dive", status: "published", visibility: "members_only" }

test("a non-member gets the join prompt, not the piece", async () => {
  process.env.LAUNCH_FREE = "0"
  fake = makeFakeClient(({ table }) => {
    if (table === "content_objects") return { data: piece }
    if (table === "profiles") return { data: { handle: "writer", display_name: "Writer" } }
    return { data: [] }
  }, null as any)
  const res: any = await pub.getPieceBySlug({ data: { slug: "deep-dive" } })
  assert.equal(res.restricted, "members")
  assert.equal(res.title, "Deep dive")
  assert.equal(res.summary, "Why it matters")
  assert.equal(res.handle, "writer")
  assert.equal(res.blocks, undefined)
  assert.ok(!fake.calls.some((c: any) => c.table === "blocks"))
  delete process.env.LAUNCH_FREE
})
