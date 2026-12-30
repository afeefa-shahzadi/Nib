import { NextResponse } from "next/server"
import { createServiceRoleClient } from "@/lib/supabase/server"
import { getTransporter } from "@/lib/email"
import { sendDigests } from "@/lib/digest.server"

export const dynamic = "force-dynamic"
export const maxDuration = 60

// Daily (vercel.json): the weekly email, for readers whose last one was a week ago.
export async function GET(request: Request) {
  // Fail closed: an unset CRON_SECRET must not leave this route public.
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret) return NextResponse.json({ error: "Cron not configured" }, { status: 500 })
  if (request.headers.get("authorization") !== `Bearer ${cronSecret}`)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const transporter = await getTransporter()
  if (!transporter) return NextResponse.json({ error: "Email not configured" }, { status: 500 })
  try {
    return NextResponse.json({ success: true, ...(await sendDigests(await createServiceRoleClient(), transporter, Date.now() + 45_000)) })
  } catch (err) {
    console.error("[Cron Digest]", err)
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 })
  }
}
