"use server"
import { updateTag } from "next/cache"
import { createClient, createServiceRoleClient } from "@/lib/supabase/server"
import { applyPending, readPending } from "@/lib/content/pending-edits"
import { publishProblem } from "@/lib/content/publishable"
import { assertCanPost } from "@/lib/parental-consent"
import { assertNotRestricted } from "@/lib/restrictions"
import { notifyPieceMentions } from "@/lib/activity-notifications"
import { UserError } from "@/lib/user-error"

async function ownPiece(id: string) {
  const { data } = await (await createClient()).auth.getUser()
  if (!data?.user) throw new UserError("Sign in first.")
  const svc = await createServiceRoleClient()
  const { data: piece } = await svc
    .from("content_objects")
    .select("id, author_id, status, title")
    .eq("id", id)
    .maybeSingle()
  if (!piece || piece.author_id !== data.user.id) throw new UserError("Not authorized")
  return { svc, piece, userId: data.user.id }
}

/** Make the waiting edits to a published piece live. */
export async function publishPieceUpdate(args: { data: { id: string } }) {
  const { svc, piece, userId } = await ownPiece(args.data.id)
  if (piece.status !== "published") throw new UserError("This piece isn't published.")
  const pending = await readPending(svc, piece.id)
  if (!pending) return { updated: false }

  await assertCanPost(userId)
  await assertNotRestricted(svc, userId, "publish")
  const blocks =
    pending.blocks ??
    (await svc.from("blocks").select("type, content").eq("content_object_id", piece.id)).data ??
    []
  const problem = publishProblem((pending.meta?.title as string | undefined) ?? piece.title, blocks)
  if (problem) throw new UserError(problem.replace("publishing", "updating"))

  await applyPending(svc, piece.id)
  await notifyPieceMentions(svc, piece.id)
  updateTag("public")
  return { updated: true }
}

/** Throw the waiting edits away; the published piece stays as it is. */
export async function discardPieceEdits(args: { data: { id: string } }) {
  const { svc, piece } = await ownPiece(args.data.id)
  const { error } = await svc.from("piece_pending_edits").delete().eq("piece_id", piece.id)
  if (error) {
    console.error("[server]", error)
    throw new UserError("Couldn't discard the changes. Please try again.")
  }
  return { ok: true }
}
