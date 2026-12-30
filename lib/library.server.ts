import type { SupabaseClient } from "@supabase/supabase-js"

// The Library page: what a reader saved, opened, highlighted and noted. Callers pass the
// service-role client, so the user id must come from a verified session.
export const LIBRARY_TABS = ["saved", "history", "highlights", "notes"] as const
export type LibraryTab = (typeof LIBRARY_TABS)[number]
export const LIBRARY_PAGE = 20

const PIECE = "id, title, slug, status, visibility, author:profiles!content_objects_author_id_profiles_id_fk(handle, display_name)"

type Piece = {
  id: string
  title: string | null
  slug: string
  status: string
  visibility: string
  author: { handle: string | null; display_name: string | null } | null
}
export type LibraryRow = {
  id: string
  at: string
  /** null: unpublished, private or gone. Its title isn't theirs to see any more. */
  piece: { id: string; title: string; href: string; by: string } | null
  pieceId: string
  text?: string
  notes?: string[]
}

export function openPiece(p: Piece | null): LibraryRow["piece"] {
  if (!p || p.status !== "published" || p.visibility === "private" || !p.author?.handle) return null
  return { id: p.id, title: p.title || "Untitled piece", href: `/u/${p.author.handle}/${p.slug}`, by: p.author.display_name || p.author.handle }
}

export async function libraryPage(db: SupabaseClient, userId: string, tab: LibraryTab, page: number): Promise<{ rows: LibraryRow[]; hasMore: boolean }> {
  const from = page * LIBRARY_PAGE
  const query =
    tab === "saved"
      ? db.from("saves").select(`id, at:created_at, piece:content_objects(${PIECE}), pieceId:content_object_id`).eq("user_id", userId).order("created_at", { ascending: false })
      : tab === "history"
        ? db.from("reading_history").select(`at:last_read_at, piece:content_objects(${PIECE}), pieceId:content_object_id`).eq("user_id", userId).order("last_read_at", { ascending: false })
        : tab === "highlights"
          ? db.from("reader_highlights").select(`id, at:created_at, text:text_content, notes:reader_annotations(note, user_id), piece:content_objects(${PIECE}), pieceId:piece_id`).eq("user_id", userId).order("created_at", { ascending: false })
          : db.from("reader_annotations").select(`id, at:created_at, note, highlight:reader_highlights!inner(id, text:text_content, pieceId:piece_id, piece:content_objects(${PIECE}))`).eq("user_id", userId).order("created_at", { ascending: false })
  const { data, error } = await query.range(from, from + LIBRARY_PAGE) // one extra row tells if there is more
  if (error) throw error
  const found = (data ?? []) as unknown as Record<string, unknown>[]
  const rows = found.slice(0, LIBRARY_PAGE).map((r): LibraryRow => {
    const src = (tab === "notes" ? r.highlight : r) as { text?: string; pieceId: string; piece: Piece | null }
    return {
      id: (r.id as string) ?? src.pieceId,
      at: r.at as string,
      pieceId: src.pieceId,
      piece: openPiece(src.piece),
      text: src.text,
      notes: tab === "notes" ? [r.note as string] : (r.notes as { note: string; user_id: string }[] | undefined)?.filter((n) => n.user_id === userId).map((n) => n.note),
    }
  })
  // Saved into two lists is still one piece.
  const seen = new Set<string>()
  return { hasMore: found.length > LIBRARY_PAGE, rows: tab === "saved" ? rows.filter((r) => !seen.has(r.pieceId) && seen.add(r.pieceId)) : rows }
}
