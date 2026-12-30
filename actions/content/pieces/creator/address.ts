"use server"

import { updateTag } from "next/cache"
import { createClient, createServiceRoleClient } from "@/lib/supabase/server"
import { checkRateLimit } from "@/lib/rate-limit.server"
import { slugify } from "@/actions/content/helpers"
import { UserError } from "@/lib/user-error"

const WHY: Record<string, string> = {
  taken: "Another piece already uses that address. Try a different one.",
  not_found: "Only the author can change this piece's address.",
  held: "This piece is under review, so its address can't change.",
  bad_slug: "Use 3 to 80 letters, numbers and dashes.",
}

// The author picks a piece's address. A live piece's old address keeps redirecting (piece_old_slugs).
export async function setPieceSlug(pieceId: string, wanted: string) {
  const { data } = await (await createClient()).auth.getUser()
  if (!data?.user) throw new UserError("Sign in first.")
  const slug = slugify(String(wanted ?? "")).replace(/-$/, "")
  if (slug.length < 3) throw new UserError(WHY.bad_slug)
  // Every change of a live piece reserves an address for good, so nobody gets to collect them.
  if (!(await checkRateLimit("piece_slug", data.user.id, 20, 3600)).ok)
    throw new UserError("Too many address changes. Try again in an hour.")
  const db = await createServiceRoleClient()
  const { error } = await db.rpc("set_piece_slug", { p_user: data.user.id, p_piece: pieceId, p_slug: slug })
  if (error) {
    if (!WHY[error.message]) console.error("[piece address]", error)
    throw new UserError(WHY[error.message] ?? "Couldn't change the address. Try again.")
  }
  updateTag("public")
  return { slug }
}
