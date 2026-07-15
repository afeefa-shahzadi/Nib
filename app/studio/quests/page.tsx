"use client"

import Link from "next/link"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { myQuestStatus, claimReward } from "@/actions/monetization"
import { getTier, xpForLevel } from "@/lib/tier"
import {
  Flame, Trophy, Sparkles, Check, Loader2, Zap,
  Target, Medal, ExternalLink,
} from "lucide-react"
import confetti from "canvas-confetti"


export default function GamificationPage() {
  const queryClient = useQueryClient()
  const [claiming, setClaiming] = useState<string | null>(null)
  const [mobileSection, setMobileSection] = useState<"goals" | "achievements">("goals")

  // React Query handles caching, deduplication, and window-focus refresh
  const { data: s, isLoading } = useQuery({
    queryKey: ["quest-status"],
    queryFn: () => myQuestStatus(),
    // Refresh when user returns to the tab (they may have read/written outside)
    refetchOnWindowFocus: true,
    // Data is considered fresh for 60 s; no unnecessary background polls
    staleTime: 60_000,
  })

  const handleClaim = async (id: string, type: "quest" | "achievement") => {
    try {
      setClaiming(id)
      const res = await claimReward(id, type)
      if (res.success) {
        confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 }, colors: ["#10b981", "#3b82f6", "#f59e0b"] })
        // Invalidate so React Query fetches fresh data immediately
        await queryClient.invalidateQueries({ queryKey: ["quest-status"] })
      }
    } catch (e) {
      console.error(e)
    } finally {
      setClaiming(null)
    }
  }

  if (isLoading || !s)
    return (
      <div className="inline-flex items-center gap-2 p-8 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Loading…
      </div>
    )

  const dailyQuests = s.quests.filter(q => q.quest_type === "daily")
  const lifetimeQuests = s.quests.filter(q => q.quest_type === "lifetime")

  const goalsPanel = (
    <div className="space-y-6">
      {dailyQuests.length > 0 && (
        <section>
          <SectionHeader
            icon={<Flame className="size-4 text-orange-500" />}
            title="Daily Quests"
            subtitle="Resets at midnight UTC"
          />
          <ul className="mt-3 space-y-2">
            {dailyQuests.map(q => (
              <QuestCard key={q.id} item={q} claiming={claiming} onClaim={handleClaim} />
            ))}
          </ul>
        </section>
      )}

      {lifetimeQuests.length > 0 && (
        <section>
          <SectionHeader
            icon={<Target className="size-4 text-primary" />}
            title="Active Goals"
            subtitle="Long-term milestones with XP + credit rewards"
          />
          <ul className="mt-3 space-y-2">
            {lifetimeQuests.map(q => (
              <QuestCard key={q.id} item={q} claiming={claiming} onClaim={handleClaim} />
            ))}
          </ul>
        </section>
      )}
    </div>
  )

  const achievementsPanel = (
    <section>
      <SectionHeader
        icon={<Medal className="size-4 text-amber-500" />}
        title="Achievements"
        subtitle="Tiered milestone badges · earn 2× XP"
      />
      {s.achievements.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">No achievements unlocked yet. Keep writing and reading!</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {s.achievements.map(a => (
            <AchievementCard key={a.id} item={a} claiming={claiming} onClaim={handleClaim} />
          ))}
        </ul>
      )}
    </section>
  )

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 p-4 md:p-8">
      {/* Header */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="font-display text-3xl">Quests &amp; Achievements</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Earn XP and rewards by writing, reading, and engaging.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-center gap-3 shrink-0 w-full sm:w-auto">
          <div className="flex w-full sm:w-auto items-center gap-3 rounded-xl border border-orange-500/20 bg-orange-500/5 px-4 py-3">
            <Flame className="size-6 text-orange-500" />
            <div>
              <div className="text-xs font-medium text-orange-600/80 uppercase tracking-wider">Streak</div>
              <div className="font-display text-xl font-bold text-orange-500 leading-none mt-1">
                {s.stats.current_streak} days
              </div>
            </div>
          </div>
          
          <div className="flex w-full sm:w-64 flex-col justify-center rounded-xl border border-border/50 bg-card px-4 py-3">
            {(() => {
              const tier = getTier(s.profile.level)
              const nextXp = tier.nextLevel ? xpForLevel(tier.nextLevel) : null
              const progressPct = nextXp ? Math.min(100, Math.round((s.profile.xp / nextXp) * 100)) : 100

              return (
                <>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm">{tier.emoji}</span>
                      <span className={`text-xs font-bold uppercase tracking-wider ${tier.color}`}>{tier.name}</span>
                    </div>
                    <div className="text-[10px] font-medium text-muted-foreground">
                      Lv {s.profile.level}
                    </div>
                  </div>
                  
                  {nextXp ? (
                    <div className="space-y-1.5">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div className={`h-full transition-all duration-500 ${tier.bgColor.replace('/10', '')}`} style={{ width: `${progressPct}%`, backgroundColor: 'currentColor' }} />
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-muted-foreground font-medium">
                        <span>{s.profile.xp.toLocaleString()} XP</span>
                        <span>{nextXp.toLocaleString()} XP</span>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs font-bold text-primary">MAX LEVEL</div>
                  )}
                </>
              )
            })()}
          </div>
        </div>
      </header>

      {/* Stats row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Stat icon={<Flame className="size-4 text-orange-500" />} label="Best Streak" value={`${s.stats.longest_streak}d`} />
        <Stat icon={<Trophy className="size-4 text-amber-500" />} label="Pieces Read" value={`${s.stats.pieces_read}`} />
        <Stat icon={<Zap className="size-4 text-blue-500" />} label="Pieces Written" value={`${s.stats.pieces_written}`} />
        <Stat icon={<Sparkles className="size-4 text-emerald-500" />} label="Tips Received" value={`${s.stats.tips_received}`} />
      </div>

      {/* Leaderboard link */}
      <Link
        href="/studio/leaderboard"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
      >
        <Trophy className="size-3.5" /> View Leaderboard
        <ExternalLink className="size-3" />
      </Link>

      {/* ── Mobile: section tab switcher ── */}
      <div className="flex sm:hidden gap-1 rounded-xl border border-border/50 bg-muted/40 p-1">
        <MobileTabBtn active={mobileSection === "goals"} onClick={() => setMobileSection("goals")}>
          <Target className="size-3.5" /> Goals
        </MobileTabBtn>
        <MobileTabBtn active={mobileSection === "achievements"} onClick={() => setMobileSection("achievements")}>
          <Medal className="size-3.5" /> Achievements
        </MobileTabBtn>
      </div>

      {/* ── Mobile: single panel ── */}
      <div className="sm:hidden">
        {mobileSection === "goals" ? goalsPanel : achievementsPanel}
      </div>

      {/* ── Desktop: 2-column grid ── */}
      <div className="hidden sm:grid gap-8 lg:grid-cols-2">
        <div>{goalsPanel}</div>
        <div>{achievementsPanel}</div>
      </div>

      <p className="text-xs text-muted-foreground">
        Progress refreshes when you switch back to this tab. Streaks tick automatically when you open Studio.
      </p>
    </div>
  )
}

function MobileTabBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-medium transition-colors ${
        active ? "bg-background shadow text-foreground" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {children}
    </button>
  )
}

function SectionHeader({ icon, title, subtitle }: { icon: React.ReactNode; title: string; subtitle: string }) {
  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-1.5 font-display text-base font-semibold">
        {icon} {title}
      </div>
      <p className="text-[11px] text-muted-foreground">{subtitle}</p>
    </div>
  )
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="surface rounded-xl border border-border/50 p-4 shadow-sm">
      <div className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        {icon} {label}
      </div>
      <div className="mt-2 font-display text-2xl font-bold">{value}</div>
    </div>
  )
}

type RewardItem = {
  id: string
  title: string
  description: string
  reward_xp: number
  is_claimed: boolean
  current: number
  target_value: number
  can_claim: boolean
  tier?: string
}

function ProgressBar({ current, target, claimed }: { current: number; target: number; claimed: boolean }) {
  if (claimed) return null
  const pct = Math.min(Math.round((current / target) * 100), 100)
  const done = current >= target
  return (
    <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-muted">
      <div
        className={`h-full transition-all duration-500 ${done ? "bg-emerald-500" : "bg-primary"}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  )
}

function ClaimButton({ item, claiming, onClaim, type }: { item: RewardItem; claiming: string | null; onClaim: (id: string, type: "quest" | "achievement") => void; type: "quest" | "achievement" }) {
  if (item.is_claimed) {
    return (
      <span className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-emerald-500/10 px-2.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
        <Check className="size-3.5" /> Claimed
      </span>
    )
  }
  if (item.can_claim) {
    return (
      <button
        onClick={() => onClaim(item.id, type)}
        disabled={claiming === item.id}
        className="inline-flex h-7 shrink-0 items-center justify-center rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground shadow transition-colors hover:bg-primary/90 disabled:opacity-50"
      >
        {claiming === item.id ? <Loader2 className="size-3.5 animate-spin" /> : "Claim"}
      </button>
    )
  }
  return (
    <span className="text-xs font-medium text-muted-foreground shrink-0">
      {item.current} / {item.target_value}
    </span>
  )
}

function QuestCard({ item, claiming, onClaim }: { item: RewardItem; claiming: string | null; onClaim: (id: string, type: "quest" | "achievement") => void }) {
  return (
    <li className={`surface overflow-hidden rounded-xl border p-4 shadow-sm transition-all ${item.is_claimed ? "border-emerald-500/20 bg-emerald-500/5 opacity-75" : "border-border/50 hover:border-border"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold leading-snug">{item.title}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">{item.description}</p>
          <p className="mt-2 text-xs font-medium text-primary">+{item.reward_xp} XP</p>
        </div>
        <ClaimButton item={item} claiming={claiming} onClaim={onClaim} type="quest" />
      </div>
      <ProgressBar current={item.current} target={item.target_value} claimed={item.is_claimed} />
    </li>
  )
}

const TIER_STYLES: Record<string, string> = {
  diamond: "bg-sky-500/10 text-sky-400",
  platinum: "bg-indigo-500/10 text-indigo-400",
  gold: "bg-amber-500/10 text-amber-500",
  silver: "bg-slate-300/20 text-slate-400",
  bronze: "bg-orange-700/10 text-orange-600",
}

function AchievementCard({ item, claiming, onClaim }: { item: RewardItem; claiming: string | null; onClaim: (id: string, type: "quest" | "achievement") => void }) {
  const tierStyle = item.tier ? (TIER_STYLES[item.tier] ?? "bg-muted text-muted-foreground") : ""
  return (
    <li className={`surface overflow-hidden rounded-xl border p-4 shadow-sm transition-all ${item.is_claimed ? "border-amber-500/20 bg-amber-500/5 opacity-75" : "border-border/50 hover:border-border"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-semibold leading-snug">{item.title}</h3>
            {item.tier && (
              <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${tierStyle}`}>
                {item.tier}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">{item.description}</p>
          <p className="mt-2 text-xs font-medium text-amber-500">+{item.reward_xp} XP</p>
        </div>
        <ClaimButton item={item} claiming={claiming} onClaim={onClaim} type="achievement" />
      </div>
      <ProgressBar current={item.current} target={item.target_value} claimed={item.is_claimed} />
    </li>
  )
}
