import type { SupabaseClient } from "@supabase/supabase-js"
import { UserError } from "@/lib/user-error"

// Mute: I stop seeing someone; they aren't told. Block: that, and they can't follow, mention or reply to me.
// Notifications and follows are also enforced in the database (migration 20261230180000).
export type BlockKind = "mute" | "block"

/** Everyone this reader muted or blocked. Empty for guests. */
export async function hiddenPeople(db: SupabaseClient, viewerId: string | null | undefined): Promise<Set<string>> {
  if (!viewerId) return new Set()
  const { data, error } = await db.from("user_blocks").select("target_id").eq("user_id", viewerId)
  if (error) console.error("[blocks]", error)
  return new Set((data ?? []).map((r: { target_id: string }) => r.target_id))
}

/** Value for `.not("user_id", "in", …)`. The first 100 only: ids travel in the URL. Filter the rows as well. */
export const notInList = (ids: Set<string>) => `(${[...ids].slice(0, 100).join(",")})`

/** Which of these people blocked the actor. */
export async function blockedBy(db: SupabaseClient, actorId: string, people: (string | null | undefined)[]): Promise<Set<string>> {
  const ids = [...new Set(people.filter((p): p is string => !!p && p !== actorId))]
  if (!ids.length) return new Set()
  const { data, error } = await db.from("user_blocks").select("user_id").eq("target_id", actorId).eq("kind", "block").in("user_id", ids)
  if (error) {
    // Letting it through would undo someone's block.
    console.error("[blocks]", error)
    throw new UserError("Request failed. Please try again.")
  }
  return new Set((data ?? []).map((r: { user_id: string }) => r.user_id))
}

/** Stops the actor writing to anyone who blocked them. */
export async function assertNotBlocked(db: SupabaseClient, actorId: string, people: (string | null | undefined)[]) {
  if ((await blockedBy(db, actorId, people)).size) throw new UserError("You can't reply here. This person has limited who can reach them.")
}
