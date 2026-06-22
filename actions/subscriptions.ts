"use server"
import { createAdminClient } from "@/lib/supabase/server"
import { ActionContext } from "@/lib/types/actions"

const RZ_BASE = "https://api.razorpay.com/v1"

function rzAuth() {
  const id = process.env.RAZORPAY_KEY_ID
  const secret = process.env.RAZORPAY_KEY_SECRET
  if (!id || !secret) throw new Error("Razorpay not configured")
  return "Basic " + Buffer.from(`${id}:${secret}`).toString("base64")
}

async function rz(path: string, init: RequestInit = {}) {
  const res = await fetch(`${RZ_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: rzAuth(),
      ...(init.headers ?? {}),
    },
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    const msg =
      (body as { error?: { description?: string } })?.error?.description ??
      `Razorpay ${res.status}`
    throw new Error(msg)
  }
  return body
}

async function ensurePlan(name: string, amountPaise: number, envKey: string) {
  const cached = process.env[envKey]
  if (cached) return cached
  const plan = (await rz("/plans", {
    method: "POST",
    body: JSON.stringify({
      period: "monthly",
      interval: 1,
      item: { name, amount: amountPaise, currency: "INR" },
    }),
  })) as { id: string }
  return plan.id
}

// ============== Studio (per-author, ₹499/mo) ==============
const STUDIO_PRICE_PAISE = 49_900

export async function createStudioSubscription() {
  const supabaseAdmin = await createAdminClient()
  const { data: _auth } = await supabaseAdmin.auth.getUser()
  const context: ActionContext = {
    user: _auth?.user,
    userId: _auth?.user?.id,
    supabase: supabaseAdmin,
  }

  const __handler = async ({ context }: { context: ActionContext }) => {
    const planId = await ensurePlan(
      "Mycelium Studio",
      STUDIO_PRICE_PAISE,
      "RAZORPAY_STUDIO_PLAN_ID"
    )

    const sub = (await rz("/subscriptions", {
      method: "POST",
      body: JSON.stringify({
        plan_id: planId,
        total_count: 12,
        customer_notify: 1,
        notes: { kind: "studio", userId: context.userId },
      }),
    })) as { id: string }

    const { error } = await supabaseAdmin.from("studio_subscriptions").insert({
      user_id: context.userId!,
      razorpay_subscription_id: sub.id,
      razorpay_plan_id: planId,
      status: "created",
    })
    if (error) {
      console.error("[studio sub]", error)
      throw new Error("Could not start subscription")
    }

    return { subscriptionId: sub.id, keyId: process.env.RAZORPAY_KEY_ID! }
  }
  return await __handler({ context })
}

export async function cancelStudioSubscription() {
  const supabaseAdmin = await createAdminClient()
  const { data: _auth } = await supabaseAdmin.auth.getUser()
  const context: ActionContext = {
    user: _auth?.user,
    userId: _auth?.user?.id,
    supabase: supabaseAdmin,
  }

  const __handler = async ({ context }: { context: ActionContext }) => {
    const { data: sub } = await supabaseAdmin
      .from("studio_subscriptions")
      .select("razorpay_subscription_id")
      .eq("user_id", context.userId!)
      .in("status", ["active", "authenticated"])
      .maybeSingle()
    if (!sub) throw new Error("No active subscription")
    await rz(`/subscriptions/${sub.razorpay_subscription_id}/cancel`, {
      method: "POST",
      body: JSON.stringify({ cancel_at_cycle_end: 1 }),
    })
    return { ok: true }
  }
  return await __handler({ context })
}

// ============== Organizations (per-seat, ₹299/seat/mo, min 3) ==============
const ORG_SEAT_PRICE_PAISE = 29_900

export async function createOrgSubscription(args: { data?: unknown } = {}) {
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
    data: { org_id: string; seats: number }
    context: ActionContext
  }) => {
    const { data: m } = await supabaseAdmin
      .from("org_members")
      .select("role")
      .eq("org_id", data.org_id)
      .eq("user_id", context.userId!)
      .maybeSingle()
    if (!m || !["owner", "admin"].includes(m.role)) {
      throw new Error("Only org owner/admin can manage billing")
    }

    const planId = await ensurePlan(
      "Mycelium Org Seat",
      ORG_SEAT_PRICE_PAISE,
      "RAZORPAY_ORG_SEAT_PLAN_ID"
    )

    const sub = (await rz("/subscriptions", {
      method: "POST",
      body: JSON.stringify({
        plan_id: planId,
        total_count: 12,
        quantity: data.seats,
        customer_notify: 1,
        notes: { kind: "org", orgId: data.org_id, seats: data.seats },
      }),
    })) as { id: string }

    const { error } = await supabaseAdmin.from("org_subscriptions").insert({
      org_id: data.org_id,
      razorpay_subscription_id: sub.id,
      razorpay_plan_id: planId,
      seats: data.seats,
      status: "created",
    })
    if (error) {
      console.error("[org sub]", error)
      throw new Error("Could not start subscription")
    }

    return {
      subscriptionId: sub.id,
      keyId: process.env.RAZORPAY_KEY_ID!,
      monthlyPaise: data.seats * ORG_SEAT_PRICE_PAISE,
    }
  }
  return await __handler({
    data: args?.data as { org_id: string; seats: number },
    context,
  })
}

// ============== Plan lookup ==============
export async function getMyPlan() {
  const supabaseAdmin = await createAdminClient()
  const { data: _auth } = await supabaseAdmin.auth.getUser()
  const context: ActionContext = {
    user: _auth?.user,
    userId: _auth?.user?.id,
    supabase: supabaseAdmin,
  }

  const __handler = async ({ context }: { context: ActionContext }) => {
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("plan")
      .eq("id", context.userId!)
      .maybeSingle()
    const { data: sub } = await supabaseAdmin
      .from("studio_subscriptions")
      .select("status, current_period_end")
      .eq("user_id", context.userId!)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
    return {
      plan: (profile?.plan as "free" | "studio") ?? "free",
      subscription: sub ?? null,
    }
  }
  return await __handler({ context })
}
