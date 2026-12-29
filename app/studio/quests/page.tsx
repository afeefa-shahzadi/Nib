"use client"

import Link from "next/link"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import confetti from "canvas-confetti"
import { toast } from "sonner"
import { Check, Coins, Flame, Loader2, Medal, Sparkles, Target, Trophy, Zap } from "lucide-react"
import { myQuestStatus, claimReward } from "@/actions/monetization"
import { getTier, levelProgress } from "@/lib/tier"
import { cssColor } from "@/lib/css-color"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

type RewardItem = {
  id: string
  title: string
  description: string
  reward_xp: number
  reward_credits?: number | null
  is_claimed: boolean
  current: number
  target_value: number
  can_claim: boolean
  tier?: string
}
type Kind = "quest" | "achievement"
const n = (v: number) => v.toLocaleString("en-IN")
// Stored titles carry a date ("Daily Login (2026-12-29)") or a "Quest:" prefix.
const cleanTitle = (t: string) => t.replace(/^Quest:\s*/, "").replace(/\s*\(\d{4}-\d{2}-\d{2}\)$/, "")

export default function QuestsPage() {
  const queryClient = useQueryClient()
  const [claiming, setClaiming] = useState<string | null>(null)
  const [tab, setTab] = useState<"goals" | "achievements">("goals")
  const q = useQuery({
    queryKey: ["quest-status"],
    queryFn: () => myQuestStatus(),
    refetchOnWindowFocus: true,
    staleTime: 60_000,
  })

  const claim = async (id: string, type: Kind) => {
    setClaiming(id)
    try {
      const res = await claimReward(id, type)
      if (res.success) {
        confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 }, colors: ["--success", "--info", "--note"].map(cssColor) })
        const got = [`+${n(res.reward_xp ?? 0)} XP`, res.reward_credits ? `+${n(res.reward_credits)} credits` : null]
          .filter(Boolean)
          .join(" · ")
        toast.success(`Claimed ${got}.`, {
          description: res.tier_changed
            ? `You reached ${res.tier_changed.to.name}.`
            : res.new_level
              ? `You're now level ${res.new_level}.`
              : undefined,
        })
      } else {
        const msg: Record<string, string> = {
          expired: "This daily quest has expired.",
          already_claimed: "Already claimed.",
          not_earned: "You haven't completed this yet.",
        }
        toast.error(msg[res.reason as string] ?? "Couldn't claim this reward.")
      }
    } catch {
      toast.error("Couldn't claim this reward. Try again.")
    } finally {
      setClaiming(null)
      queryClient.invalidateQueries({ queryKey: ["quest-status"] })
    }
  }

  const wrap = "mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 md:px-8 md:py-8"
  if (q.isPending) {
    return (
      <div className={`${wrap} space-y-6`} aria-busy="true">
        <Skeleton className="h-16 w-64" />
        <Skeleton className="h-32 rounded-lg" />
        <div className="grid grid-cols-3 gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 rounded-lg" />
          ))}
        </div>
        <Skeleton className="h-64 rounded-lg" />
      </div>
    )
  }
  if (q.isError || !q.data) {
    return (
      <div className={wrap}>
        <h1 className="font-display text-3xl text-foreground">Quests</h1>
        <div className="surface mt-6 rounded-lg p-6 text-center">
          <p className="font-medium text-foreground">Couldn&apos;t load your quests</p>
          <Button variant="outline" className="mt-4 min-h-11" onClick={() => q.refetch()}>
            Try again
          </Button>
        </div>
      </div>
    )
  }

  const s = q.data
  const tier = getTier(s.profile.level)
  const inLevel = Math.round(levelProgress(s.profile.xp) * 1000)
  const daily = s.quests.filter((x) => x.quest_type === "daily") as RewardItem[]
  const lifetime = s.quests.filter((x) => x.quest_type === "lifetime") as RewardItem[]

  const goals = (
    <div className="space-y-8">
      {daily.length > 0 && (
        <Section icon={<Flame className="size-4 text-warn" aria-hidden />} title="Today" subtitle="New quests at midnight UTC">
          {daily.map((x) => (
            <RewardCard key={x.id} item={x} kind="quest" claiming={claiming} onClaim={claim} />
          ))}
        </Section>
      )}
      {lifetime.length > 0 && (
        <Section icon={<Target className="size-4 text-primary" aria-hidden />} title="Goals" subtitle="Milestones you work towards over time">
          {lifetime.map((x) => (
            <RewardCard key={x.id} item={x} kind="quest" claiming={claiming} onClaim={claim} />
          ))}
        </Section>
      )}
    </div>
  )
  const achievements = (
    <Section icon={<Medal className="size-4 text-note" aria-hidden />} title="Achievements" subtitle="Badges for reaching each milestone">
      {s.achievements.length === 0 ? (
        <p className="text-sm text-muted-foreground">You&apos;ve earned every achievement there is.</p>
      ) : (
        (s.achievements as RewardItem[]).map((a) => (
          <RewardCard key={a.id} item={a} kind="achievement" claiming={claiming} onClaim={claim} />
        ))
      )}
    </Section>
  )

  return (
    <div className={`${wrap} space-y-6`}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-foreground">Quests</h1>
          <p className="mt-1 text-sm text-muted-foreground">Earn XP and credits by writing, reading and taking part.</p>
        </div>
        <Button asChild variant="outline" className="min-h-11">
          <Link href="/studio/leaderboard">
            <Trophy className="size-4" aria-hidden /> Leaderboard
          </Link>
        </Button>
      </div>

      <div className="surface grid gap-6 rounded-lg p-4 sm:grid-cols-3 sm:p-6">
        <div>
          <p className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
            <Flame className="size-4 text-warn" aria-hidden /> Streak
          </p>
          <p className="mt-1 font-display text-2xl text-foreground tabular-nums">
            {s.stats.current_streak} {s.stats.current_streak === 1 ? "day" : "days"}
          </p>
          <p className="text-sm text-muted-foreground">Best {s.stats.longest_streak}</p>
        </div>
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
            <span aria-hidden>{tier.emoji}</span> {tier.name}
          </p>
          <p className="mt-1 font-display text-2xl text-foreground tabular-nums">Level {s.profile.level}</p>
          <div
            className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-label="Progress to the next level"
            aria-valuemin={0}
            aria-valuemax={1000}
            aria-valuenow={inLevel}
          >
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${inLevel / 10}%` }} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground tabular-nums">
            {n(inLevel)} / 1,000 XP to level {s.profile.level + 1}
          </p>
        </div>
        <div>
          <p className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
            <Coins className="size-4 text-note" aria-hidden /> Credits
          </p>
          <p className="mt-1 font-display text-2xl text-foreground tabular-nums">{n(s.profile.credits)}</p>
          <p className="text-sm text-muted-foreground">Spend them to restore a broken streak.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-3">
        <Stat icon={<Trophy className="size-4 text-note" aria-hidden />} label="Pieces read" value={s.stats.pieces_read} />
        <Stat icon={<Zap className="size-4 text-info" aria-hidden />} label="Pieces written" value={s.stats.pieces_written} />
        <Stat icon={<Sparkles className="size-4 text-success" aria-hidden />} label="Tips received" value={s.stats.tips_received} />
      </div>

      <ToggleGroup
        type="single"
        variant="outline"
        value={tab}
        onValueChange={(v) => v && setTab(v as typeof tab)}
        aria-label="Show"
        className="w-full sm:hidden"
      >
        <ToggleGroupItem value="goals" className="min-h-11 flex-1">
          Quests
        </ToggleGroupItem>
        <ToggleGroupItem value="achievements" className="min-h-11 flex-1">
          Achievements
        </ToggleGroupItem>
      </ToggleGroup>
      <div className="sm:hidden">{tab === "goals" ? goals : achievements}</div>
      <div className="hidden gap-8 sm:grid lg:grid-cols-2">
        {goals}
        {achievements}
      </div>

      <p className="text-sm text-muted-foreground">
        Progress refreshes when you come back to this tab. Your streak ticks over when you open Studio.
      </p>
    </div>
  )
}

function Section({
  icon,
  title,
  subtitle,
  children,
}: {
  icon: React.ReactNode
  title: string
  subtitle: string
  children: React.ReactNode
}) {
  return (
    <section className="min-w-0">
      <h2 className="inline-flex items-center gap-1.5 font-display text-lg text-foreground">
        {icon} {title}
      </h2>
      <p className="text-sm text-muted-foreground">{subtitle}</p>
      <ul className="mt-3 space-y-2">{children}</ul>
    </section>
  )
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <div className="surface rounded-lg p-4">
      <p className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
        {icon} {label}
      </p>
      <p className="mt-1 font-display text-2xl text-foreground tabular-nums">{n(value)}</p>
    </div>
  )
}

const TIER_STYLES: Record<string, string> = {
  diamond: "border-primary/40 bg-primary/10 text-primary",
  platinum: "border-info/40 bg-info/10 text-info",
  gold: "border-note/40 bg-note/10 text-note",
  silver: "border-border bg-muted text-foreground/80",
  bronze: "border-warn/40 bg-warn/10 text-warn",
}

function RewardCard({
  item,
  kind,
  claiming,
  onClaim,
}: {
  item: RewardItem
  kind: Kind
  claiming: string | null
  onClaim: (id: string, type: Kind) => void
}) {
  const target = Number(item.target_value)
  const pct = Math.min(100, Math.round((item.current / Math.max(1, target)) * 100))
  const reward = [`+${n(item.reward_xp)} XP`, item.reward_credits ? `+${n(item.reward_credits)} credits` : null]
    .filter(Boolean)
    .join(" · ")
  return (
    <li className={`surface min-w-0 rounded-lg p-4 ${item.is_claimed ? "opacity-75" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-medium break-words text-foreground">{cleanTitle(item.title)}</h3>
            {item.tier && (
              <span className={`rounded-full border px-2 py-0.5 text-xs capitalize ${TIER_STYLES[item.tier] ?? "border-border"}`}>
                {item.tier}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-sm text-muted-foreground">{item.description}</p>
          <p className="mt-2 text-sm font-medium text-primary">{reward}</p>
        </div>
        {item.is_claimed ? (
          <span className="inline-flex min-h-11 shrink-0 items-center gap-1 text-sm text-success">
            <Check className="size-4" aria-hidden /> Claimed
          </span>
        ) : item.can_claim ? (
          <Button className="min-h-11 shrink-0" disabled={claiming === item.id} onClick={() => onClaim(item.id, kind)}>
            {claiming === item.id ? <Loader2 className="size-4 animate-spin" aria-label="Claiming" /> : "Claim"}
          </Button>
        ) : null}
      </div>
      {!item.is_claimed && (
        <div className="mt-3 flex items-center gap-3">
          <div
            className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-label={`${cleanTitle(item.title)} progress`}
            aria-valuemin={0}
            aria-valuemax={target}
            aria-valuenow={Math.min(item.current, target)}
          >
            <div className={`h-full rounded-full ${pct >= 100 ? "bg-success" : "bg-primary"}`} style={{ width: `${pct}%` }} />
          </div>
          <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
            {n(Math.min(item.current, target))} / {n(target)}
          </span>
        </div>
      )}
    </li>
  )
}
