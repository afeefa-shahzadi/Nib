"use server"
import { createAdminClient, createClient } from "@/lib/supabase/server"
import { checkRateLimit } from "@/lib/rate-limit.server"
import type { BlockKind } from "@/lib/blocks.server"
import { UserError } from "@/lib/user-error"

async function me() {
  const { data } = await (await createClient()).auth.getUser()
  return data?.user?.id ?? null
}

export async function getMyBlock(targetId: string): Promise<BlockKind | null> {
  const userId = await me()
  if (!userId) return null
  const db = await createAdminClient()
  const { data } = await db.from("user_blocks").select("kind").eq("user_id", userId).eq("target_id", targetId).maybeSingle()
  return (data?.kind as BlockKind) ?? null
}

/** Mute, block, or null to undo either. */
export async function setBlock(targetId: string, kind: BlockKind | null) {
  const userId = await me()
  if (!userId) throw new UserError("Sign in first.")
  if (kind !== null && kind !== "mute" && kind !== "block") throw new UserError("Choose mute or block.")
  if (targetId === userId) throw new UserError("You can't mute or block yourself.")
  if (!(await checkRateLimit("user-block", userId, 60, 3600)).ok) throw new UserError("That's a lot of changes. Try again later.")
  const db = await createAdminClient()
  const fail = (error: unknown) => {
    console.error("[blocks]", error)
    return new UserError("Request failed. Please try again.")
  }
  if (!kind) {
    const { error } = await db.from("user_blocks").delete().eq("user_id", userId).eq("target_id", targetId)
    if (error) throw fail(error)
    return { kind }
  }
  const { error } = await db.from("user_blocks").upsert({ user_id: userId, target_id: targetId, kind }, { onConflict: "user_id,target_id" })
  if (error) throw error.code === "23503" ? new UserError("That person doesn't exist.") : fail(error)
  if (kind === "block") {
    // Saved first, so they can't follow again in between.
    for (const [author_id, follower_id] of [[userId, targetId], [targetId, userId]]) {
      const { error } = await db.from("follows").delete().eq("author_id", author_id).eq("follower_id", follower_id)
      if (error) throw fail(error)
    }
  }
  return { kind }
}

export type BlockedPerson = { id: string; kind: BlockKind; handle: string | null; display_name: string; avatar_url: string | null }

export async function listMyBlocks(): Promise<BlockedPerson[]> {
  const userId = await me()
  if (!userId) return []
  const db = await createAdminClient()
  const { data, error } = await db
    .from("user_blocks")
    .select("kind, person:profiles!user_blocks_target_id_fkey(id, handle, display_name, avatar_url)")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
  if (error) {
    console.error("[blocks]", error)
    throw new UserError("Request failed. Please try again.")
  }
  return (data ?? []).map((r) => ({ ...(r.person as unknown as Omit<BlockedPerson, "kind">), kind: r.kind as BlockKind }))
}
