"use server"
import { createAdminClient, createServiceRoleClient } from "@/lib/supabase/server"
import { getMyRole } from "@/actions/content/profile"
import { WAITLIST_ITEMS, type WaitlistItem } from "@/lib/waitlist"

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function joinWaitlist(args: {
  data: { item: WaitlistItem; email?: string; source?: string }
}): Promise<{ ok: true } | { error: string }> {
  const { item, email, source } = args.data
  if (!WAITLIST_ITEMS.includes(item)) return { error: "Unknown waitlist item" }

  const admin = await createAdminClient()
  const { data: auth } = await admin.auth.getUser()
  const user = auth?.user
  const addr = (user?.email ?? email ?? "").trim().toLowerCase()
  if (!EMAIL_RE.test(addr)) return { error: "Enter a valid email" }

  // RLS denies all client access to waitlist; write via service role.
  const db = await createServiceRoleClient()
  const { error } = await db.from("waitlist").upsert(
    { email: addr, user_id: user?.id ?? null, item, source: source ?? null },
    { onConflict: "email,item", ignoreDuplicates: true }
  )
  return error ? { error: "Could not join the waitlist" } : { ok: true }
}

export async function listWaitlist(): Promise<
  { item: string; count: number; recent: { email: string; created_at: string }[] }[]
> {
  if ((await getMyRole()).primary !== "admin") return []
  const db = await createServiceRoleClient()
  const { data } = await db
    .from("waitlist")
    .select("item,email,created_at")
    .order("created_at", { ascending: false })
    .limit(1000)
  const by = new Map<string, { item: string; count: number; recent: { email: string; created_at: string }[] }>()
  for (const r of (data ?? []) as { item: string; email: string; created_at: string }[]) {
    const g = by.get(r.item) ?? { item: r.item, count: 0, recent: [] }
    g.count++
    if (g.recent.length < 10) g.recent.push({ email: r.email, created_at: r.created_at })
    by.set(r.item, g)
  }
  return [...by.values()]
}
