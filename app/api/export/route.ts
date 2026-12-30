/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server"
import { createClient, createServiceRoleClient } from "@/lib/supabase/server"
import { checkRateLimit } from "@/lib/rate-limit.server"
import { fetchAll, fetchAllFor } from "@/lib/export/fetch-all"
import { accountRecords } from "@/lib/export/account"
import { readerActivity } from "@/lib/export/activity"
import JSZip from "jszip"
import { blocksToMarkdown } from "@/lib/export/markdown"

// Free for every account: it's their own data.
export async function GET() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return new NextResponse("Unauthorized", { status: 401 })
  }

  if (!(await checkRateLimit("data_export", user.id, 10, 3600)).ok)
    return new NextResponse("You've downloaded your data several times. Try again in an hour.", { status: 429 })

  try {
    const profileId = user.id

    // Fetch the profile with the service role: sensitive columns (BYOK key,
    // DOB, disability flags, Stripe id) are revoked from the user-facing role
    // — and so is the table-level SELECT that `*` needs — while exporting
    // one's own data legitimately includes them. Scoped to the verified id.
    const admin = await createServiceRoleClient()
    const { data: profile, error } = await admin.from("profiles").select("*").eq("id", profileId).single()
    if (error) throw error
    // The stored AI key is a secret even encrypted; a download gets emailed and synced around.
    delete profile.byok_api_key

    const contentObjects = await fetchAll<any>((from, to) =>
      supabase.from("content_objects").select("*").eq("author_id", profileId).order("id").range(from, to)
    )
    const objectIds = contentObjects.map((o) => o.id as string)
    const [blocks, branches, activity, records] = await Promise.all([
      fetchAllFor<any>(objectIds, (ids, from, to) =>
        supabase.from("blocks").select("*").in("content_object_id", ids).order("content_object_id").order("order").order("id").range(from, to)
      ),
      fetchAllFor<any>(objectIds, (ids, from, to) =>
        supabase.from("branches").select("*").in("parent_object_id", ids).order("id").range(from, to)
      ),
      readerActivity(admin, profileId),
      accountRecords(admin, user, objectIds),
    ])

    const zip = new JSZip()

    // Build Export Object JSON
    const exportData = {
      version: "2.0",
      exported_at: new Date().toISOString(),
      profile,
      content_objects: contentObjects,
      blocks,
      branches,
      ...activity,
      ...records,
    }

    zip.file("data.json", JSON.stringify(exportData, null, 2))

    // Build Markdown files
    const mdFolder = zip.folder("markdown")
    if (mdFolder) {
      const used = new Set<string>()
      for (const piece of contentObjects) {
        const pieceBlocks = blocks.filter(
          (b) => b.content_object_id === piece.id
        ) as Parameters<typeof blocksToMarkdown>[1]
        const mdContent = blocksToMarkdown(piece.title, pieceBlocks)
        const name = piece.slug && !used.has(piece.slug) ? piece.slug : piece.id
        used.add(name)
        const filename = `${name}.md`
        mdFolder.file(filename, mdContent)
      }
    }

    const zipBuffer = await zip.generateAsync({ type: "uint8array" })

    return new NextResponse(zipBuffer as any as BodyInit, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="nib_export_${profile?.handle || "user"}.zip"`,
      },
    })
  } catch (error) {
    console.error("[export API] Failed to generate export", error)
    return new NextResponse("Couldn't build your download. Nothing is lost; please try again.", { status: 500 })
  }
}
