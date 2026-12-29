import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/server"
import { cleanupEmptyDrafts } from "@/lib/draft-cleanup"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret) return NextResponse.json({ error: "Cron not configured" }, { status: 500 })
  if (request.headers.get("authorization") !== `Bearer ${cronSecret}`)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  try {
    const deleted = await cleanupEmptyDrafts(await createAdminClient())
    return NextResponse.json({ success: true, count: deleted.length })
  } catch (err) {
    console.error("[Cron draft-cleanup]", err)
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 })
  }
}
