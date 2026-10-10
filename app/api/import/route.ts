import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { parseExportZip } from "@/lib/import/export-zip"
import { htmlToBlocks, extractTitle } from "@/lib/import/html-to-blocks"
import { createDraftWithBlocks } from "@/lib/import/create-draft"

// Import pieces from a Substack/Medium export zip, or a single article URL, into
// drafts. The migration on-ramp: removes the switching friction that otherwise
// kills adoption.
export const dynamic = "force-dynamic"
// ponytail: creates drafts sequentially within one request. Fine for a personal
// export (tens–low-hundreds of posts); move to a background job if it ever times
// out on a huge archive.
export const maxDuration = 60

const MAX_ZIP = 25 * 1024 * 1024 // 25 MB

// Block server-side fetches to internal/loopback/link-local hosts (SSRF). A
// hostname check won't stop DNS rebinding, but it's the pragmatic launch bar for
// a user-initiated fetch of their own public article.
function isPrivateHost(h: string): boolean {
  const host = h.toLowerCase().replace(/^\[|\]$/g, "")
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return true
  if (host === "::1" || host.startsWith("fe80") || host.startsWith("fc") || host.startsWith("fd")) return true
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)
  if (m) {
    const a = Number(m[1]), b = Number(m[2])
    if (a === 0 || a === 10 || a === 127) return true
    if (a === 192 && b === 168) return true
    if (a === 169 && b === 254) return true
    if (a === 172 && b >= 16 && b <= 31) return true
  }
  return false
}

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Sign in to import." }, { status: 401 })

  const form = await req.formData().catch(() => null)
  if (!form) return NextResponse.json({ error: "Invalid request." }, { status: 400 })

  const url = (form.get("url") as string | null)?.trim()
  const file = form.get("file")

  // ----- Single article URL -----
  if (url) {
    let u: URL
    try {
      u = new URL(url)
    } catch {
      return NextResponse.json({ error: "Enter a valid URL." }, { status: 400 })
    }
    if (!/^https?:$/.test(u.protocol) || isPrivateHost(u.hostname)) {
      return NextResponse.json({ error: "That URL can't be imported." }, { status: 400 })
    }
    let html: string
    try {
      const res = await fetch(u.toString(), {
        headers: { "user-agent": "MyceliumImporter/1.0" },
        redirect: "follow",
      })
      if (!res.ok)
        return NextResponse.json({ error: `Could not fetch that page (${res.status}).` }, { status: 400 })
      html = await res.text()
    } catch {
      return NextResponse.json({ error: "Could not reach that URL." }, { status: 400 })
    }
    const blocks = htmlToBlocks(html)
    if (blocks.length === 0)
      return NextResponse.json({ error: "No readable content found at that URL." }, { status: 422 })
    try {
      const draft = await createDraftWithBlocks(supabase, user.id, extractTitle(html) || u.hostname, blocks)
      return NextResponse.json({ created: 1, source: "url", drafts: [draft] })
    } catch {
      return NextResponse.json({ error: "Could not create the draft." }, { status: 500 })
    }
  }

  // ----- Export zip (Substack / Medium) -----
  if (file && typeof file !== "string") {
    if (file.size > MAX_ZIP)
      return NextResponse.json({ error: "File too large (max 25 MB)." }, { status: 413 })
    let parsed
    try {
      parsed = await parseExportZip(Buffer.from(await file.arrayBuffer()))
    } catch {
      return NextResponse.json({ error: "Couldn't read that file. Upload the .zip from your export." }, { status: 400 })
    }
    if (parsed.posts.length === 0)
      return NextResponse.json({ error: "No posts found in that export.", source: parsed.source }, { status: 422 })

    const drafts: { id: string; slug: string; title: string }[] = []
    for (const post of parsed.posts.slice(0, 200)) {
      try {
        drafts.push(await createDraftWithBlocks(supabase, user.id, post.title, post.blocks))
      } catch (e) {
        console.error("[import] draft failed:", post.sourceFile, e)
      }
    }
    return NextResponse.json({ created: drafts.length, source: parsed.source, drafts })
  }

  return NextResponse.json({ error: "Provide a .zip export or a URL." }, { status: 400 })
}
