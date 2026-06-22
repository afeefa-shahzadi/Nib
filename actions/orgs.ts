"use server"
import { createAdminClient } from "@/lib/supabase/server"
import { createClient } from "@supabase/supabase-js"
import { ActionContext } from "@/lib/types/actions"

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
  const supabaseAdmin = await createAdminClient()
  const { data: _auth } = await supabaseAdmin.auth.getUser()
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

export async function createOrg(args: { data?: unknown } = {}) {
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
    data: { name: string; seats?: number }
    context: ActionContext
  }) => {
    const base = slugify(data.name)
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
    const serviceClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SECRET_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } }
    )

    const { data: row, error } = await serviceClient
      .from("organizations")
      .insert({
        name: data.name,
        slug,
        owner_id: context.userId!,
        seats: data.seats ?? 5,
      })
      .select("id, slug, name, plan, seats")
      .single()

    if (!error && row) {
      // automatically make them the owner
      await serviceClient.from("org_members").insert({
        org_id: row.id,
        user_id: context.userId!,
        role: "owner"
      })
    }
    if (error) {
      console.error("[server]", error)
      throw new Error("Request failed. Please try again.")
    }
    return row
  }
  return await __handler({
    data: args?.data as { name: string; seats?: number },
    context,
  })
}

export async function getOrgDetail(args: { data?: unknown } = {}) {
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
    data: { org_id: string }
    context: ActionContext
  }) => {
    const { data: org } = await context.supabase
      .from("organizations")
      .select(
        "id, slug, name, plan, seats, owner_id, razorpay_subscription_id, created_at"
      )
      .eq("id", data.org_id)
      .single()
    if (!org) throw new Error("Org not found.")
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
    const myRole =
      members?.find((m: { user_id: string }) => m.user_id === context.userId!)
        ?.role ?? null
    const { data: invites } = await context.supabase
      .from("org_invites")
      .select("id, email, role, token, accepted_at, created_at")
      .eq("org_id", data.org_id)
    return {
      org,
      myRole,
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

export async function inviteToOrg(args: { data?: unknown } = {}) {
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
    data: { org_id: string; email: string; role?: string }
    context: ActionContext
  }) => {
    const { error } = await context.supabase.from("org_invites").insert({
      org_id: data.org_id,
      email: data.email.toLowerCase(),
      role: data.role ?? "member",
      token: token(),
      invited_by: context.userId!,
    })
    if (error) {
      console.error("[server]", error)
      throw new Error("Request failed. Please try again.")
    }
    return { ok: true }
  }
  return await __handler({
    data: args?.data as { org_id: string; email: string; role?: string },
    context,
  })
}

export async function acceptOrgInvite(args: { data?: unknown } = {}) {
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
    data: { token: string }
    context: ActionContext
  }) => {
    const { data: inv } = await supabaseAdmin
      .from("org_invites")
      .select("id, org_id, role, accepted_at")
      .eq("token", data.token)
      .maybeSingle()
    if (!inv || inv.accepted_at)
      throw new Error("Invite is invalid or already used.")
    await context.supabase
      .from("org_members")
      .insert({ org_id: inv.org_id, user_id: context.userId!, role: inv.role })
    await supabaseAdmin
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

export async function removeOrgMember(args: { data?: unknown } = {}) {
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
    data: { member_id: string }
    context: ActionContext
  }) => {
    const { error } = await context.supabase
      .from("org_members")
      .delete()
      .eq("id", data.member_id)
    if (error) {
      console.error("[server]", error)
      throw new Error("Request failed. Please try again.")
    }
    return { ok: true }
  }
  return await __handler({
    data: args?.data as { member_id: string },
    context,
  })
}

export async function deleteInvite(args: { data?: unknown } = {}) {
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
    data: { invite_id: string }
    context: ActionContext
  }) => {
    const { error } = await context.supabase
      .from("org_invites")
      .delete()
      .eq("id", data.invite_id)
    if (error) {
      console.error("[server]", error)
      throw new Error("Request failed. Please try again.")
    }
    return { ok: true }
  }
  return await __handler({
    data: args?.data as { invite_id: string },
    context,
  })
}
