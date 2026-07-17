"use server"

import { createAdminClient } from "@/lib/supabase/server"

// Asserts the caller has the 'admin' role. Returns the admin client + caller id.
async function requireAdmin() {
  const supabaseAdmin = await createAdminClient()
  const { data: authData } = await supabaseAdmin.auth.getUser()
  const userId = authData?.user?.id
  if (!userId) throw new Error("Unauthorized")

  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
  if (error || !(data ?? []).some((r: { role: string }) => r.role === "admin")) {
    throw new Error("Unauthorized")
  }
  return { supabaseAdmin, userId }
}

export async function listReports(status?: string) {
  const { supabaseAdmin } = await requireAdmin()

  const { data: reports, error } = await supabaseAdmin
    .from("content_reports")
    .select("id, content_object_id, user_id, reason, status, created_at, target_type, target_id")
    .eq("status", status ?? "pending")
    .order("created_at", { ascending: false })
  if (error) {
    console.error("[server] Failed to list reports:", error)
    throw new Error("Request failed. Please try again.")
  }

  // Join reported pieces + author handles (admin client, two lookups + a map).
  const pieceIds = [...new Set((reports ?? []).map((r: { content_object_id: string | null }) => r.content_object_id).filter(Boolean))]
  const pieceMap = new Map<string, { title: string; slug: string | null; status: string; author_handle: string | null }>()
  if (pieceIds.length > 0) {
    const { data: pieces } = await supabaseAdmin
      .from("content_objects")
      .select("id, title, slug, status, author_id")
      .in("id", pieceIds)
    const authorIds = [...new Set((pieces ?? []).map((p: { author_id: string }) => p.author_id))]
    const { data: authors } = authorIds.length
      ? await supabaseAdmin.from("profiles").select("id, handle").in("id", authorIds)
      : { data: [] }
    const handleById = new Map((authors ?? []).map((a: { id: string; handle: string | null }) => [a.id, a.handle]))
    for (const p of pieces ?? []) {
      pieceMap.set(p.id, {
        title: p.title,
        slug: p.slug,
        status: p.status,
        author_handle: handleById.get(p.author_id) ?? null,
      })
    }
  }

  return (reports ?? []).map((r: { content_object_id: string | null }) => ({
    ...r,
    piece: r.content_object_id ? (pieceMap.get(r.content_object_id) ?? null) : null,
  }))
}

// ponytail: not transactional; wrap in an RPC if audit-row atomicity ever matters
export async function takedownContent({
  reportId,
  contentObjectId,
  action,
}: {
  reportId?: string
  contentObjectId: string
  action: "archived" | "deleted"
}) {
  const { supabaseAdmin, userId } = await requireAdmin()

  // For CSAM/illegal content, evidence MUST be preserved and reported per
  // docs/moderation-plan.md §2.B (IT Rules / POCSO duties) BEFORE hard-deleting —
  // complete the legal-hold step first; never silently delete.
  const { error } = await supabaseAdmin
    .from("content_objects")
    .update({ status: action })
    .eq("id", contentObjectId)
  if (error) {
    console.error("[server] Takedown failed:", error)
    return { success: false, error: "Failed to update content" }
  }

  if (reportId) {
    await supabaseAdmin.from("content_reports").update({ status: "resolved" }).eq("id", reportId)
  }
  const { error: auditError } = await supabaseAdmin.from("moderation_actions").insert({
    moderator_id: userId,
    content_object_id: contentObjectId,
    report_id: reportId ?? null,
    action: action === "archived" ? "takedown_archived" : "takedown_deleted",
  })
  if (auditError) console.error("[server] Failed to write audit row:", auditError)

  return { success: true }
}

export async function dismissReport({ reportId }: { reportId: string }) {
  const { supabaseAdmin, userId } = await requireAdmin()

  const { data: report, error } = await supabaseAdmin
    .from("content_reports")
    .update({ status: "dismissed" })
    .eq("id", reportId)
    .select("content_object_id")
    .single()
  if (error) {
    console.error("[server] Dismiss failed:", error)
    return { success: false, error: "Failed to dismiss report" }
  }

  const { error: auditError } = await supabaseAdmin.from("moderation_actions").insert({
    moderator_id: userId,
    content_object_id: report?.content_object_id ?? null,
    report_id: reportId,
    action: "dismissed",
  })
  if (auditError) console.error("[server] Failed to write audit row:", auditError)

  return { success: true }
}

export async function restoreContent({ contentObjectId }: { contentObjectId: string }) {
  const { supabaseAdmin, userId } = await requireAdmin()

  const { error } = await supabaseAdmin
    .from("content_objects")
    .update({ status: "published" })
    .eq("id", contentObjectId)
  if (error) {
    console.error("[server] Restore failed:", error)
    return { success: false, error: "Failed to restore content" }
  }

  const { error: auditError } = await supabaseAdmin.from("moderation_actions").insert({
    moderator_id: userId,
    content_object_id: contentObjectId,
    action: "restored",
  })
  if (auditError) console.error("[server] Failed to write audit row:", auditError)

  return { success: true }
}
