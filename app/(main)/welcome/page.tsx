/* eslint-disable @typescript-eslint/no-explicit-any */
import { redirect } from "next/navigation"
import { createAdminClient, createClient } from "@/lib/supabase/server"
import { safeRedirect } from "@/lib/safe-redirect"
import { WelcomeClient } from "./welcome-client"

export const metadata = { title: "Welcome to Nib" }

export default async function WelcomePage(props: { searchParams: Promise<{ next?: string }> }) {
  const { next: rawNext } = await props.searchParams
  const next = safeRedirect(rawNext ?? "", undefined, "/feed")
  const { data } = await (await createClient()).auth.getUser()
  if (!data.user) redirect(`/login?redirect=${encodeURIComponent("/welcome")}`)
  const admin = await createAdminClient()
  const { data: me } = await admin.from("profiles").select("onboarded_at").eq("id", data.user.id).maybeSingle()
  if (me?.onboarded_at) redirect(next)

  const [{ data: stats }, { data: recent }] = await Promise.all([
    admin
      .from("user_stats")
      .select("user_id, followers_count, profile:profiles!inner(id, handle, display_name, bio, avatar_url, hide_from_leaderboard)")
      .neq("user_id", data.user.id)
      .gt("pieces_written", 0)
      .order("followers_count", { ascending: false })
      .limit(12),
    admin
      .from("content_objects")
      .select("tags")
      .eq("status", "published")
      .eq("visibility", "public")
      .order("published_at", { ascending: false })
      .limit(300),
  ])

  const writers = (stats ?? [])
    .map((s: any) => s.profile)
    .filter((p: any) => p?.handle && !p.hide_from_leaderboard)
  const counts = new Map<string, number>()
  for (const r of recent ?? []) for (const t of (r as any).tags ?? []) counts.set(t, (counts.get(t) ?? 0) + 1)
  const tags = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([t]) => t)

  return <WelcomeClient writers={writers} tags={tags} next={next} />
}
