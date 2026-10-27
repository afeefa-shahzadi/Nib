import { z } from "zod"
import { createAdminClient } from "@/lib/supabase/server"
import { SupabaseClient } from "@supabase/supabase-js"
import { isLaunchFree } from "@/lib/plan"

// Explicit column list excludes search_tsv (tsvector, not serializable)
export const CO_COLS =
  "id, author_id, title, slug, summary, canonical_thesis, status, visibility, tags, scheduled_for, published_at, created_at, updated_at, tips_enabled, sponsorship_enabled, repost_credits_required, reposted_from, is_nsfw, allow_inline_comments, cover_image_url, source_url" as const

// Resolve viewer user id (if any) from current session, without throwing.
export async function tryGetViewerId(): Promise<string | null> {
  try {
    const admin = await createAdminClient()
    const { data, error } = await admin.auth.getUser()
    if (error || !data.user) return null
    return data.user.id
  } catch {
    return null
  }
}

// Does viewer have access to monetization-gated blocks for this author?
export async function viewerHasAuthorAccess(
  viewerId: string | null,
  authorId: string
): Promise<boolean> {
  if (isLaunchFree()) return true
  if (!viewerId) return false
  if (viewerId === authorId) return true
  const admin = await createAdminClient()
  const [{ data: mem }, { data: pur }] = await Promise.all([
    admin
      .from("memberships")
      .select("id")
      .eq("user_id", viewerId)
      .eq("author_id", authorId)
      .eq("status", "active")
      .limit(1),
    admin
      .from("purchases")
      .select("id")
      .eq("user_id", viewerId)
      .eq("author_id", authorId)
      .eq("status", "paid")
      .in("kind", ["bundle", "piece"])
      .limit(1),
  ])
  return (mem?.length ?? 0) > 0 || (pur?.length ?? 0) > 0
}

export const ReadingMode = z.enum([
  "skim",
  "standard",
  "expert",
  "teach",
  "debate",
])
export type ReadingMode = z.infer<typeof ReadingMode>

export const BlockType = z.enum([
  "paragraph",
  "heading",
  "citation",
  "code",
  "callout",
  "question",
  "quote",
  "image",
  "chart",
  "exercise",
  "audio_note",
])
export const Visibility = z.enum(["public", "member", "private"])
export const Status = z.enum(["draft", "scheduled", "published", "archived"])

export const ModeVisibility = z.object({
  skim: z.boolean(),
  standard: z.boolean(),
  expert: z.boolean(),
  teach: z.boolean(),
  debate: z.boolean(),
})

export function slugify(s: string) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 80)
}

export async function ensureUserWorkspace(
  supabase: SupabaseClient,
  userId: string
): Promise<string> {
  const { data: wm } = await supabase
    .from("workspace_members")
    .select("workspace_id")
    .eq("user_id", userId)
    .limit(1)
    .maybeSingle()

  if (wm?.workspace_id) return wm.workspace_id

  const slug = `ws-${Math.random().toString(36).slice(2, 8)}`
  const { data: ws, error: wsErr } = await supabase
    .from("workspaces")
    .insert({
      owner_id: userId,
      name: "Personal Workspace",
      slug,
    })
    .select("id")
    .single()

  if (wsErr || !ws) throw new Error("Could not create personal workspace")

  const { error: wmErr } = await supabase.from("workspace_members").insert({
    workspace_id: ws.id,
    user_id: userId,
    role: "owner",
  })

  if (wmErr) throw new Error("Could not assign workspace to user")

  return ws.id
}
