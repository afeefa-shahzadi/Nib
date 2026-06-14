"use server"
import { createAdminClient } from "@/lib/supabase/server"
import { ActionContext } from "@/lib/types/actions"

export async function saveBlocks(args: { data?: unknown } = {}) {
  const supabaseAdmin = await createAdminClient()
  const { data: _auth } = await supabaseAdmin.auth.getUser()
  const context: ActionContext = {
    user: _auth?.user,
    userId: _auth?.user?.id,
    supabase: supabaseAdmin,
  }

  const __handler = async ({
    data,
    context,
  }: {
    data: {
      content_object_id: string
      blocks: Array<{
        type: string
        content: unknown
        semantic_role?: string | null
        mode_visibility: unknown
        monetization_eligible: boolean
      }>
    }
    context: ActionContext
  }) => {
    // verify ownership
    const { data: piece, error: pErr } = await context.supabase
      .from("content_objects")
      .select("id, author_id")
      .eq("id", data.content_object_id)
      .maybeSingle()
    if (pErr) {
      console.error("[server]", pErr)
      throw new Error("Request failed. Please try again.")
    }
    if (!piece || piece.author_id !== context.userId)
      throw new Error("Not authorized")

    // wipe and reinsert in order
    const { error: delErr } = await context.supabase
      .from("blocks")
      .delete()
      .eq("content_object_id", data.content_object_id)
    if (delErr) {
      console.error("[server]", delErr)
      throw new Error("Request failed. Please try again.")
    }

    if (data.blocks.length === 0) return { ok: true }

    const rows = data.blocks.map((b, idx: number) => ({
      content_object_id: data.content_object_id,
      order: idx,
      type: b.type,
      content: b.content,
      semantic_role: b.semantic_role ?? null,
      mode_visibility: b.mode_visibility,
      monetization_eligible: b.monetization_eligible,
    }))

    const { error: insErr } = await context.supabase.from("blocks").insert(rows)
    if (insErr) {
      console.error("[server]", insErr)
      throw new Error("Request failed. Please try again.")
    }
    return { ok: true }
  }
  return await __handler({
    data: args?.data as {
      content_object_id: string
      blocks: Array<{
        type: string
        content: unknown
        semantic_role?: string | null
        mode_visibility: unknown
        monetization_eligible: boolean
      }>
    },
    context,
  })
}
