import type { SupabaseClient } from "@supabase/supabase-js"
import { SITE_URL } from "@/lib/brand"
import { fetchAll } from "@/lib/export/fetch-all"

const PIECE = "piece:content_objects(id, title, slug, status, visibility, author:profiles!author_id(handle))"

type Piece = { id: string; title: string | null; slug: string | null; status: string; visibility: string; author: { handle: string | null } | null }
type Row = Record<string, unknown> & { piece: Piece | null }

// Someone else's piece may since have been unpublished or made private: then only its id is ours to give.
function pieceRef(p: Piece | null) {
  if (!p) return null
  if (p.status !== "published" || !["public", "members_only"].includes(p.visibility)) return { id: p.id }
  return { id: p.id, title: p.title, url: p.slug && p.author?.handle ? `${SITE_URL}/u/${p.author.handle}/${p.slug}` : null }
}

// What a person did as a reader. `db` is the service role, so every query must name the user:
// only their own words and actions, never the replies, claps or notes of others.
export async function readerActivity(db: SupabaseClient, userId: string) {
  const mine = (table: string, columns: string) =>
    fetchAll<Row>((from, to) =>
      db.from(table).select(columns).eq("user_id", userId).order("created_at").order("id").range(from, to) as unknown as PromiseLike<{ data: unknown[] | null; error: unknown }>
    ).then((rows) => rows.map((r): Record<string, unknown> => ({ ...r, piece: pieceRef(r.piece) })))

  const [comments, debate, highlights, saves, claps] = await Promise.all([
    mine("piece_responses", `id, body, quoted_text, reply_to:parent_id, created_at, edited_at, ${PIECE}`),
    mine("debate_messages", `id, body, stance, created_at, room:debate_rooms(${PIECE})`),
    mine("reader_highlights", `id, text:text_content, created_at, notes:reader_annotations(user_id, note, created_at), ${PIECE}`),
    mine("saves", `id, created_at, collection:collections(title), ${PIECE}`),
    mine("piece_claps", `id, count, created_at, updated_at, ${PIECE}`),
  ])
  return {
    comments,
    debate_replies: debate.map(({ room, ...r }) => ({ ...r, piece: pieceRef((room as { piece: Piece | null } | null)?.piece ?? null) })),
    highlights: highlights.map((h) => ({
      ...h,
      notes: (h.notes as { user_id: string; note: string; created_at: string }[]).filter((n) => n.user_id === userId).map(({ note, created_at }) => ({ note, created_at })),
    })),
    saves,
    claps,
  }
}
