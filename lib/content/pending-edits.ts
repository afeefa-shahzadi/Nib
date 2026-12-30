/* eslint-disable @typescript-eslint/no-explicit-any */
// Edits to a published piece wait in piece_pending_edits until the author
// presses Update. Callers must have checked that the user owns the piece, and
// pass a service-role client: nobody else can write the table.
import { moderationMessage } from "@/lib/restrictions"
import { UserError } from "@/lib/user-error"

/** What readers read. Settings (price, tips, who can open it) apply at once. */
export const HELD_FIELDS = ["title", "summary", "canonical_thesis", "tags", "cover_image_url"] as const

export type PendingEdits = { blocks: any[] | null; meta: Record<string, unknown> | null }

export async function holdEdits(svc: any, pieceId: string, edits: Partial<PendingEdits>) {
  const { error } = await svc
    .from("piece_pending_edits")
    .upsert({ piece_id: pieceId, ...edits, updated_at: new Date().toISOString() })
  if (error) {
    console.error("[server]", error)
    throw new UserError("Couldn't save your changes. Please try again.")
  }
}

/** A piece that isn't published was saved directly; that part no longer waits. */
export async function clearHeld(svc: any, pieceId: string, part: "blocks" | "meta") {
  const { error } = await svc.from("piece_pending_edits").update({ [part]: null }).eq("piece_id", pieceId)
  if (error) console.error("[server]", error)
}

/** The client may be the author's own: RLS lets them read it. */
export async function readPending(db: any, pieceId: string): Promise<PendingEdits | null> {
  const { data } = await db.from("piece_pending_edits").select("blocks, meta").eq("piece_id", pieceId).maybeSingle()
  return data && (data.blocks || data.meta) ? { blocks: data.blocks ?? null, meta: data.meta ?? null } : null
}

export async function applyPending(svc: any, pieceId: string) {
  const { error } = await svc.rpc("apply_piece_update", { p_piece_id: pieceId })
  if (error) {
    console.error("[server]", error)
    throw new UserError(moderationMessage(error) ?? "Couldn't update the piece. Your changes are still saved.")
  }
}
