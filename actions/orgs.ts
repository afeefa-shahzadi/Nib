/* eslint-disable @typescript-eslint/no-explicit-any */
"use server"
import { createAdminClient, createClient } from "@/lib/supabase/server"
import { revalidatePath, unstable_noStore as noStore } from "next/cache"
import { ActionContext } from "@/lib/types/actions"
import { hasOrgAccess } from "@/lib/plan"
import { UserError } from "@/lib/user-error"
import { checkRateLimit } from "@/lib/rate-limit.server"
import { escapeHtml, nibButton } from "@/lib/email-layout"
import { sendEmail } from "@/lib/email"
import { SITE_URL } from "@/lib/brand"

const slugify = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48) || "org"

const token = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(18)))
    .map((b) => b.toString(36).padStart(2, "0"))
    .join("")
    .slice(0, 32)

const INVITE_DAYS = 14
const inviteExpiry = () => new Date(Date.now() + INVITE_DAYS * 86_400_000).toISOString()

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Seats cover members plus invites still open (not accepted, not expired), so an org can't hand out
// more links than it has room for. Returns how many more can be invited.
async function seatsLeft(db: any, orgId: string) {
  const [{ data: org }, { data: members }, { data: pending }] = await Promise.all([
    db.from("organizations").select("seats").eq("id", orgId).maybeSingle(),
    db.from("org_members").select("id").eq("org_id", orgId),
    db.from("org_invites").select("email").eq("org_id", orgId).is("accepted_at", null).gt("expires_at", new Date().toISOString()),
  ])
  const used = (members ?? []).length + (pending ?? []).length
  return {
    left: Math.max(0, (org?.seats ?? 0) - used),
    pending: new Set((pending ?? []).map((p: { email: string }) => p.email.toLowerCase())),
  }
}

// Checks, de-duplicates and seat-limits a list of addresses, then stores the
// invites and emails each one its link.
async function addInvites(db: any, orgId: string, emails: string[], role: string | undefined, inviterId: string) {
  if (!(await checkRateLimit("org-invite", inviterId, 30, 3600)).ok)
    throw new UserError("You've sent a lot of invites. Try again in an hour.")
  const { left, pending } = await seatsLeft(db, orgId)
  const seen = new Set<string>()
  let invalid = 0
  let duplicate = 0
  const fresh: string[] = []
  for (const raw of emails) {
    const e = String(raw ?? "").trim().toLowerCase()
    if (!EMAIL.test(e)) { invalid++; continue }
    if (seen.has(e) || pending.has(e)) { duplicate++; continue }
    seen.add(e)
    fresh.push(e)
  }
  const take = fresh.slice(0, left)
  let emailed = 0
  if (take.length) {
    // A fresh invite replaces an expired one to the same address.
    await db.from("org_invites").delete().eq("org_id", orgId).in("email", take).is("accepted_at", null)
    const rows = take.map((email) => ({
      org_id: orgId,
      email,
      // Only member/admin: an invite must never mint an owner.
      role: role === "admin" ? "admin" : "member",
      token: token(),
      expires_at: inviteExpiry(),
    }))
    const { error } = await db.from("org_invites").insert(rows)
    if (error) {
      console.error("[server]", error)
      throw new UserError("Request failed. Please try again.")
    }
    emailed = await emailInvites(db, orgId, inviterId, rows)
  }
  return { ok: true, count: take.length, emailed, invalid, duplicate, noSeat: fresh.length - take.length }
}

// Emails invite links and returns how many went out. One that can't be sent still
// works: the admin sees that and copies the link instead.
async function emailInvites(db: any, orgId: string, inviterId: string, invites: { email: string; role: string; token: string }[]) {
  const [{ data: org }, { data: inviter }] = await Promise.all([
    db.from("organizations").select("name").eq("id", orgId).maybeSingle(),
    db.from("profiles").select("display_name, handle").eq("id", inviterId).maybeSingle(),
  ])
  const orgName = org?.name ?? "an organization"
  const who = inviter?.display_name || inviter?.handle || "Someone"
  const sent = await Promise.all(
    invites.map(async (inv) => {
      // However many organizations ask, one address gets at most five of these a day.
      if (!(await checkRateLimit("org-invite-to", inv.email, 5, 86_400)).ok) return false
      const r = await sendEmail(
        inv.email,
        `${who} invited you to ${orgName} on Nib`,
        `<h1>Join ${escapeHtml(orgName)}</h1>` +
          `<p>${escapeHtml(who)} invited you to join <strong>${escapeHtml(orgName)}</strong> on Nib as ${inv.role === "admin" ? "an admin" : "a member"}.</p>` +
          nibButton("Accept the invite", `${SITE_URL}/studio/org?invite=${inv.token}`) +
          `<p class="nib-muted">The link works for ${INVITE_DAYS} days, and only for ${escapeHtml(inv.email)}. If you weren't expecting this, you can ignore it.</p>`,
        undefined,
        { eyebrow: "Invitation" }
      )
      return r.ok
    })
  )
  return sent.filter(Boolean).length
}

async function assertOrgAdmin(db: any, orgId: string, userId: string | undefined) {
  const { data: caller } = await db.from("org_members").select("role").eq("org_id", orgId).eq("user_id", userId!).maybeSingle()
  if (!userId || (caller?.role !== "owner" && caller?.role !== "admin"))
    throw new UserError("Only an owner or admin can do that.")
}

/** Emails a pending or expired invite again, with a new link and a new 14 days. The old link stops working. */
export async function resendInvite(inviteId: string) {
  const db = await createAdminClient()
  const { data: auth } = await (await createClient()).auth.getUser()
  const userId = auth?.user?.id
  const { data: inv } = await db
    .from("org_invites").select("id, org_id, email, role, expires_at, accepted_at").eq("id", inviteId).maybeSingle()
  if (!inv || inv.accepted_at) throw new UserError("Invite not found.")
  await assertOrgAdmin(db, inv.org_id, userId)
  if (!(await checkRateLimit("org-invite", userId!, 30, 3600)).ok)
    throw new UserError("You've sent a lot of invites. Try again in an hour.")
  // An expired invite gave its seat back.
  if (Date.parse(inv.expires_at) <= Date.now() && (await seatsLeft(db, inv.org_id)).left < 1)
    throw new UserError("All seats are taken. Remove someone or revoke an invite to add more.")
  const fresh = { token: token(), expires_at: inviteExpiry() }
  const { error } = await db.from("org_invites").update(fresh).eq("id", inv.id)
  if (error) {
    console.error("[server]", error)
    throw new UserError("Request failed. Please try again.")
  }
  return { emailed: (await emailInvites(db, inv.org_id, userId!, [{ email: inv.email, role: inv.role, token: fresh.token }])) === 1 }
}

/** The owner makes a member an admin, or an admin a member. Nobody becomes or stops being the owner here. */
export async function setMemberRole(memberId: string, role: "admin" | "member") {
  if (role !== "admin" && role !== "member") throw new UserError("Choose admin or member.")
  const db = await createAdminClient()
  const { data: auth } = await (await createClient()).auth.getUser()
  const { data: member } = await db.from("org_members").select("org_id, role").eq("id", memberId).maybeSingle()
  if (!member) throw new UserError("Member not found.")
  const { data: caller } = await db
    .from("org_members").select("role").eq("org_id", member.org_id).eq("user_id", auth?.user?.id ?? "").maybeSingle()
  if (!auth?.user || caller?.role !== "owner") throw new UserError("Only the owner can change roles.")
  if (member.role === "owner") throw new UserError("The owner's role can't be changed.")
  const { error } = await db.from("org_members").update({ role }).eq("id", memberId).neq("role", "owner")
  if (error) {
    console.error("[server]", error)
    throw new UserError("Request failed. Please try again.")
  }
  return { role }
}

interface OrgInfo {
  id: string
  slug: string
  name: string
  plan: string
  seats: number
  owner_id: string
  created_at: string
}

export async function listMyOrgs() {
  noStore()
  const supabaseAdmin = await createAdminClient()
  const { data: _auth } = await (await createClient()).auth.getUser()
  const context: ActionContext = {
    user: _auth?.user,
    userId: _auth?.user?.id,
    supabase: supabaseAdmin,
  }

  const __handler = async ({ context }: { context: ActionContext }) => {
    const { data: rows } = await context.supabase
      .from("org_members")
      .select(
        "org_id, role, organizations:org_id(id, slug, name, plan, seats, owner_id, created_at)"
      )
      .eq("user_id", context.userId!)
    return (rows ?? [])
      .map(
        (r: { role: string; organizations: OrgInfo | OrgInfo[] | null }) => ({
          role: r.role,
          org:
            (Array.isArray(r.organizations)
              ? r.organizations[0]
              : r.organizations) ?? null,
        })
      )
      .filter((r: { role: string; org: OrgInfo | null }) => r.org)
  }
  return await __handler({ context })
}

export async function createOrg(args: { data?: any } = {}) {
  const supabaseAdmin = await createAdminClient()
  const { data: _auth } = await (await createClient()).auth.getUser()
  const context: ActionContext = {
    user: _auth?.user,
    userId: _auth?.user?.id,
    supabase: supabaseAdmin,
  }

  const __handler = async ({
    data,
    context,
  }: {
    data: { name: string }
    context: ActionContext
  }) => {
    if (!context.userId) throw new UserError("Unauthorized")
    const { data: profile } = await context.supabase.from("profiles").select("plan").eq("id", context.userId).single()
    if (!hasOrgAccess(profile?.plan)) {
      throw new UserError("This feature requires the Organizations plan.")
    }

    const name = String(data.name ?? "").trim()
    if (!name || name.length > 80) throw new UserError("Enter an organization name under 80 characters.")
    const base = slugify(name)
    let slug = base
    for (let i = 1; i < 30; i++) {
      const { data: existing } = await supabaseAdmin
        .from("organizations")
        .select("id")
        .eq("slug", slug)
        .maybeSingle()
      if (!existing) break
      slug = `${base}-${i}`
    }
    const serviceClient = supabaseAdmin

    const { data: row, error } = await serviceClient
      .from("organizations")
      .insert({
        name,
        slug,
        plan: "org",
        owner_id: context.userId!,
        seats: 3, // more seats come only from a verified payment
      })
      .select("id, slug, name, plan, seats")
      .single()

    // The organizations_add_owner trigger makes them a member.
    if (error) {
      console.error("[server]", error)
      throw new UserError("Request failed. Please try again.")
    }
    revalidatePath("/studio/org")
    return row
  }
  return await __handler({
    data: args?.data as { name: string },
    context,
  })
}

export async function getOrgDetail(args: { data?: any } = {}) {
  const supabaseAdmin = await createAdminClient()
  const { data: _auth } = await (await createClient()).auth.getUser()
  const context: ActionContext = {
    user: _auth?.user,
    userId: _auth?.user?.id,
    supabase: supabaseAdmin,
  }

  const __handler = async ({
    data,
    context,
  }: {
    data: { org_id: string }
    context: ActionContext
  }) => {
    const { data: caller } = await context.supabase
      .from("org_members")
      .select("role")
      .eq("org_id", data.org_id)
      .eq("user_id", context.userId!)
      .maybeSingle()
    // Only members may read org details (member list, invite tokens).
    if (!caller) throw new UserError("Not authorized")

    const { data: org } = await context.supabase
      .from("organizations")
      .select(
        "id, slug, name, plan, seats, owner_id, created_at"
      )
      .eq("id", data.org_id)
      .single()
    if (!org) throw new UserError("Org not found.")
    const { data: members } = await context.supabase
      .from("org_members")
      .select("id, user_id, role, created_at")
      .eq("org_id", data.org_id)
    const memberIds = (members ?? []).map((m: { user_id: string }) => m.user_id)
    const { data: profiles } = memberIds.length
      ? await supabaseAdmin
          .from("profiles")
          .select("id, handle, display_name, avatar_url")
          .in("id", memberIds)
      : { data: [] }
    const map = new Map(
      (profiles ?? []).map(
        (p: {
          id: string
          handle: string | null
          display_name: string
          avatar_url: string | null
        }) => [p.id, p]
      )
    )
    const mine = members?.find((m: { user_id: string }) => m.user_id === context.userId!)
    const myRole = mine?.role ?? null
    // Pending invites carry their links: owners and admins only.
    const isAdmin = caller.role === "owner" || caller.role === "admin"
    const { data: invites } = isAdmin
      ? await context.supabase
          .from("org_invites")
          .select("id, email, role, token, accepted_at, created_at, expires_at")
          .eq("org_id", data.org_id)
          .is("accepted_at", null)
      : { data: [] }
    return {
      org,
      myRole,
      myMemberId: (mine?.id as string | undefined) ?? null,
      members: (members ?? []).map(
        (m: {
          id: string
          user_id: string
          role: string
          created_at: string
        }) => ({
          ...m,
          profile: map.get(m.user_id) ?? null,
        })
      ),
      invites: invites ?? [],
    }
  }
  return await __handler({
    data: args?.data as { org_id: string },
    context,
  })
}

export async function inviteToOrg(args: { data?: any } = {}) {
  const supabaseAdmin = await createAdminClient()
  const { data: _auth } = await (await createClient()).auth.getUser()
  const context: ActionContext = {
    user: _auth?.user,
    userId: _auth?.user?.id,
    supabase: supabaseAdmin,
  }

  const __handler = async ({
    data,
    context,
  }: {
    data: { org_id: string; email: string; role?: string }
    context: ActionContext
  }) => {
    const { data: caller } = await context.supabase
      .from("org_members")
      .select("role")
      .eq("org_id", data.org_id)
      .eq("user_id", context.userId!)
      .single()

    if (!caller || (caller.role !== "owner" && caller.role !== "admin")) {
      throw new UserError("Unauthorized: You must be an admin or owner to invite members.")
    }

    const r = await addInvites(context.supabase, data.org_id, [data.email], data.role, context.userId!)
    if (r.invalid) throw new UserError("Enter a valid email address.")
    if (r.duplicate) throw new UserError("That address already has a pending invite.")
    if (r.noSeat) throw new UserError("All seats are taken. Remove someone or revoke an invite to add more.")
    return r
  }
  return await __handler({
    data: args?.data as { org_id: string; email: string; role?: string },
    context,
  })
}

export async function bulkInviteMembers(args: { data?: any } = {}) {
  const supabaseAdmin = await createAdminClient()
  const { data: _auth } = await (await createClient()).auth.getUser()
  const context: ActionContext = {
    user: _auth?.user,
    userId: _auth?.user?.id,
    supabase: supabaseAdmin,
  }

  const __handler = async ({
    data,
    context,
  }: {
    data: { org_id: string; emails: string[]; role?: string }
    context: ActionContext
  }) => {
    const { data: caller } = await context.supabase
      .from("org_members")
      .select("role")
      .eq("org_id", data.org_id)
      .eq("user_id", context.userId!)
      .single()

    if (!caller || (caller.role !== "owner" && caller.role !== "admin")) {
      throw new UserError("Unauthorized: You must be an admin or owner to invite members.")
    }

    return await addInvites(context.supabase, data.org_id, data.emails ?? [], data.role, context.userId!)
  }
  return await __handler({
    data: args?.data as { org_id: string; emails: string[]; role?: string },
    context,
  })
}

// Production hides the text of errors thrown here, and "full" or "sent to another
// address" is exactly what an invited person needs to read, so return it.
export async function acceptOrgInvite(
  args: { data?: any } = {}
): Promise<{ org_id: string; error?: undefined } | { org_id?: undefined; error: string }> {
  try {
    return { org_id: (await joinByInvite(args)).org_id as string }
  } catch (e) {
    return { error: (e as Error).message }
  }
}

async function joinByInvite(args: { data?: any } = {}) {
  const supabaseAdmin = await createAdminClient()
  const { data: _auth } = await (await createClient()).auth.getUser()
  const context: ActionContext = {
    user: _auth?.user,
    userId: _auth?.user?.id,
    supabase: supabaseAdmin,
  }

  const __handler = async ({
    data,
    context,
  }: {
    data: { token: string }
    context: ActionContext
  }) => {
    if (!context.userId) throw new UserError("Sign in to accept this invite.")
    // The invitee is not an org admin, so RLS hides org_invites from them and
    // org_members has no user write policy: the cookie client read nothing
    // (or silently failed the insert) and every invite link was a no-op.
    // Identity is checked above/below; the writes go through the service role.
    const svc = supabaseAdmin
    const { data: inv } = await svc
      .from("org_invites")
      .select("id, org_id, role, email, accepted_at, expires_at")
      .eq("token", data.token)
      .maybeSingle()
    if (!inv || inv.accepted_at)
      throw new UserError("Invite is invalid or already used.")
    if (Date.parse(inv.expires_at) <= Date.now())
      throw new UserError("This invite has expired. Ask for a new one.")
    // An invite is for the address it was sent to, not whoever holds the link.
    if (inv.email.toLowerCase() !== (context.user?.email ?? "").toLowerCase())
      throw new UserError(`This invite was sent to ${inv.email}. Sign in with that address to accept it.`)
    const [{ data: org }, { data: members }] = await Promise.all([
      svc.from("organizations").select("seats").eq("id", inv.org_id).maybeSingle(),
      svc.from("org_members").select("id").eq("org_id", inv.org_id),
    ])
    if ((members ?? []).length >= (org?.seats ?? 0))
      throw new UserError("This organization is full. Ask an admin to free a seat.")
    const { error: mErr } = await svc
      .from("org_members")
      .insert({ org_id: inv.org_id, user_id: context.userId, role: inv.role })
    if (mErr && mErr.code !== "23505") {
      console.error("[server]", mErr)
      throw new UserError("Couldn't join the organization. Please try again.")
    }
    await svc
      .from("org_invites")
      .update({ accepted_at: new Date().toISOString() })
      .eq("id", inv.id)
    return { ok: true, org_id: inv.org_id }
  }
  return await __handler({
    data: args?.data as { token: string },
    context,
  })
}

export async function removeOrgMember(args: { data?: any } = {}) {
  const supabaseAdmin = await createAdminClient()
  const { data: _auth } = await (await createClient()).auth.getUser()
  const context: ActionContext = {
    user: _auth?.user,
    userId: _auth?.user?.id,
    supabase: supabaseAdmin,
  }

  const __handler = async ({
    data,
    context,
  }: {
    data: { member_id: string }
    context: ActionContext
  }) => {
    const { data: targetMember } = await context.supabase
      .from("org_members")
      .select("org_id, role, user_id")
      .eq("id", data.member_id)
      .single()

    if (!targetMember) throw new UserError("Member not found.")

    if (targetMember.user_id !== context.userId!) {
      const { data: caller } = await context.supabase
        .from("org_members")
        .select("role")
        .eq("org_id", targetMember.org_id)
        .eq("user_id", context.userId!)
        .single()

      if (!caller || (caller.role !== "owner" && caller.role !== "admin")) {
        throw new UserError("Unauthorized: You must be an admin or owner to remove members.")
      }
      if (caller.role === "admin" && targetMember.role === "owner") {
        throw new UserError("Unauthorized: Admins cannot remove the organization owner.")
      }
    } else if (targetMember.role === "owner") {
      throw new UserError("The owner cannot leave the organization without transferring ownership first.")
    }

    const serviceClient = supabaseAdmin

    const { error } = await serviceClient
      .from("org_members")
      .delete()
      .eq("id", data.member_id)
      
    if (error) {
      console.error("[server]", error)
      throw new UserError("Request failed. Please try again.")
    }
    return { ok: true }
  }
  return await __handler({
    data: args?.data as { member_id: string },
    context,
  })
}

export async function deleteInvite(args: { data?: any } = {}) {
  const supabaseAdmin = await createAdminClient()
  const { data: _auth } = await (await createClient()).auth.getUser()
  const context: ActionContext = {
    user: _auth?.user,
    userId: _auth?.user?.id,
    supabase: supabaseAdmin,
  }

  const __handler = async ({
    data,
    context,
  }: {
    data: { invite_id: string }
    context: ActionContext
  }) => {
    const { data: invite } = await context.supabase
      .from("org_invites")
      .select("org_id")
      .eq("id", data.invite_id)
      .single()

    if (!invite) throw new UserError("Invite not found.")

    const { data: caller } = await context.supabase
      .from("org_members")
      .select("role")
      .eq("org_id", invite.org_id)
      .eq("user_id", context.userId!)
      .single()

    if (!caller || (caller.role !== "owner" && caller.role !== "admin")) {
      throw new UserError("Unauthorized: You must be an admin or owner to manage invites.")
    }

    const serviceClient = supabaseAdmin

    const { error } = await serviceClient
      .from("org_invites")
      .delete()
      .eq("id", data.invite_id)
      
    if (error) {
      console.error("[server]", error)
      throw new UserError("Request failed. Please try again.")
    }
    return { ok: true }
  }
  return await __handler({
    data: args?.data as { invite_id: string },
    context,
  })
}

export async function deleteOrg(args: { data?: any } = {}) {
  const supabaseAdmin = await createAdminClient()
  const { data: _auth } = await (await createClient()).auth.getUser()
  const context: ActionContext = {
    user: _auth?.user,
    userId: _auth?.user?.id,
    supabase: supabaseAdmin,
  }

  const __handler = async ({
    data,
    context,
  }: {
    data: { org_id: string }
    context: ActionContext
  }) => {
    // Verify caller is owner
    const { data: caller } = await context.supabase
      .from("org_members")
      .select("role")
      .eq("org_id", data.org_id)
      .eq("user_id", context.userId!)
      .single()

    if (!caller || caller.role !== "owner") {
      throw new UserError("Unauthorized: Only the owner can delete the organization.")
    }

    const serviceClient = supabaseAdmin

    const { data: deletedRows, error } = await serviceClient
      .from("organizations")
      .delete()
      .eq("id", data.org_id)
      .select()

    if (error) {
      console.error("[server] deleteOrg:", error)
      throw new UserError("Failed to delete organization.")
    }
    
    if (!deletedRows || deletedRows.length === 0) {
      throw new UserError("Failed to delete: Organization may have active references blocking deletion, or doesn't exist.")
    }
    
    revalidatePath("/studio/org")
    return { ok: true }
  }

  return await __handler({
    data: args?.data as { org_id: string },
    context,
  })
}
