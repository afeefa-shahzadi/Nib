"use server"
import { requireAdmin } from "@/actions/moderation"
import { AUDIT_ACTIONS } from "@/lib/audit"
import { CONTACT_EMAIL, SITE_URL } from "@/lib/brand"
import { sendEmail } from "@/lib/email"
import { escapeHtml, nibButton } from "@/lib/email-layout"
import { UserError } from "@/lib/user-error"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DAY_MS = 86_400_000
const PAGE = 50

export type AdminUser = {
  id: string
  handle: string | null
  display_name: string | null
  avatar_url: string | null
  email: string | null
  created_at: string
  last_sign_in_at: string | null
  strikes: number
  restricted_until: string | null
  restricted_reason: string | null
  banned: boolean
  is_admin: boolean
  pieces: number
}

export async function findUsers(input: { q?: string; status?: "all" | "limited" } = {}): Promise<AdminUser[]> {
  const { supabaseAdmin } = await requireAdmin()
  const { data, error } = await supabaseAdmin.rpc("admin_find_users", {
    p_query: String(input.q ?? "").slice(0, 200),
    p_status: input.status === "limited" ? "limited" : "all",
    p_limit: PAGE,
  })
  if (error) {
    console.error("[admin] find users", error)
    throw new UserError("Couldn't load people. Try again.")
  }
  return (data ?? []) as AdminUser[]
}

const REFUSED: Record<string, string> = {
  target_is_admin: "That person is an admin. Remove their admin role first.",
  no_user: "That account no longer exists.",
  already_banned: "That account is already banned. Restore it first.",
}

export type AccessChange =
  | { userId: string; action: "suspend"; days: 7 | 30 | null; reason: string } // null: until an admin lifts it
  | { userId: string; action: "ban"; reason: string }
  | { userId: string; action: "restore"; reason?: string }

export async function setUserAccess(change: AccessChange) {
  const { supabaseAdmin, userId: adminId } = await requireAdmin()
  const { userId, action } = change
  if (!UUID.test(String(userId)) || !["suspend", "ban", "restore"].includes(action))
    throw new UserError("Something went wrong. Please try again.")
  if (userId === adminId) throw new UserError("You can't change your own access.")
  const reason = String(change.reason ?? "").trim()
  if (action !== "restore" && !reason) throw new UserError("Add a reason. The person will see it.")
  if (reason.length > 500) throw new UserError("Keep the reason under 500 characters.")

  let until: string | null = null
  if (change.action === "suspend") {
    if (![7, 30, null].includes(change.days)) throw new UserError("Pick how long the suspension lasts.")
    until = change.days === null ? "infinity" : new Date(Date.now() + change.days * DAY_MS).toISOString()
  }

  const { error } = await supabaseAdmin.rpc("admin_set_user_access", {
    p_admin: adminId,
    p_user: userId,
    p_action: action,
    p_until: until,
    p_reason: reason || null,
  })
  if (error) {
    const known = REFUSED[error.message]
    if (!known) console.error("[admin] set access", error)
    throw new UserError(known ?? "Couldn't change that account. Nothing was saved.")
  }

  // The change is saved; a failed email must not undo it.
  let emailed = false
  try {
    const { data } = await supabaseAdmin.auth.admin.getUserById(userId)
    const email = data?.user?.email
    if (email) emailed = (await sendEmail(email, ...notice(change, until, reason), undefined, action === "restore" ? undefined : { eyebrow: "Your account", tone: "warning" })).ok
  } catch (e) {
    console.error("[admin] access email failed", e)
  }
  return { emailed }
}

function notice(change: AccessChange, until: string | null, reason: string): [subject: string, html: string] {
  const why = reason ? `<p>Reason: ${escapeHtml(reason)}</p>` : ""
  const contact = `<p>If you think this was a mistake, write to <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.</p>`
  if (change.action === "ban")
    return [
      "Your Nib account has been banned",
      `<h1>Your account is banned</h1><p>You've been signed out and can't sign in again.</p>${why}${contact}`,
    ]
  if (change.action === "suspend")
    return [
      "Your Nib account has been suspended",
      `<h1>Your account is suspended</h1><p>You can still sign in and read. Publishing, commenting and payouts are paused${
        until === "infinity" ? " until we lift the suspension" : ` until <strong>${new Date(until!).toDateString()}</strong>`
      }.</p>${why}<p>You can appeal from your Studio.</p>${nibButton("Open Studio to appeal", `${SITE_URL}/studio`, "warning")}`,
    ]
  return ["Your Nib account is restored", `<h1>Your account is restored</h1><p>You can sign in, publish and comment again.</p>${why}`]
}

type Person = { id: string; handle: string | null; display_name: string | null }
export type AuditEntry = {
  id: string
  action: string
  label: string
  reason: string | null
  created_at: string | null
  admin: Person | null
  target: Person | null
  piece: { title: string | null; slug: string | null; author: Person | null } | null
}

export async function listAudit(input: { userId?: string; page?: number } = {}) {
  const { supabaseAdmin } = await requireAdmin()
  const page = Math.max(0, Math.floor(Number(input.page) || 0))
  let query = supabaseAdmin
    .from("moderation_actions")
    .select(
      "id, action, reason, created_at, admin:profiles!moderator_id(id, handle, display_name), target:profiles!target_user_id(id, handle, display_name), piece:content_objects(title, slug, author:profiles!author_id(id, handle, display_name))"
    )
    .order("created_at", { ascending: false })
    .order("id")
    .range(page * PAGE, page * PAGE + PAGE) // one extra row says whether there's a next page
  if (input.userId) {
    if (!UUID.test(input.userId)) return { entries: [] as AuditEntry[], hasMore: false }
    query = query.eq("target_user_id", input.userId)
  }
  const { data, error } = await query
  if (error) {
    console.error("[admin] audit log", error)
    throw new UserError("Couldn't load the audit log. Try again.")
  }
  const rows = (data ?? []) as unknown as Omit<AuditEntry, "label">[]
  return {
    entries: rows.slice(0, PAGE).map((r) => ({ ...r, label: AUDIT_ACTIONS[r.action] ?? r.action })),
    hasMore: rows.length > PAGE,
  }
}
