/* eslint-disable @typescript-eslint/no-explicit-any */
// Reading history. Callers pass the service-role client, so the user id must come
// from a verified session (never from request input).

export async function recordRead(client: any, userId: string | null, pieceId: string) {
  if (!userId || !pieceId) return
  const { error } = await client
    .from("reading_history")
    .upsert(
      { user_id: userId, content_object_id: pieceId, last_read_at: new Date().toISOString() },
      { onConflict: "user_id,content_object_id" }
    )
  if (error) console.error("[reading-history]", error.message)
}

export type ContinueItem = { id: string; title: string; href: string; last_read_at: string }

export async function getContinueReading(client: any, userId: string | null, limit = 5): Promise<ContinueItem[]> {
  if (!userId) return []
  const { data, error } = await client
    .from("reading_history")
    .select(
      "last_read_at, piece:content_objects!inner(id, title, slug, status, visibility, author:profiles!content_objects_author_id_profiles_id_fk(handle))"
    )
    .eq("user_id", userId)
    .order("last_read_at", { ascending: false })
    .limit(limit * 2)
  if (error) return []
  return (data ?? [])
    .filter((r: any) => r.piece?.status === "published" && r.piece?.visibility !== "private" && r.piece?.author?.handle)
    .slice(0, limit)
    .map((r: any) => ({
      id: r.piece.id,
      title: r.piece.title || "Untitled piece",
      href: `/u/${r.piece.author.handle}/${r.piece.slug}`,
      last_read_at: r.last_read_at,
    }))
}
