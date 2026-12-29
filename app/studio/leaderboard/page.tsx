"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { ChevronLeft, ChevronRight, Crown, Flame, Medal, Search } from "lucide-react"
import { monthlyLeaderboard, streakLeaderboard } from "@/actions/monetization"
import { getMyProfile } from "@/actions/content"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

type Tab = "xp" | "streak"
type Row = {
  rank: number
  userId: string
  handle?: string | null
  displayName: string
  avatarUrl?: string | null
  value: number
  level?: number
  sub?: string
}
const PAGE = 10
const LEVELS: Record<string, [number, number]> = { low: [1, 4], mid: [5, 14], high: [15, Infinity] }
const n = (v: number) => v.toLocaleString("en-IN")

function Rank({ rank }: { rank: number }) {
  if (rank === 1) return <Crown className="size-5 text-note" aria-label="1st" />
  if (rank === 2) return <Medal className="size-5 text-muted-foreground" aria-label="2nd" />
  if (rank === 3) return <Medal className="size-5 text-warn" aria-label="3rd" />
  return <span className="text-sm text-muted-foreground tabular-nums">{rank}</span>
}

export default function LeaderboardPage() {
  const [tab, setTab] = useState<Tab>("xp")
  const [search, setSearch] = useState("")
  const [level, setLevel] = useState("all")
  const [page, setPage] = useState(1)
  const xp = useQuery({ queryKey: ["lb-xp"], queryFn: () => monthlyLeaderboard() })
  const st = useQuery({ queryKey: ["lb-streak"], queryFn: () => streakLeaderboard(), enabled: tab === "streak" })
  const me = useQuery({ queryKey: ["my-profile"], queryFn: () => getMyProfile() })
  const myId = (me.data as { id?: string } | undefined)?.id
  const q = tab === "xp" ? xp : st

  const rows: Row[] = useMemo(() => {
    if (tab === "xp")
      return (xp.data?.entries ?? []).map((e) => ({ ...e, value: e.points, sub: `Level ${e.level}` }))
    return (st.data?.entries ?? []).map((e) => ({
      ...e,
      value: e.currentStreak,
      sub: `Best ${e.longestStreak}${e.isActiveToday ? " · active today" : ""}`,
    }))
  }, [tab, xp.data, st.data])

  const shown = rows.filter((r) => {
    const t = search.trim().toLowerCase()
    if (t && !r.displayName.toLowerCase().includes(t) && !(r.handle ?? "").toLowerCase().includes(t)) return false
    if (tab === "xp" && level !== "all") {
      const [lo, hi] = LEVELS[level]
      if ((r.level ?? 1) < lo || (r.level ?? 1) > hi) return false
    }
    return true
  })
  const pages = Math.max(1, Math.ceil(shown.length / PAGE))
  const cur = Math.min(page, pages)
  const slice = shown.slice((cur - 1) * PAGE, cur * PAGE)
  const mine = q.data?.me
  const unit = (v: number) => (tab === "xp" ? "XP" : v === 1 ? "day" : "days")

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6 sm:px-6 md:px-8 md:py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-foreground">Leaderboard</h1>
          <p className="mt-1 text-sm text-muted-foreground">Ranked by XP from quests, and by daily streaks.</p>
        </div>
        <Button asChild variant="outline" className="min-h-11">
          <Link href="/leaderboard">See the public leaderboard</Link>
        </Button>
      </div>

      <ToggleGroup
        type="single"
        variant="outline"
        value={tab}
        onValueChange={(v) => {
          if (!v) return
          setTab(v as Tab)
          setPage(1)
        }}
        aria-label="Rank by"
      >
        <ToggleGroupItem value="xp" className="min-h-11 px-5">
          XP
        </ToggleGroupItem>
        <ToggleGroupItem value="streak" className="min-h-11 px-5">
          <Flame className="size-4 text-warn" aria-hidden /> Streaks
        </ToggleGroupItem>
      </ToggleGroup>

      {mine && (
        <div className="surface flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-lg px-4 py-3">
          {mine.hidden ? (
            <>
              <p className="text-sm text-muted-foreground">You&apos;re hidden from leaderboards.</p>
              <Button asChild variant="ghost" className="min-h-11">
                <Link href="/studio/settings#data">Change in Settings</Link>
              </Button>
            </>
          ) : mine.rank ? (
            <p className="text-sm text-foreground">
              You&apos;re <span className="font-semibold">#{n(mine.rank)}</span>
              <span className="text-muted-foreground"> · {n(mine.points)} {unit(mine.points)}</span>
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              {tab === "xp" ? "Claim a quest to get on the board." : "Open Studio two days running to start a streak."}
            </p>
          )}
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            aria-label="Search by name or handle"
            placeholder="Search by name or handle"
            className="min-h-11 pl-9"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
          />
        </div>
        {tab === "xp" && (
          <Select
            value={level}
            onValueChange={(v) => {
              setLevel(v)
              setPage(1)
            }}
          >
            <SelectTrigger aria-label="Level" className="min-h-11 w-full sm:w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All levels</SelectItem>
              <SelectItem value="low">Levels 1–4</SelectItem>
              <SelectItem value="mid">Levels 5–14</SelectItem>
              <SelectItem value="high">Level 15 and up</SelectItem>
            </SelectContent>
          </Select>
        )}
      </div>

      {q.isPending ? (
        <div className="space-y-2" aria-busy="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-16 rounded-lg" />
          ))}
        </div>
      ) : q.isError ? (
        <div className="surface rounded-lg p-6 text-center">
          <p className="font-medium text-foreground">Couldn&apos;t load the leaderboard</p>
          <Button variant="outline" className="mt-4 min-h-11" onClick={() => q.refetch()}>
            Try again
          </Button>
        </div>
      ) : slice.length === 0 ? (
        <div className="surface rounded-lg p-8 text-center text-sm text-muted-foreground">
          {rows.length === 0
            ? tab === "xp"
              ? "Nobody has earned XP yet. Claim a quest to be first."
              : "No live streaks right now."
            : "Nobody matches that search."}
        </div>
      ) : (
        <ol className="surface divide-y divide-border overflow-hidden rounded-lg">
          {slice.map((r) => {
            const you = r.userId === myId
            const body = (
              <>
                <span className="grid w-8 shrink-0 place-items-center">
                  <Rank rank={r.rank} />
                </span>
                <Avatar className="size-10 shrink-0">
                  {r.avatarUrl && <AvatarImage src={r.avatarUrl} alt="" />}
                  <AvatarFallback>{r.displayName.charAt(0).toUpperCase()}</AvatarFallback>
                </Avatar>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-foreground">
                    {r.displayName}
                    {you && <span className="text-primary"> (you)</span>}
                  </span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {r.handle ? `@${r.handle} · ` : ""}
                    {r.sub}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-display text-lg text-foreground tabular-nums">{n(r.value)}</span>
                  <span className="block text-sm text-muted-foreground">{unit(r.value)}</span>
                </span>
              </>
            )
            const cls = `flex min-h-16 items-center gap-3 px-4 py-3 ${you ? "bg-primary/5" : ""}`
            return (
              <li key={r.userId}>
                {r.handle ? (
                  <Link href={`/u/${r.handle}`} className={`${cls} hover:bg-accent/40`}>
                    {body}
                  </Link>
                ) : (
                  <div className={cls}>{body}</div>
                )}
              </li>
            )
          })}
        </ol>
      )}

      {pages > 1 && (
        <nav className="flex items-center justify-between gap-2" aria-label="Pages">
          <Button variant="outline" className="min-h-11" disabled={cur === 1} onClick={() => setPage(cur - 1)}>
            <ChevronLeft className="size-4" aria-hidden /> Previous
          </Button>
          <p className="text-sm text-muted-foreground tabular-nums">
            {cur} of {pages}
          </p>
          <Button variant="outline" className="min-h-11" disabled={cur === pages} onClick={() => setPage(cur + 1)}>
            Next <ChevronRight className="size-4" aria-hidden />
          </Button>
        </nav>
      )}
    </div>
  )
}
