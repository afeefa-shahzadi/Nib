"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { toast } from "sonner"
import { Bell, Check, FileText, IndianRupee, ThumbsUp, UserPlus } from "lucide-react"
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/actions/social"
import { supabase } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { ActivityNotification } from "@/components/activity-notification"
import { ACTIVITY_VERB } from "@/lib/activity-notifications"
import { Actor, Notif } from "@/lib/types/content"
import { errorText } from "@/lib/user-error"

type Filter = "all" | "unread" | "money" | "readers"
const MONEY = new Set(["sale", "curator_sale", "tip_received"])
const READERS = new Set(["clap", "response", "reply", "mention", "new_follower", "recommended"])
const PAGE = 50

function relTime(iso: string) {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return "just now"
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

function groupOf(iso: string) {
  const d = new Date(iso)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  if (d >= today) return "Today"
  if (d.getTime() >= today.getTime() - 6 * 86400000) return "This week"
  return "Earlier"
}

const EMPTY: Record<Filter, string> = {
  all: "No notifications yet.",
  unread: "You're all caught up.",
  money: "No sales or tips yet.",
  readers: "No claps, responses, mentions, followers or recommendations yet.",
}

// The notification list shared by /notifications and Studio, so every type
// shows in both. `writer` adds the Money and Readers filters.
export function NotificationsFeed({ writer = false }: { writer?: boolean }) {
  const [notifs, setNotifs] = useState<Notif[]>([])
  const [actors, setActors] = useState<Record<string, Actor>>({})
  const [state, setState] = useState<"loading" | "error" | "ready">("loading")
  const [more, setMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [filter, setFilter] = useState<Filter>("all")

  const refresh = useCallback(async () => {
    try {
      const r = await listNotifications()
      setNotifs(r.notifications as Notif[])
      setActors(r.actors)
      setMore(r.notifications.length === PAGE)
      setState("ready")
    } catch {
      setState((s) => (s === "ready" ? s : "error"))
    }
  }, [])

  useEffect(() => {
    requestAnimationFrame(() => {
      refresh()
    })
    const ch = supabase
      .channel(writer ? "studio-notifications-page" : "notifications-page")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications" }, () => refresh())
      .subscribe()
    return () => {
      supabase.removeChannel(ch)
    }
  }, [refresh, writer])

  const loadMore = async () => {
    const last = notifs[notifs.length - 1]
    if (!last) return
    setLoadingMore(true)
    try {
      const r = await listNotifications({ before: last.created_at })
      setNotifs((ns) => [...ns, ...(r.notifications as Notif[]).filter((n) => !ns.some((o) => o.id === n.id))])
      setActors((a) => ({ ...a, ...r.actors }))
      setMore(r.notifications.length === PAGE)
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setLoadingMore(false)
    }
  }

  const markAll = async () => {
    try {
      await markAllNotificationsRead()
      setNotifs((ns) => ns.map((n) => ({ ...n, read_at: n.read_at ?? new Date().toISOString() })))
      toast.success("All marked as read.")
    } catch (e) {
      toast.error(errorText(e))
    }
  }

  const markOne = async (id: string) => {
    try {
      await markNotificationRead({ data: { id } })
      setNotifs((ns) => ns.map((n) => (n.id === id ? { ...n, read_at: new Date().toISOString() } : n)))
    } catch {
      /* the row still opens; it stays unread */
    }
  }

  const unreadCount = notifs.filter((n) => !n.read_at).length
  const visible = notifs.filter((n) =>
    filter === "unread" ? !n.read_at : filter === "money" ? MONEY.has(n.type) : filter === "readers" ? READERS.has(n.type) : true
  )
  const groups: [string, Notif[]][] = []
  for (const n of visible) {
    const g = groupOf(n.created_at)
    const last = groups[groups.length - 1]
    if (last && last[0] === g) last[1].push(n)
    else groups.push([g, [n]])
  }

  if (state === "loading") {
    return (
      <div className="space-y-2" aria-busy="true">
        <Skeleton className="h-11 w-72 rounded-full" />
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-16 rounded-lg" />
        ))}
      </div>
    )
  }
  if (state === "error") {
    return (
      <div className="hairline rounded-lg p-6 text-center">
        <p className="font-medium text-foreground">Couldn&apos;t load your notifications</p>
        <Button
          variant="outline"
          className="mt-4 min-h-11"
          onClick={() => {
            setState("loading")
            refresh()
          }}
        >
          Try again
        </Button>
      </div>
    )
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <ToggleGroup
          type="single"
          variant="outline"
          value={filter}
          onValueChange={(v) => v && setFilter(v as Filter)}
          aria-label="Show"
          className="max-w-full overflow-x-auto"
        >
          <ToggleGroupItem value="all" className="min-h-11 px-4">
            All
          </ToggleGroupItem>
          <ToggleGroupItem value="unread" className="min-h-11 px-4">
            Unread{unreadCount > 0 && <span className="text-primary">({unreadCount})</span>}
          </ToggleGroupItem>
          {writer && (
            <>
              <ToggleGroupItem value="money" className="min-h-11 px-4">
                Money
              </ToggleGroupItem>
              <ToggleGroupItem value="readers" className="min-h-11 px-4">
                Readers
              </ToggleGroupItem>
            </>
          )}
        </ToggleGroup>
        <div className="flex flex-wrap gap-1">
          {unreadCount > 0 && (
            <Button variant="ghost" className="min-h-11" onClick={markAll}>
              <Check className="size-4" aria-hidden /> Mark all read
            </Button>
          )}
          <Button asChild variant="ghost" className="min-h-11">
            <Link href="/studio/settings#notifications">Notification settings</Link>
          </Button>
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="hairline rounded-lg px-4 py-16 text-center">
          <Bell className="mx-auto mb-3 size-6 text-muted-foreground" aria-hidden />
          <p className="text-sm text-muted-foreground">{EMPTY[filter]}</p>
        </div>
      ) : (
        <div className="space-y-6">
          {groups.map(([label, rows]) => (
            <section key={label} aria-label={label}>
              <h2 className="mb-2 text-sm font-medium text-muted-foreground">{label}</h2>
              <div className="hairline divide-y divide-border overflow-hidden rounded-lg">
                {rows.map((n) => (
                  <NotificationRow key={n.id} n={n} actors={actors} onRead={() => markOne(n.id)} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {more && (
        <Button variant="outline" className="mt-6 min-h-11 w-full" disabled={loadingMore} onClick={loadMore}>
          {loadingMore ? "Loading…" : "Load more"}
        </Button>
      )}
    </>
  )
}

function Row({
  href,
  unread,
  onRead,
  icon: Icon,
  children,
  when,
}: {
  href: string
  unread: boolean
  onRead: () => void
  icon: typeof Bell
  children: React.ReactNode
  when: string
}) {
  return (
    <Link
      href={href}
      onClick={onRead}
      className={`flex min-h-11 gap-3 px-4 py-3 transition-colors hover:bg-accent/40 ${unread ? "bg-primary/5" : ""}`}
    >
      <Icon className="mt-1 size-4 shrink-0 text-primary" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm break-words">{children}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{when}</p>
      </div>
      {unread && <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
    </Link>
  )
}

function NotificationRow({ n, actors, onRead }: { n: Notif; actors: Record<string, Actor>; onRead: () => void }) {
  const p = n.payload as {
    author_id?: string
    follower_id?: string
    sender_id?: string
    title?: string
    slug?: string
    amount_paise?: number
  }
  const unread = !n.read_at
  const when = relTime(n.created_at)
  const rupees = `₹${((p.amount_paise ?? 0) / 100).toLocaleString("en-IN")}`
  const name = (id?: string) => (id ? actors[id]?.display_name : undefined) ?? "Someone"

  if (n.type === "new_piece") {
    const author = p.author_id ? actors[p.author_id] : undefined
    return (
      <Row href={`/u/${author?.handle ?? "_"}/${p.slug ?? ""}`} unread={unread} onRead={onRead} icon={FileText} when={when}>
        <span className="font-medium">{author?.display_name ?? "Someone"}</span>{" "}
        <span className="text-muted-foreground">published</span> <span>{p.title ?? "a new piece"}</span>
      </Row>
    )
  }
  if (n.type === "new_follower") {
    const fol = p.follower_id ? actors[p.follower_id] : undefined
    return (
      <Row href={`/u/${fol?.handle ?? "_"}`} unread={unread} onRead={onRead} icon={UserPlus} when={when}>
        <span className="font-medium">{fol?.display_name ?? "Someone"}</span>{" "}
        <span className="text-muted-foreground">started following you</span>
      </Row>
    )
  }
  if (n.type === "recommended") {
    const by = p.sender_id ? actors[p.sender_id] : undefined
    return (
      <Row href={`/u/${by?.handle ?? "_"}`} unread={unread} onRead={onRead} icon={ThumbsUp} when={when}>
        <span className="font-medium">{by?.display_name ?? "Someone"}</span>{" "}
        <span className="text-muted-foreground">recommended you on their profile</span>
      </Row>
    )
  }
  if (MONEY.has(n.type)) {
    const verb =
      n.type === "tip_received"
        ? "tipped you"
        : n.type === "curator_sale"
          ? "bought from your collection · you earned"
          : "bought your work"
    return (
      <Row href="/studio/earnings" unread={unread} onRead={onRead} icon={IndianRupee} when={when}>
        <span className="font-medium">{name(p.sender_id)}</span> <span className="text-muted-foreground">{verb}</span>{" "}
        <span className="font-medium">{rupees}</span>
      </Row>
    )
  }
  if (n.type in ACTIVITY_VERB) {
    return <ActivityNotification n={n} actorName={p.sender_id ? actors[p.sender_id]?.display_name : undefined} when={when} onClick={onRead} />
  }
  return null
}
