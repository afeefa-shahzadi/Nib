import type { SupabaseClient } from "@supabase/supabase-js"
import { SITE_URL } from "@/lib/brand"
import { fetchAll, fetchAllFor } from "@/lib/export/fetch-all"

export const PIECE = "piece:content_objects(id, title, slug, status, visibility, author:profiles!author_id(handle))"

export type Piece = { id: string; title: string | null; slug: string | null; status: string; visibility: string; author: { handle: string | null } | null }
export type Row = Record<string, unknown> & { piece: Piece | null }

// Someone else's piece may since have been unpublished or made private: then only its id is ours to give.
export function pieceRef(p: Piece | null): { id: string; title?: string | null; url?: string | null } | null {
  if (!p) return null
  if (p.status !== "published" || !["public", "members_only"].includes(p.visibility)) return { id: p.id }
  return { id: p.id, title: p.title, url: p.slug && p.author?.handle ? `${SITE_URL}/u/${p.author.handle}/${p.slug}` : null }
}

// Every row of a table that belongs to one person.
export const ownRows = (db: SupabaseClient, userId: string, table: string, columns: string, owner: string, order: string[]) =>
  fetchAll<Row>((from, to) =>
    order.reduce((q, key) => q.order(key), db.from(table).select(columns).eq(owner, userId)).range(from, to) as unknown as PromiseLike<{ data: unknown[] | null; error: unknown }>
  )

// What a person did as a reader. `db` is the service role, so every query must name the user:
// only their own words and actions, never the replies, claps or notes of others.
export async function readerActivity(db: SupabaseClient, userId: string) {
  const mine = (table: string, columns: string, owner = "user_id", key = "id") =>
    ownRows(db, userId, table, columns, owner, ["created_at", key]).then((rows) => rows.map((r): Record<string, unknown> => ({ ...r, piece: pieceRef(r.piece) })))

  const [comments, debate, highlights, saves, claps, following, votes, polls, collections] = await Promise.all([
    mine("piece_responses", `id, body, quoted_text, reply_to:parent_id, created_at, edited_at, ${PIECE}`),
    mine("debate_messages", `id, body, stance, created_at, room:debate_rooms(${PIECE})`),
    mine("reader_highlights", `id, text:text_content, created_at, notes:reader_annotations(user_id, note, created_at), ${PIECE}`),
    mine("saves", `id, created_at, collection:collections(title), ${PIECE}`),
    mine("piece_claps", `id, count, created_at, updated_at, ${PIECE}`),
    mine("follows", "created_at, person:profiles!author_id(handle, display_name)", "follower_id"),
    mine("piece_response_votes", `vote_type, created_at, comment:piece_responses(id, ${PIECE})`),
    mine("poll_votes", `choice, created_at, block:blocks(question:content->>prompt, ${PIECE})`, "voter", "block_id"),
    mine("collections", "id, title, description, collection_type, is_public, price_paise, created_at", "curator_id"),
  ])
  const items = await fetchAllFor<{ collection_id: string; created_at: string; piece: Piece | null }>(
    collections.map((c) => c.id as string),
    (ids, from, to) => db.from("collection_items").select(`collection_id, created_at, ${PIECE}`).in("collection_id", ids).order("position", { nullsFirst: false }).order("created_at").order("id").range(from, to)
  )
  return {
    comments,
    debate_replies: debate.map(({ room, ...r }) => ({ ...r, piece: pieceRef((room as { piece: Piece | null } | null)?.piece ?? null) })),
    highlights: highlights.map((h) => ({
      ...h,
      notes: (h.notes as { user_id: string; note: string; created_at: string }[]).filter((n) => n.user_id === userId).map(({ note, created_at }) => ({ note, created_at })),
    })),
    saves,
    claps,
    following: following.map(({ created_at, person }) => ({ created_at, person })),
    comment_votes: votes.map((v) => {
      const comment = v.comment as { id: string; piece: Piece | null } | null
      return { vote: v.vote_type === 1 ? "up" : "down", created_at: v.created_at, comment_id: comment?.id ?? null, piece: pieceRef(comment?.piece ?? null) }
    }),
    poll_answers: polls.map((p) => {
      const block = p.block as { question: string | null; piece: Piece | null } | null
      const piece = pieceRef(block?.piece ?? null)
      // The question is the author's: it goes only while the piece is public, like the title.
      return { ...(piece && "title" in piece ? { question: block?.question ?? null } : {}), choice: p.choice, created_at: p.created_at, piece }
    }),
    collections: collections.map((c) => ({
      ...c,
      piece: undefined, // a list has many, below
      pieces: items.filter((i) => i.collection_id === c.id).map((i) => ({ added_at: i.created_at, piece: pieceRef(i.piece) })),
    })),
  }
}
