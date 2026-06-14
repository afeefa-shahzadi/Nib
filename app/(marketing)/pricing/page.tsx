"use client"

import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Check, X } from "lucide-react"
import { useState } from "react"
import { useRazorpayCheckout } from "@/hooks/use-razorpay-checkout"
import { createStudioSubscription } from "@/actions/subscriptions"
import { useMyPlan } from "@/hooks/use-my-plan"
import { supabase } from "@/lib/supabase/client"
import { toast } from "sonner"
import {
  useCurrency,
  formatINR,
  IP_PER_RUPEE,
  PAYOUT_MIN_INR,
} from "@/lib/currency"
import { CurrencySelector } from "@/components/currency-selector"
import Link from "next/link"
import { getTiers, COMPARE, FAQ } from "@/lib/content/pricing/data"

function PriceCell({ v }: { v: boolean | string }) {
  if (typeof v === "string")
    return (
      <td className="py-4 text-center font-display text-foreground">{v}</td>
    )
  return (
    <td className="py-4 text-center">
      {v ? (
        <Check className="mx-auto size-4 text-primary" />
      ) : (
        <X className="mx-auto size-4 text-muted-foreground/40" />
      )}
    </td>
  )
}

export default function Pricing() {
  const router = useRouter()
  const { openCheckout } = useRazorpayCheckout()
  const createStudio = createStudioSubscription
  const { plan, refetch: refetchPlan } = useMyPlan()
  const [loadingTier, setLoadingTier] = useState<string | null>(null)
  const { code } = useCurrency()
  const allTiers = getTiers()

  const upgradeStudio = async () => {
    const { data } = await supabase.auth.getSession()
    if (!data.session) {
      toast.info("Sign in to upgrade")
      router.push("/login?redirect=/pricing")
      return
    }
    setLoadingTier("Studio")
    try {
      const sub = await createStudio()
      const { data: u } = await supabase.auth.getUser()
      await openCheckout({
        key: sub.keyId,
        name: "Mycelium Studio",
        description: "₹499/month — pro author plan",
        subscription_id: sub.subscriptionId,
        currency: "INR",
        prefill: { email: u.user?.email ?? undefined },
        theme: { color: "#10b981" },
        handler: () => {
          toast.success(
            "Studio activating shortly. You'll see your new perks soon."
          )
          refetchPlan()
        },
        modal: { ondismiss: () => setLoadingTier(null) },
      })
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "Could not start subscription"
      )
    } finally {
      setLoadingTier(null)
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <main className="flex-1">
        <section className="container-wide pt-16 pb-8 text-center md:pt-24">
          <p className="text-xs tracking-[0.22em] text-primary uppercase">
            Pricing
          </p>
          <h1 className="mt-4 font-display text-4xl leading-[1.05] sm:text-5xl md:text-7xl">
            Free to write.
            <br />
            Paid only when you scale.
          </h1>
          <p className="mx-auto mt-6 max-w-2xl px-4 text-base text-muted-foreground md:text-lg">
            No ads. Ever. We earn when you earn — and we don&apos;t even take a
            cut on Studio.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3 text-xs text-muted-foreground">
            <span>Showing prices in</span>
            <CurrencySelector />
            <span className="opacity-70">· billed in {code} via Razorpay</span>
          </div>
        </section>

        <section className="container-wide mx-auto grid max-w-6xl gap-4 py-8 sm:grid-cols-2 md:gap-6 md:py-10 lg:grid-cols-3">
          {allTiers.map((t) => (
            <article
              key={t.name}
              className={`flex flex-col rounded-xl border p-6 md:p-7 ${t.accent ? "surface-elevated border-primary/40 ring-1 ring-primary/30" : "surface border-border/60"}`}
            >
              <h2 className="font-display text-xl text-foreground md:text-2xl">
                {t.name}
              </h2>
              <div className="mt-3 flex flex-wrap items-baseline gap-2">
                <p className="font-display text-3xl text-foreground md:text-4xl">
                  {t.priceRupees === 0
                    ? (t.priceLabel ?? "Free")
                    : formatINR(t.priceRupees, code)}
                </p>
                <span className="text-xs text-muted-foreground md:text-sm">
                  {t.priceSub}
                </span>
              </div>
              <p className="mt-3 text-sm text-muted-foreground">{t.blurb}</p>
              <ul className="mt-6 flex-1 space-y-2.5 text-sm">
                {t.features.map((f) => (
                  <li
                    key={f}
                    className="flex items-start gap-2 text-foreground/90"
                  >
                    <Check className="mt-0.5 size-4 shrink-0 text-primary" />
                    {f}
                  </li>
                ))}
              </ul>
              {t.name === "Studio" ? (
                <Button
                  className="mt-8"
                  variant={t.accent ? "default" : "outline"}
                  size="lg"
                  onClick={upgradeStudio}
                  disabled={loadingTier === "Studio" || plan === "studio"}
                >
                  {plan === "studio"
                    ? "You're on Studio"
                    : loadingTier === "Studio"
                      ? "Opening checkout…"
                      : t.cta}
                </Button>
              ) : (
                <Button
                  asChild
                  className="mt-8"
                  variant={t.accent ? "default" : "outline"}
                  size="lg"
                >
                  <Link href={t.ctaTo}>{t.cta}</Link>
                </Button>
              )}
            </article>
          ))}
        </section>

        <section className="hairline-t">
          <div className="container-wide py-14 md:py-20">
            <p className="mb-3 text-xs tracking-[0.22em] text-primary uppercase">
              Compare
            </p>
            <h2 className="mb-8 font-display text-2xl md:mb-10 md:text-4xl">
              Feature by feature.
            </h2>
            <div className="-mx-4 overflow-x-auto px-4">
              <table className="w-full min-w-160 text-sm">
                <thead>
                  <tr className="hairline-b">
                    <th className="py-4 text-left font-normal text-muted-foreground">
                      Feature
                    </th>
                    <th className="py-4 font-display text-base md:text-lg">
                      Anonymous
                    </th>
                    <th className="py-4 font-display text-base md:text-lg">
                      Free
                    </th>
                    <th className="py-4 font-display text-base md:text-lg">
                      Studio
                    </th>
                    <th className="py-4 font-display text-base md:text-lg">
                      Org
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {COMPARE.map(([feat, ...vals]) => (
                    <tr key={feat as string} className="hairline-t">
                      <td className="py-4 pr-4 text-foreground/90">
                        {feat as string}
                      </td>
                      {(vals as (boolean | string)[]).map((v, i) => (
                        <PriceCell key={i} v={v} />
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-6 text-xs text-muted-foreground">
              <strong className="text-foreground">
                {IP_PER_RUPEE} Insight Points = {formatINR(1, code)}.
              </strong>{" "}
              Payouts start at{" "}
              <strong className="text-foreground">
                {formatINR(PAYOUT_MIN_INR, code)}
              </strong>{" "}
              to keep Razorpay fees from eating small balances.
            </p>
          </div>
        </section>

        <section className="hairline-t">
          <div className="container-wide grid gap-10 py-20 md:grid-cols-12">
            <div className="md:col-span-4">
              <p className="mb-3 text-xs tracking-[0.22em] text-primary uppercase">
                FAQ
              </p>
              <h2 className="font-display text-4xl leading-tight">
                Money, fairly explained.
              </h2>
            </div>
            <dl className="space-y-px md:col-span-8">
              {FAQ.map((f) => (
                <div key={f.q} className="hairline-t last:hairline-b py-5">
                  <dt className="mb-2 font-display text-xl">{f.q}</dt>
                  <dd className="leading-relaxed text-muted-foreground">
                    {f.a}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="hairline-t">
          <div className="container-wide py-24 text-center">
            <h2 className="font-display text-4xl md:text-5xl">
              Start writing in two minutes.
            </h2>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Button asChild size="lg">
                <Link href="/signup">Open your studio</Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/docs">Read the docs</Link>
              </Button>
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}
