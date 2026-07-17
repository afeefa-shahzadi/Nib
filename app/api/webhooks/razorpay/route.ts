import { createHmac, timingSafeEqual } from "crypto"
import { NextRequest } from "next/server"
import { createAdminClient } from "@/lib/supabase/server"

const READER_PASS_MONTHLY_IP = 2500

export async function POST(request: NextRequest) {
  const signature = request.headers.get("x-razorpay-signature")
  const body = await request.text()
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET
  if (!secret) return new Response("Webhook not configured", { status: 500 })
  if (!signature) return new Response("Missing signature", { status: 401 })

  const expected = createHmac("sha256", secret).update(body).digest("hex")
  const a = Buffer.from(expected)
  const b = Buffer.from(signature)
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return new Response("Invalid signature", { status: 401 })
  }

  let payload: {
    event: string
    payload: {
      payment?: {
        entity: {
          id: string
          order_id?: string
          status: string
          notes?: Record<string, string>
        }
      }
      subscription?: {
        entity: {
          id: string
          status: string
          current_end?: number
          notes?: Record<string, string>
        }
      }
    }
  }
  try {
    payload = JSON.parse(body)
  } catch {
    return new Response("Bad JSON", { status: 400 })
  }

  const event = payload.event
  const supabaseAdmin = await createAdminClient()

  try {
    if (event === "payment.captured" || event === "payment.failed") {
      const p = payload.payload.payment?.entity
      if (p?.order_id) {
        await supabaseAdmin
          .from("purchases")
          .update({
            razorpay_payment_id: p.id,
            status: event === "payment.captured" ? "paid" : "failed",
          })
          .eq("razorpay_order_id", p.order_id)
        const tipUpdate: Record<string, unknown> = {
          razorpay_payment_id: p.id,
          status: event === "payment.captured" ? "paid" : "failed",
        }
        
        if (event === "payment.captured") {
          const { data: tip } = await supabaseAdmin
            .from("tips")
            .select("author_id, sender_id, amount_paise")
            .eq("razorpay_order_id", p.order_id)
            .maybeSingle()

          if (tip) {
            const { calculateAuthorNetPaise } = await import("@/actions/monetization/payments")
            tipUpdate.net_paise = await calculateAuthorNetPaise(tip.author_id, tip.amount_paise, "tip", supabaseAdmin)
            await supabaseAdmin.from("notifications").insert({
              user_id: tip.author_id,
              type: "tip_received",
              payload: {
                sender_id: tip.sender_id,
                amount_paise: tip.amount_paise,
              },
            })
          }
        }

        await supabaseAdmin
          .from("tips")
          .update(tipUpdate)
          .eq("razorpay_order_id", p.order_id)
        if (event === "payment.captured") {
          const { data: boost } = await supabaseAdmin
            .from("boosts")
            .select("id, duration_hours")
            .eq("razorpay_order_id", p.order_id)
            .maybeSingle()
          if (boost) {
            const starts = new Date()
            const ends = new Date(
              starts.getTime() + boost.duration_hours * 3600 * 1000
            )
            await supabaseAdmin
              .from("boosts")
              .update({
                razorpay_payment_id: p.id,
                status: "active",
                starts_at: starts.toISOString(),
                ends_at: ends.toISOString(),
              })
              .eq("id", boost.id)
          }
        }
      }
    } else if (event.startsWith("subscription.")) {
      const s = payload.payload.subscription?.entity
      if (s) {
        const statusMap: Record<string, string> = {
          "subscription.authenticated": "authenticated",
          "subscription.activated": "active",
          "subscription.charged": "active",
          "subscription.pending": "pending",
          "subscription.halted": "halted",
          "subscription.cancelled": "cancelled",
          "subscription.completed": "completed",
          "subscription.expired": "expired",
        }
        const newStatus = statusMap[event] ?? s.status
        const periodEnd = s.current_end
          ? new Date(s.current_end * 1000).toISOString()
          : null

        await supabaseAdmin
          .from("payment_subscriptions")
          .update({ status: newStatus, current_period_end: periodEnd })
          .eq("razorpay_subscription_id", s.id)

        const { data: studio } = await supabaseAdmin
          .from("studio_subscriptions")
          .update({ status: newStatus, current_period_end: periodEnd })
          .eq("razorpay_subscription_id", s.id)
          .select("user_id")
          .maybeSingle()
        if (studio?.user_id) {
          const isActive = ["active", "authenticated"].includes(newStatus)
          await supabaseAdmin
            .from("profiles")
            .update({ plan: isActive ? "studio" : "free" })
            .eq("id", studio.user_id)
        }

        const { data: reader } = await supabaseAdmin
          .from("reader_subscriptions")
          .update({ status: newStatus, current_period_end: periodEnd })
          .eq("razorpay_subscription_id", s.id)
          .select("user_id")
          .maybeSingle()
        if (reader?.user_id) {
          const isActive = ["active", "authenticated"].includes(newStatus)
          await supabaseAdmin
            .from("profiles")
            .update({ plan: isActive ? "reader" : "free" })
            .eq("id", reader.user_id)
          
          // Monthly IP grant: claim this billing period by advancing
          // ip_granted_until atomically — webhook retries and
          // activated+charged double-fires match zero rows and credit nothing.
          if (
            (event === "subscription.activated" ||
              event === "subscription.charged") &&
            periodEnd
          ) {
            const { data: claimed } = await supabaseAdmin
              .from("reader_subscriptions")
              .update({ ip_granted_until: periodEnd })
              .eq("razorpay_subscription_id", s.id)
              .or(
                `ip_granted_until.is.null,ip_granted_until.lt.${periodEnd}`
              )
              .select("user_id")
              .maybeSingle()
            if (claimed?.user_id) {
              const { data: prof } = await supabaseAdmin
                .from("profiles")
                .select("credits")
                .eq("id", claimed.user_id)
                .maybeSingle()
              await supabaseAdmin
                .from("profiles")
                .update({
                  credits: (prof?.credits ?? 0) + READER_PASS_MONTHLY_IP,
                })
                .eq("id", claimed.user_id)
            }
          }
        }

        const { data: org } = await supabaseAdmin
          .from("org_subscriptions")
          .update({ status: newStatus, current_period_end: periodEnd })
          .eq("razorpay_subscription_id", s.id)
          .select("org_id, seats")
          .maybeSingle()
        if (org?.org_id) {
          const isActive = ["active", "authenticated"].includes(newStatus)
          await supabaseAdmin
            .from("organizations")
            .update({ plan: isActive ? "team" : "trial", seats: org.seats })
            .eq("id", org.org_id)
        }
      }
    }
  } catch (e) {
    console.error("razorpay webhook handler error", e)
    return new Response("Handler error", { status: 500 })
  }

  return new Response("ok", { status: 200 })
}
