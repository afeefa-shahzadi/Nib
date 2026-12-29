/* eslint-disable @typescript-eslint/no-explicit-any */
// Deletes abandoned drafts: still titled "Untitled piece" (or blank), untouched for
// 24h, and with no block that holds anything. Any doubt keeps the draft.

const UNTITLED = new Set(["", "untitled", "untitled piece"])
const DAY_MS = 24 * 60 * 60 * 1000

function hasText(v: unknown): boolean {
  if (typeof v === "string") return v.replace(/<[^>]*>|&nbsp;/g, "").trim() !== ""
  if (Array.isArray(v)) return v.some(hasText)
  if (v && typeof v === "object") return Object.values(v).some(hasText)
  return false
}

// Only empty paragraphs count as empty; any other block type (image, poll...) is content.
export function isEmptyBlock(b: { type: string; content: unknown }) {
  return b.type === "paragraph" && !hasText(b.content)
}

export function isAbandonedDraft(
  p: { status: string; title: string | null; updated_at: string; summary?: string | null },
  blocks: { type: string; content: unknown }[],
  now = Date.now()
) {
  return (
    p.status === "draft" &&
    UNTITLED.has((p.title ?? "").trim().toLowerCase()) &&
    !hasText(p.summary ?? "") &&
    now - new Date(p.updated_at).getTime() > DAY_MS &&
    blocks.every(isEmptyBlock)
  )
}

export async function cleanupEmptyDrafts(client: any, now = Date.now()) {
  const cutoff = new Date(now - DAY_MS).toISOString()
  const { data: drafts, error } = await client
    .from("content_objects")
    .select("id, status, title, summary, updated_at")
    .eq("status", "draft")
    .in("title", ["Untitled piece", "Untitled", ""])
    .lt("updated_at", cutoff)
    .limit(500)
  if (error) throw new Error(error.message)
  if (!drafts?.length) return []
  const { data: blocks, error: bErr } = await client
    .from("blocks")
    .select("content_object_id, type, content")
    .in("content_object_id", drafts.map((d: any) => d.id))
  if (bErr) throw new Error(bErr.message)
  const byPiece = new Map<string, any[]>()
  for (const b of blocks ?? []) byPiece.set(b.content_object_id, [...(byPiece.get(b.content_object_id) ?? []), b])
  const ids = drafts.filter((d: any) => isAbandonedDraft(d, byPiece.get(d.id) ?? [], now)).map((d: any) => d.id)
  if (!ids.length) return []
  // Re-assert the draft/age guard in the delete itself in case a draft was edited meanwhile.
  const { error: dErr } = await client
    .from("content_objects")
    .delete()
    .in("id", ids)
    .eq("status", "draft")
    .lt("updated_at", cutoff)
  if (dErr) throw new Error(dErr.message)
  return ids
}
