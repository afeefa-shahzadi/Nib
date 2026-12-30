/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, before, mock } from "node:test"
import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { makeFakeClient } from "./fake-supabase"

let fake: ReturnType<typeof makeFakeClient>
const client = async () => fake
mock.module("@/lib/supabase/server", { namedExports: { createAdminClient: client, createClient: client, createServiceRoleClient: client } })

let sitemap: any, feed: any, newsletter: any
before(async () => {
  sitemap = (await import("@/app/sitemap")).default
  feed = await import("@/app/feed.xml/route")
  newsletter = await import("@/actions/newsletter")
})

const row = { id: "p1", author_id: "u1", title: "A ]]> title", summary: "s", slug: "one", status: "published", visibility: "public", published_at: "2026-12-01T00:00:00Z", profiles: { handle: "ann", display_name: "Ann & Co <x>" } }
const setup = (reply: any) => { fake = makeFakeClient(({ table }: any): any => (table === "content_objects" ? reply : { data: [] }), "u1") }

// profiles.pinned_piece_id gives pieces and profiles more than one link, so the
// API refuses a lookup that doesn't say which one it means.
test("every author lookup on a piece names its foreign key", () => {
  const bad: string[] = []
  for (const dir of ["app", "actions", "lib", "components"])
    for (const f of readdirSync(dir, { recursive: true }) as string[]) {
      if (!/\.tsx?$/.test(f)) continue
      const src = readFileSync(`${dir}/${f}`, "utf8")
      for (const m of src.matchAll(/\bprofiles(!inner)?\s*\((?=[\s\w,]*\b(handle|display_name|id)\b)/g)) {
        const parent = [...src.slice(0, m.index).matchAll(/from\(\s*"(\w+)"|\b(content_objects)[!\w]*\s*\(/g)].at(-1)
        if ((parent?.[1] ?? parent?.[2]) === "content_objects") bad.push(`${dir}/${f}`)
      }
    }
  assert.deepEqual(bad, [])
})

test("the sitemap lists pieces and their authors, and fails loudly", async () => {
  setup({ data: [row] })
  const urls = (await sitemap()).map((e: any) => new URL(e.url).pathname)
  assert.ok(urls.includes("/u/ann/one") && urls.includes("/u/ann"))
  setup({ data: null, error: { message: "ambiguous" } })
  await assert.rejects(sitemap())
})

test("the feed stays valid XML whatever the title or author name", async () => {
  setup({ data: [row] })
  const xml = await (await feed.GET()).text()
  assert.match(xml, /\/u\/ann\/one<\/link>/)
  const outside = xml.replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "")
  assert.doesNotMatch(outside, /&(?!\w+;)|\]\]>|<x>/)
  setup({ data: null, error: { message: "ambiguous" } })
  await assert.rejects(feed.GET())
})

test("a private piece is never emailed, because the link would not open", async () => {
  setup({ data: { ...row, visibility: "private" } })
  const res = await newsletter.dispatchNewsletter({ data: { pieceId: "p1" } })
  assert.equal(res.success, false)
  assert.match(res.error, /private/i)
})
