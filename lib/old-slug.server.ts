import type { SupabaseClient } from "@supabase/supabase-js"

// Where a renamed piece lives now, or null. Only for live pieces: a draft's new address isn't public.
export async function movedPiecePath(db: SupabaseClient, oldSlug: string): Promise<string | null> {
  const { data, error } = await db
    .from("piece_old_slugs")
    .select("piece:content_objects(slug, status, visibility, author:profiles!content_objects_author_id_profiles_id_fk(handle))")
    .eq("slug", oldSlug)
    .maybeSingle()
  if (error) console.error("[old address]", error)
  const p = data?.piece as unknown as { slug: string; status: string; visibility: string; author: { handle: string | null } | null } | null
  if (!p?.author?.handle || p.status !== "published" || p.visibility === "private") return null
  return `/u/${p.author.handle}/${p.slug}`
}
