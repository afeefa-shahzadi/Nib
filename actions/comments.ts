"use server"
import { createAdminClient } from "@/lib/supabase/server"
import DOMPurify from "isomorphic-dompurify"

export async function listComments(args: { data?: unknown } = {}) {
  const supabaseAdmin = await createAdminClient()
  const __handler = async ({ data }: { data: { piece_id: string } }) => {
    const { data: rows, error } = await supabaseAdmin
      .from("piece_responses")
      .select("id, body, created_at, user_id, parent_id, sources")
      .eq("piece_id", data.piece_id)
      .order("created_at", { ascending: true })

    if (error) {
      if (error.code !== "42P01") { // ignore missing table
        console.error(error)
      }
      return []
    }

    if (!rows || rows.length === 0) return []
    
    // fetch profiles manually
    const userIds = [...new Set(rows.map((r: { user_id: string }) => r.user_id))]
    const { data: profiles } = await supabaseAdmin
      .from("profiles")
      .select("id, handle, display_name")
      .in("id", userIds)
      
    const pMap = new Map(profiles?.map(p => [p.id, p]))

    return rows.map((r: { user_id: string; [key: string]: unknown }) => ({
      ...r,
      author: pMap.get(r.user_id) || null
    }))
  }
  return await __handler({ data: args?.data as { piece_id: string } })
}

export async function postComment(args: { data?: unknown } = {}) {
  const supabaseAdmin = await createAdminClient()
  const { data: authData } = await supabaseAdmin.auth.getUser()

  const __handler = async ({
    data,
    userId,
  }: {
    data: { piece_id: string; body: string; parent_id?: string }
    userId: string
  }) => {
    const sanitizedBody = DOMPurify.sanitize(data.body, {
      USE_PROFILES: { html: true },
      FORBID_TAGS: ["style", "iframe", "form", "object", "embed", "link", "meta", "script"],
      FORBID_ATTR: ["style", "srcdoc", "formaction"],
    })
    
    const { error } = await supabaseAdmin.from("piece_responses").insert({
      piece_id: data.piece_id,
      user_id: userId,
      body: sanitizedBody,
      ...(data.parent_id ? { parent_id: data.parent_id } : {}),
    })
    if (error) throw new Error(error.message)
    return { success: true }
  }
  
  if (!authData?.user) throw new Error("Unauthorized")
  
  return await __handler({
    data: args?.data as { piece_id: string; body: string; parent_id?: string },
    userId: authData.user.id
  })
}
