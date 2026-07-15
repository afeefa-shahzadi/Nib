 
"use client"

import { useQuery } from "@tanstack/react-query"
import { CurrencySelector } from "@/components/currency-selector"
import {
  useCurrency,
  formatINRMarket,
  IP_PER_RUPEE,
  PAYOUT_MIN_INR,
} from "@/lib/currency"
import { monthlyLeaderboard } from "@/actions/monetization"
import {
  Coins,
  Heart,
  Rocket,
  Layers,
  Megaphone,
  Flame,
  Trophy,
  Sparkles,
} from "lucide-react"
import Link from "next/link"
import { formatCompactNumber } from "@/lib/utils"

type Stream = {
  icon: React.ReactNode
  title: string
  who: "Reader" | "Author" | "Curator" | "Annotator"
  payout: string
  blurb: string
  details: string[]
}

function streams(fmt: (rupees: number) => string): Stream[] {
  return [
    {
      icon: <Heart className="size-5 text-rose-500" />,
      title: "Tips from readers",
      who: "Author",
      payout: `${fmt(20)} – ∞ per tip`,
      blurb:
        "Readers tip pieces they love. You keep 90% on Free, 100% on Studio.",
      details: [
        "Free tier: 10% platform fee, 90% to author",
        "Studio tier: 0% platform fee, 100% to author",
        "Razorpay-settled, no monthly cap",
      ],
    },
    {
      icon: <Rocket className="size-5 text-primary" />,
      title: "Boosts (author-paid)",
      who: "Annotator",
      payout: `30% of every ${fmt(20)}–${fmt(200)} boost`,
      blurb:
        "Authors pay to surface a piece. 30% of the boost flows to that piece's top annotators.",
      details: [
        "Authors pay ₹20–200 per boost",
        "Platform retains 70% (covers placement + IP pool)",
        "30% split across the piece's top annotators by upvotes",
      ],
    },
    {
      icon: <Layers className="size-5 text-emerald-500" />,
      title: "Curator Collections",
      who: "Curator",
      payout: "15% of every sale in your collection",
      blurb:
        "Bundle paid pieces into a themed collection. You earn 15% of every sale; authors keep 70%.",
      details: [
        "Curator: 15% · Author: 70% · Platform: 15%",
        "Works on paid pieces and gated blocks",
        "No cap on collection size",
      ],
    },
    {
      icon: <Megaphone className="size-5 text-amber-500" />,
      title: "Sponsored Pieces",
      who: "Author",
      payout: "80% of the sponsor deal",
      blurb:
        "Accept brand sponsorships transparently. 80% to author, 20% to platform.",
      details: [
        "Disclosed via SponsoredBanner on the reader page",
        "You set the rate; sponsors pay through Razorpay",
        "Author can decline any sponsor at any time",
      ],
    },
    {
      icon: <Sparkles className="size-5 text-emerald-500" />,
      title: "Insight Points (daily quests)",
      who: "Reader",
      payout: `Up to 58 IP/day (≈ ${fmt(5.8)})`,
      blurb:
        "Auto-tracked as you read, clap, annotate, follow, publish, reply, or boost.",
      details: [
        "Reader quests cap at 25 IP/day (≈ ₹2.5)",
        "Author quests cap at 33 IP/day (≈ ₹3.3)",
        `${IP_PER_RUPEE} IP = ₹1; converts into your withdrawable balance`,
      ],
    },
    {
      icon: <Flame className="size-5 text-orange-500" />,
      title: "Reading-streak bonuses",
      who: "Reader",
      payout: "+50 / +250 / +1000 IP",
      blurb:
        "Show up daily. Every milestone drops a bonus into your IP balance.",
      details: [
        "7-day streak: +50 IP (≈ ₹5)",
        "30-day streak: +250 IP (≈ ₹25)",
        "100-day streak: +1000 IP (≈ ₹100)",
      ],
    },
    {
      icon: <Trophy className="size-5 text-amber-500" />,
      title: "Monthly leaderboard",
      who: "Reader",
      payout: "Top 10 IP earners share a bonus pool",
      blurb:
        "The most engaged readers and writers each month get a share of the monthly Insight Points pool.",
      details: [
        "Rank #1: +5000 IP (≈ ₹500)",
        "Ranks #2–3: +2500 IP each",
        "Ranks #4–10: +1000 IP each",
      ],
    },
    {
      icon: <Coins className="size-5 text-yellow-500" />,
      title: "Memberships (Studio)",
      who: "Author",
      payout: "100% of subscription revenue",
      blurb:
        "Studio authors run paid membership tiers. Recurring revenue, zero platform cut.",
      details: [
        "Requires Studio (₹499/mo)",
        "Set your own monthly price",
        "Razorpay handles renewals + GST",
      ],
    },
  ]
}

export default function EarnPage() {
  const { code } = useCurrency()
  const fmt = (r: number) => formatINRMarket(r, code)
  const leaderboardFn = monthlyLeaderboard
  const { data: lb } = useQuery({
    queryKey: ["earn-leaderboard"],
    queryFn: () => leaderboardFn(),
    staleTime: 5 * 60 * 1000,
  })

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <main className="flex-1">
        <section className="container-wide pt-16 pb-10 text-center md:pt-24">
          <p className="text-xs tracking-[0.22em] text-primary uppercase">
            Earn on Mycelium
          </p>
          <h1 className="mt-4 font-display text-4xl leading-[1.05] sm:text-5xl md:text-6xl">
            Eight ways to get paid
            <br />
            for thoughtful work.
          </h1>
          <p className="mx-auto mt-6 max-w-2xl px-4 text-base text-muted-foreground md:text-lg">
            No ads. No surveillance. Every rupee comes from readers who chose to
            pay, sponsors who chose to back you, or the monthly Insight Points
            pool.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3 text-xs text-muted-foreground">
            <span>Showing amounts in</span>
            <CurrencySelector />
            <span className="opacity-70">· paid out in INR via Razorpay</span>
          </div>
        </section>

        <section className="container-wide grid gap-4 pb-10 sm:grid-cols-2 md:gap-5 lg:grid-cols-3">
          {streams(fmt).map((s) => (
            <article
              key={s.title}
              className="surface flex flex-col rounded-xl border border-border/60 p-6"
            >
              <div className="flex items-center gap-3">
                {s.icon}
                <span className="text-[10px] tracking-[0.18em] text-muted-foreground uppercase">
                  {s.who}
                </span>
              </div>
              <h2 className="mt-3 font-display text-xl text-foreground">
                {s.title}
              </h2>
              <p className="mt-1 text-sm font-medium text-primary">
                {s.payout}
              </p>
              <p className="mt-2 text-sm text-muted-foreground">{s.blurb}</p>
              <ul className="mt-4 flex-1 space-y-1.5 text-xs text-foreground/80">
                {s.details.map((d) => (
                  <li key={d} className="flex gap-2">
                    <span className="mt-0.5 text-primary">·</span>
                    {d}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </section>

        <section className="hairline-t">
          <div className="container-wide grid items-start gap-10 py-14 md:grid-cols-2">
            <div>
              <p className="mb-3 text-xs tracking-[0.22em] text-primary uppercase">
                Cash out
              </p>
              <h2 className="font-display text-3xl leading-tight md:text-4xl">
                When does it become money?
              </h2>
              <ul className="mt-6 space-y-3 text-sm text-foreground/90">
                <li>
                  ·{" "}
                  <strong>
                    {IP_PER_RUPEE} Insight Points = {fmt(1)}.
                  </strong>{" "}
                  IP converts into your withdrawable balance automatically.
                </li>
                <li>
                  · Tips, Boost shares, Curator splits, and Sponsored deals
                  settle the moment the buyer&apos;s payment clears.
                </li>
                <li>
                  · <strong>Payout floor: {fmt(PAYOUT_MIN_INR)}.</strong> A
                  floor exists so Razorpay processing fees don&apos;t eat small
                  balances.
                </li>
                <li>
                  · Request a payout any time once you cross the floor — usually
                  settles within 2–3 business days.
                </li>
              </ul>
            </div>
            <div className="surface rounded-xl border border-border/60 p-6">
              <div className="mb-4 flex items-center gap-2">
                <Trophy className="size-4 text-amber-500" />
                <h3 className="font-display text-lg">
                  This month&apos;s leaderboard
                </h3>
              </div>
              {!lb || lb.entries.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No entries yet this month — be the first.
                </p>
              ) : (
                <ol className="space-y-2 text-sm">
                  {lb.entries.map((e) => (
                    <li
                      key={e.userId}
                      className="flex items-center justify-between gap-3"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <span className="w-6 font-display text-muted-foreground">
                          #{e.rank}
                        </span>
                        {e.handle ? (
                          <Link
                            href={`/u/${e.handle}`}
                            className="truncate hover:text-primary"
                          >
                            {e.displayName}
                          </Link>
                        ) : (
                          <span className="truncate">{e.displayName}</span>
                        )}
                      </span>
                      <span className="shrink-0 text-foreground tabular-nums">
                        {formatCompactNumber(e.points)} IP
                      </span>
                    </li>
                  ))}
                </ol>
              )}
              <p className="mt-4 text-xs text-muted-foreground">
                Updates hourly. Pool pays out on the 1st of next month.
              </p>
            </div>
          </div>
        </section>

        <section className="hairline-t">
          <div className="container-wide py-20 text-center">
            <h2 className="font-display text-3xl md:text-5xl">
              Start earning today.
            </h2>
            <p className="mt-4 text-muted-foreground">
              Sign up free. Your first published piece is eligible for tips,
              Boosts, and IP from day one.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link
                href="/signup"
                className="inline-flex items-center rounded-md bg-primary px-5 py-3 text-primary-foreground transition hover:opacity-90"
              >
                Get started free
              </Link>
              <Link
                href="/pricing"
                className="inline-flex items-center rounded-md border border-border px-5 py-3 transition hover:bg-muted"
              >
                See pricing
              </Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}
