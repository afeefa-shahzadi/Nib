"use client"

import { useEffect, useState, useCallback } from "react"
import { myQuestStatus } from "@/actions/monetization"
import { Flame, Trophy, Sparkles, Check, Loader2 } from "lucide-react"

const LABELS: Record<string, string> = {
  read_3: "Read 3 pieces today",
  annotate_1: "Leave 1 annotation",
  clap_5: "Clap on 5 different pieces",
  follow_1: "Follow a new author",
  publish_1: "Publish 1 piece",
  reply_1: "Reply to a reader's annotation",
  boost_1: "Boost a piece",
}

type S = Awaited<ReturnType<typeof myQuestStatus>>

export default function QuestsPage() {
  const status = myQuestStatus
  const [s, setS] = useState<S | null>(null)

  const reload = useCallback(() => {
    status()
      .then(setS)
      .catch(() => {})
  }, [status])

  useEffect(() => {
    reload()
    const i = window.setInterval(reload, 15_000)
    return () => window.clearInterval(i)
  }, [reload])

  if (!s)
    return (
      <div className="inline-flex items-center gap-2 p-8 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Loading…
      </div>
    )

  return (
    <div className="mx-auto w-full max-w-350 space-y-8 p-6 md:p-8">
      <header>
        <h1 className="font-display text-3xl">Daily Quests</h1>
        <p className="text-sm text-muted-foreground">
          Auto-tracked as you read, write, and engage. Earned points feed the
          monthly Insight Points pool.
        </p>
      </header>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <Stat
          icon={<Flame className="size-4 text-orange-500" />}
          label="Streak"
          value={`${s.streak} days`}
        />
        <Stat
          icon={<Trophy className="size-4 text-amber-500" />}
          label="Longest"
          value={`${s.longest} days`}
        />
        <Stat
          icon={<Sparkles className="size-4 text-primary" />}
          label="Total points"
          value={s.totalPoints.toString()}
        />
      </div>

      <QuestSection title="Reader quests" keys={s.reader} status={s} />
      <QuestSection title="Author quests" keys={s.author} status={s} />

      <p className="text-xs text-muted-foreground">
        Progress refreshes every 15 seconds. Quests reset at midnight local
        time.
      </p>
    </div>
  )
}

function QuestSection({
  title,
  keys,
  status,
}: {
  title: string
  keys: readonly string[]
  status: S
}) {
  return (
    <section>
      <h2 className="mb-3 font-display text-lg">{title}</h2>
      <ul className="space-y-2">
        {keys.map((key) => {
          const k = key as keyof typeof status.progress
          const prog = status.progress[k]
          const done = status.questsCompleted.includes(key)
          const pct = Math.round((prog.current / prog.target) * 100)
          return (
            <li key={key} className="surface rounded-md p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium">{LABELS[key] ?? key}</p>
                  <p className="text-xs text-muted-foreground">
                    +{status.points[key as keyof typeof status.points]} Insight
                    Points · {prog.current}/{prog.target}
                  </p>
                </div>
                {done ? (
                  <span className="inline-flex shrink-0 items-center gap-1.5 text-sm text-emerald-500">
                    <Check className="size-4" /> Claimed
                  </span>
                ) : (
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {pct}%
                  </span>
                )}
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full transition-all ${done ? "bg-emerald-500" : "bg-primary"}`}
                  style={{ width: `${Math.min(pct, 100)}%` }}
                />
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function Stat({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode
  label: string
  value: string
}) {
  return (
    <div className="surface rounded-md p-4">
      <div className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        {icon} {label}
      </div>
      <div className="mt-1 font-display text-2xl">{value}</div>
    </div>
  )
}
