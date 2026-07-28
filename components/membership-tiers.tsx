"use client"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { useRazorpayCheckout } from "@/hooks/use-razorpay-checkout"
import { createRazorpaySubscription } from "@/actions/payments"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { supabase } from "@/lib/supabase/client"
import { Sparkles } from "lucide-react"
import { TierItem } from "@/lib/types/content"
import { PaymentConsentNote } from "@/components/payment-consent-note"

export function MembershipTiers({
  tiers,
  authorName,
}: {
  tiers: TierItem[]
  authorName: string
}) {
  const { openCheckout } = useRazorpayCheckout()
  const createSub = createRazorpaySubscription
  const router = useRouter()
  const [loadingId, setLoadingId] = useState<string | null>(null)

  if (tiers.length === 0) return null

  const subscribe = async (tier: TierItem) => {
    const { data } = await supabase.auth.getSession()
    if (!data.session) {
      toast.info("Sign in to subscribe")
      router.push(`/login?redirect=${window.location.pathname}`)
      return
    }
    setLoadingId(tier.id)
    try {
      const sub = await createSub({ data: { tierId: tier.id } })
      const { data: u } = await supabase.auth.getUser()
      await openCheckout({
        key: sub.keyId,
        name: "Mycelium",
        description: `${tier.name} — ${authorName}`,
        subscription_id: sub.subscriptionId,
        currency: "INR",
        prefill: { email: u.user?.email ?? undefined },
        theme: { color: "#10b981" },
        handler: () => {
          toast.success("Subscription started. You'll see it activate shortly.")
        },
        modal: { ondismiss: () => setLoadingId(null) },
      })
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "Could not start subscription"
      )
    } finally {
      setLoadingId(null)
    }
  }

  return (
    <section className="mt-12">
      <h2 className="mb-4 flex items-center gap-2 font-display text-xl text-foreground">
        <Sparkles className="size-4 text-primary" /> Memberships
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tiers.map((t) => (
          <article key={t.id} className="surface flex flex-col rounded-md p-5">
            <p className="font-display text-lg text-foreground">{t.name}</p>
            <p className="mt-1 font-display text-2xl text-foreground">
              ₹{(t.price_cents / 100).toLocaleString("en-IN")}
              <span className="text-sm text-muted-foreground"> / month</span>
            </p>
            {t.description && (
              <p className="mt-2 text-sm text-muted-foreground">
                {t.description}
              </p>
            )}
            {t.perks.length > 0 && (
              <ul className="mt-3 flex-1 space-y-1 text-sm text-foreground/90">
                {t.perks.map((p) => (
                  <li key={p}>· {p}</li>
                ))}
              </ul>
            )}
            <Button
              className="mt-4"
              disabled={loadingId !== null || t.price_cents <= 0}
              onClick={() => subscribe(t)}
            >
              {loadingId === t.id
                ? "Opening checkout…"
                : t.price_cents > 0
                  ? "Subscribe"
                  : "Free"}
            </Button>
          </article>
        ))}
      </div>
      <PaymentConsentNote className="mt-4" />
    </section>
  )
}
