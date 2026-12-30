"use client"

import { useQuery } from "@tanstack/react-query"
import { listMyPieces, listMyTiers } from "@/actions/content"
import {
  createRoom,
  deleteRoom,
  listMyRooms,
  searchInvitableUsers,
  updateRoom,
} from "@/actions/debate"
import { listMyOrgs } from "@/actions/orgs"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Skeleton } from "@/components/ui/skeleton"
import { Badge } from "@/components/ui/badge"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import Link from "next/link"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { ChevronsUpDown, ExternalLink, Pencil, Plus, Trash2, X } from "lucide-react"
import { ACCESS_INFO } from "@/lib/content/debates/data"
import { AccessMode, InvitableUser } from "@/lib/types/content"
import { errorText } from "@/lib/user-error"

type Piece = { id: string; title: string; slug?: string | null; status?: string }
type Tier = { id: string; name: string; price_cents: number }
type Org = { id: string; name: string }
type MyRoom = {
  id: string
  title: string
  prompt: string | null
  access_mode: AccessMode
  required_tier_id: string | null
  org_id: string | null
  summary: string | null
  created_at: string
  piece: Piece | null
  reply_count: number
  last_activity: string
}
// null = closed; "new" = new room; a room = editing it
type Editing = MyRoom | "new" | null

const ALL = "all"

function ago(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 60) return "just now"
  const steps: [number, string][] = [
    [60, "minute"],
    [3600, "hour"],
    [86400, "day"],
    [604800, "week"],
    [2629800, "month"],
    [31557600, "year"],
  ]
  let unit = steps[0]
  for (const st of steps) if (s >= st[0]) unit = st
  const n = Math.floor(s / unit[0])
  return `${n} ${unit[1]}${n === 1 ? "" : "s"} ago`
}

// Searchable piece picker shared by the filter and the dialog.
function PiecePicker({
  pieces,
  value,
  onChange,
  placeholder,
  allLabel,
  labelledBy,
  invalid,
  describedBy,
}: {
  pieces: Piece[]
  value: string
  onChange: (id: string) => void
  placeholder: string
  allLabel?: string
  labelledBy?: string
  invalid?: boolean
  describedBy?: string
}) {
  const [open, setOpen] = useState(false)
  const current =
    value === ALL ? allLabel : pieces.find((p) => p.id === value)?.title
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-labelledby={labelledBy}
          aria-label={labelledBy ? undefined : "Filter by piece"}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          className="min-h-11 w-full min-w-0 justify-between font-normal"
        >
          <span className={`min-w-0 truncate ${current ? "" : "text-muted-foreground"}`}>
            {current ?? placeholder}
          </span>
          <ChevronsUpDown className="size-4 shrink-0 opacity-50" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-64 p-0" align="start">
        <Command>
          <CommandInput placeholder="Search your pieces" className="min-h-11" />
          <CommandList>
            <CommandEmpty>No pieces by that name.</CommandEmpty>
            {allLabel && (
              <CommandItem
                value={allLabel}
                className="min-h-11"
                onSelect={() => {
                  onChange(ALL)
                  setOpen(false)
                }}
              >
                {allLabel}
              </CommandItem>
            )}
            {pieces.map((p) => (
              <CommandItem
                key={p.id}
                value={`${p.title} ${p.id}`}
                className="min-h-11"
                onSelect={() => {
                  onChange(p.id)
                  setOpen(false)
                }}
              >
                <span className="truncate">{p.title}</span>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

export default function DebatesPage() {
  const q = useQuery({ queryKey: ["my-rooms"], queryFn: () => listMyRooms() })
  const pq = useQuery({ queryKey: ["my-pieces-debates"], queryFn: () => listMyPieces() })
  const tq = useQuery({ queryKey: ["my-tiers-debates"], queryFn: () => listMyTiers() })
  const oq = useQuery({ queryKey: ["my-orgs-debates"], queryFn: () => listMyOrgs() })

  const [editing, setEditing] = useState<Editing>(null)
  const [pieceFilter, setPieceFilter] = useState(ALL)

  const pieces = (pq.data ?? []) as Piece[]
  const tiers = (tq.data ?? []) as Tier[]
  const orgs = ((oq.data ?? []) as { org: Org | null }[])
    .map((o) => o.org)
    .filter((o): o is Org => !!o)
  const all = (q.data?.rooms ?? []) as MyRoom[]
  const handle = q.data?.handle ?? null
  const rooms = all.filter((r) => pieceFilter === ALL || r.piece?.id === pieceFilter)
  const roomPieces = pieces.filter((p) => all.some((r) => r.piece?.id === p.id))

  const accessLabel = (r: MyRoom) => {
    if (r.access_mode === "tier")
      return tiers.find((t) => t.id === r.required_tier_id)?.name ?? "One tier"
    if (r.access_mode === "org")
      return orgs.find((o) => o.id === r.org_id)?.name ?? "Organization"
    return ACCESS_INFO[r.access_mode]?.label ?? r.access_mode
  }

  const remove = async (id: string) => {
    try {
      await deleteRoom({ data: { id } })
      toast.success("Room deleted.")
      q.refetch()
    } catch (e) {
      toast.error(errorText(e))
    }
  }

  if (q.isPending || pq.isPending) {
    return (
      <div className="mx-auto w-full max-w-350 px-4 py-6 sm:px-6 md:px-8 md:py-8">
        <Skeleton className="mb-6 h-16 w-64" />
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-44 rounded-lg" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-350 px-4 py-6 sm:px-6 md:px-8 md:py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-foreground">Debates</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Rooms where readers argue a piece out.
          </p>
        </div>
        {all.length > 0 && (
          <Button className="min-h-11" onClick={() => setEditing("new")}>
            <Plus className="size-4" aria-hidden /> New room
          </Button>
        )}
      </div>

      {q.isError ? (
        <div className="surface rounded-lg p-6 text-center">
          <p className="font-medium text-foreground">Couldn&apos;t load your rooms</p>
          <Button variant="outline" className="mt-4 min-h-11" onClick={() => q.refetch()}>
            Try again
          </Button>
        </div>
      ) : all.length === 0 ? (
        <div className="surface flex flex-col items-center gap-2 rounded-lg p-8 text-center sm:p-12">
          <h2 className="font-display text-xl text-foreground">
            {pieces.length === 0 ? "Write a piece first" : "Open your first room"}
          </h2>
          <p className="max-w-md text-sm text-muted-foreground">
            A debate room sits under one of your pieces. Readers take a side, quote a
            paragraph and reply to each other.
          </p>
          {pieces.length === 0 ? (
            <Button asChild className="mt-4 min-h-11">
              <Link href="/studio/drafts">Write a piece</Link>
            </Button>
          ) : (
            <Button className="mt-4 min-h-11" onClick={() => setEditing("new")}>
              <Plus className="size-4" aria-hidden /> New room
            </Button>
          )}
        </div>
      ) : (
        <>
          {roomPieces.length > 1 && (
            <div className="mb-4 w-full sm:w-80">
              <PiecePicker
                pieces={roomPieces}
                value={pieceFilter}
                onChange={setPieceFilter}
                placeholder="All pieces"
                allLabel="All pieces"
              />
            </div>
          )}
          <div className="grid items-start gap-4 md:grid-cols-2">
            {rooms.map((r) => (
              <article key={r.id} className="surface flex min-w-0 flex-col gap-3 rounded-lg p-4 sm:p-6">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">{accessLabel(r)}</Badge>
                  {r.summary && <Badge variant="outline">Summary added</Badge>}
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-xl text-foreground">{r.title}</h2>
                  {r.prompt && <p className="mt-1 text-sm text-muted-foreground">{r.prompt}</p>}
                </div>
                <div className="min-w-0 text-sm text-muted-foreground">
                  {r.piece && (
                    <p className="truncate">
                      On{" "}
                      {handle && r.piece.slug && r.piece.status === "published" ? (
                        <Link href={`/u/${handle}/${r.piece.slug}`} className="text-foreground hover:underline">
                          {r.piece.title}
                        </Link>
                      ) : (
                        <span className="text-foreground">{r.piece.title}</span>
                      )}
                      {r.piece.status !== "published" && " (draft)"}
                    </p>
                  )}
                  <p className="mt-1">
                    {r.reply_count} repl{r.reply_count === 1 ? "y" : "ies"} ·{" "}
                    {r.reply_count ? `active ${ago(r.last_activity)}` : `opened ${ago(r.created_at)}`}
                  </p>
                </div>
                <div className="-ml-2 flex flex-wrap gap-1">
                  {handle && r.piece?.slug && r.piece.status === "published" && (
                    <Button asChild variant="ghost" className="min-h-11">
                      <Link href={`/u/${handle}/${r.piece.slug}#room-${r.id}`}>
                        <ExternalLink className="size-4" aria-hidden /> Open room
                      </Link>
                    </Button>
                  )}
                  <Button variant="ghost" className="min-h-11" onClick={() => setEditing(r)}>
                    <Pencil className="size-4" aria-hidden /> Edit
                  </Button>
                  <ConfirmDialog
                    trigger={
                      <Button variant="ghost" className="min-h-11">
                        <Trash2 className="size-4" aria-hidden /> Delete
                      </Button>
                    }
                    title="Delete this room?"
                    description="Every reply in it goes too. This can't be undone."
                    destructive
                    confirmLabel="Delete room"
                    onConfirm={() => remove(r.id)}
                  />
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      <RoomDialog
        key={editing === null ? "closed" : editing === "new" ? "new" : editing.id}
        editing={editing}
        pieces={pieces}
        tiers={tiers}
        orgs={orgs}
        defaultPiece={pieceFilter === ALL ? "" : pieceFilter}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null)
          q.refetch()
        }}
      />
    </div>
  )
}

type Errors = { piece?: string; title?: string; tier?: string; org?: string; invite?: string }

function RoomDialog({
  editing,
  pieces,
  tiers,
  orgs,
  defaultPiece,
  onClose,
  onSaved,
}: {
  editing: Editing
  pieces: Piece[]
  tiers: Tier[]
  orgs: Org[]
  defaultPiece: string
  onClose: () => void
  onSaved: () => void
}) {
  const existing = editing && editing !== "new" ? editing : null
  const [pieceId, setPieceId] = useState(defaultPiece)
  const [title, setTitle] = useState(existing?.title ?? "")
  const [prompt, setPrompt] = useState(existing?.prompt ?? "")
  const [access, setAccess] = useState<AccessMode>("public")
  const [tierId, setTierId] = useState("")
  const [orgId, setOrgId] = useState("")
  const [inviteQuery, setInviteQuery] = useState("")
  const [inviteResults, setInviteResults] = useState<InvitableUser[]>([])
  const [invitees, setInvitees] = useState<InvitableUser[]>([])
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (existing || access !== "invite") return
    const t = setTimeout(() => {
      searchInvitableUsers({ data: { query: inviteQuery } })
        .then(setInviteResults)
        .catch(() => setInviteResults([]))
    }, 200)
    return () => clearTimeout(t)
  }, [existing, access, inviteQuery])

  const err = (k: keyof Errors) =>
    errors[k] && (
      <p id={`room-${k}-error`} className="mt-1 text-sm text-destructive">
        {errors[k]}
      </p>
    )

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const found: Errors = {}
    if (!existing && !pieceId) found.piece = "Pick a piece."
    if (!title.trim()) found.title = "Give the room a title."
    if (!existing && access === "tier" && !tierId) found.tier = "Pick a tier."
    if (!existing && access === "org" && !orgId) found.org = "Pick an organization."
    if (!existing && access === "invite" && invitees.length === 0)
      found.invite = "Invite at least one person."
    setErrors(found)
    if (Object.keys(found).length) return

    setBusy(true)
    try {
      if (existing) {
        await updateRoom({ data: { id: existing.id, title: title.trim(), prompt: prompt.trim() || null } })
        toast.success("Room saved.")
      } else {
        await createRoom({
          data: {
            content_object_id: pieceId,
            title: title.trim(),
            prompt: prompt.trim() || null,
            access_mode: access,
            required_tier_id: access === "tier" ? tierId : null,
            org_id: access === "org" ? orgId : null,
            invite_user_ids: access === "invite" ? invitees.map((i) => i.id) : undefined,
          },
        })
        toast.success("Room opened.")
      }
      onSaved()
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={editing !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-x-hidden overflow-y-auto sm:max-w-lg">
        <form onSubmit={submit} noValidate className="min-w-0">
          <DialogHeader>
            <DialogTitle>{existing ? "Edit room" : "New room"}</DialogTitle>
            <DialogDescription>
              {existing
                ? `Who can join stays ${ACCESS_INFO[existing.access_mode]?.label.toLowerCase() ?? "as it is"}, so nobody loses a conversation they're in.`
                : "A place under one of your pieces for readers to argue it out."}
            </DialogDescription>
          </DialogHeader>

          <div className="my-6 min-w-0 space-y-6">
            {!existing && (
              <div className="min-w-0">
                <Label id="room-piece-label">Piece</Label>
                <div className="mt-2">
                  <PiecePicker
                    pieces={pieces}
                    value={pieceId}
                    onChange={(id) => {
                      setPieceId(id)
                      setErrors({ ...errors, piece: undefined })
                    }}
                    placeholder="Choose a piece"
                    labelledBy="room-piece-label"
                    invalid={!!errors.piece}
                    describedBy={errors.piece ? "room-piece-error" : undefined}
                  />
                </div>
                {err("piece")}
              </div>
            )}
            <div>
              <Label htmlFor="room-title">Title</Label>
              <Input
                id="room-title"
                className="mt-2 min-h-11"
                placeholder="Is this thesis defensible?"
                maxLength={200}
                value={title}
                aria-invalid={!!errors.title}
                aria-describedby={errors.title ? "room-title-error" : undefined}
                onChange={(e) => setTitle(e.target.value)}
              />
              {err("title")}
            </div>
            <div>
              <Label htmlFor="room-prompt">Prompt</Label>
              <Textarea
                id="room-prompt"
                className="mt-2"
                rows={3}
                maxLength={1000}
                placeholder="The question readers should take a side on"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
              />
            </div>

            {!existing && (
              <fieldset className="min-w-0">
                <legend className="text-sm font-medium">Who can join</legend>
                <RadioGroup
                  value={access}
                  onValueChange={(v) => setAccess(v as AccessMode)}
                  className="mt-2 gap-0 divide-y divide-border rounded-md border border-border"
                >
                  {(Object.keys(ACCESS_INFO) as AccessMode[]).map((m) => (
                    <label key={m} className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2">
                      <RadioGroupItem value={m} />
                      <span className="text-sm">
                        {ACCESS_INFO[m].label}
                        <span className="block text-muted-foreground">{ACCESS_INFO[m].hint}</span>
                      </span>
                    </label>
                  ))}
                </RadioGroup>
              </fieldset>
            )}

            {!existing && access === "tier" && (
              <ChoiceList
                label="Tier"
                id="room-tier"
                error={errors.tier}
                value={tierId}
                onChange={setTierId}
                options={tiers.map((t) => ({
                  id: t.id,
                  label: t.name,
                  hint: t.price_cents > 0 ? `₹${Math.round(t.price_cents / 100).toLocaleString("en-IN")} a month` : "Free",
                }))}
                empty={{ text: "You have no tiers yet.", href: "/studio/tiers", cta: "Create a tier" }}
              />
            )}

            {!existing && access === "org" && (
              <ChoiceList
                label="Organization"
                id="room-org"
                error={errors.org}
                value={orgId}
                onChange={setOrgId}
                options={orgs.map((o) => ({ id: o.id, label: o.name }))}
                empty={{ text: "You're not in an organization.", href: "/studio/org", cta: "Set one up" }}
              />
            )}

            {!existing && access === "invite" && (
              <div className="min-w-0">
                <Label htmlFor="room-invite">Invite people</Label>
                <p className="text-sm text-muted-foreground">Only people you follow or who follow you appear.</p>
                <Input
                  id="room-invite"
                  className="mt-2 min-h-11"
                  placeholder="Search by name or handle"
                  value={inviteQuery}
                  aria-invalid={!!errors.invite}
                  aria-describedby={errors.invite ? "room-invite-error" : undefined}
                  onChange={(e) => setInviteQuery(e.target.value)}
                />
                {err("invite")}
                <ul className="mt-2 max-h-48 divide-y divide-border overflow-y-auto rounded-md border border-border">
                  {inviteResults.length === 0 && (
                    <li className="px-3 py-4 text-center text-sm text-muted-foreground">
                      {inviteQuery ? "Nobody by that name in your follows." : "Nobody to show yet."}
                    </li>
                  )}
                  {inviteResults.map((u) => {
                    const added = invitees.some((i) => i.id === u.id)
                    return (
                      <li key={u.id}>
                        <button
                          type="button"
                          disabled={added}
                          onClick={() => {
                            setInvitees([...invitees, u])
                            setErrors({ ...errors, invite: undefined })
                          }}
                          className="flex min-h-11 w-full min-w-0 items-center gap-2 px-3 text-left text-sm hover:bg-accent disabled:opacity-60"
                        >
                          <span className="min-w-0 truncate">
                            <span className="font-medium text-foreground">{u.display_name}</span>{" "}
                            <span className="text-muted-foreground">@{u.handle}</span>
                          </span>
                          {added && <span className="ml-auto shrink-0 text-muted-foreground">Added</span>}
                        </button>
                      </li>
                    )
                  })}
                </ul>
                {invitees.length > 0 && (
                  <ul className="mt-3 flex flex-wrap gap-2" aria-label="Invited">
                    {invitees.map((u) => (
                      <li key={u.id} className="flex items-center rounded-full bg-secondary pl-3 text-sm">
                        @{u.handle}
                        <button
                          type="button"
                          className="flex size-11 items-center justify-center rounded-full hover:bg-accent"
                          aria-label={`Remove @${u.handle}`}
                          onClick={() => setInvitees(invitees.filter((i) => i.id !== u.id))}
                        >
                          <X className="size-4" aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" className="min-h-11" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="min-h-11" disabled={busy}>
              {busy ? "Saving…" : existing ? "Save room" : "Open room"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// A short list of labelled radio choices (tiers, organizations) with an empty
// state that points to where to make one.
function ChoiceList({
  label,
  id,
  error,
  value,
  onChange,
  options,
  empty,
}: {
  label: string
  id: string
  error?: string
  value: string
  onChange: (v: string) => void
  options: { id: string; label: string; hint?: string }[]
  empty: { text: string; href: string; cta: string }
}) {
  return (
    <fieldset className="min-w-0" aria-describedby={error ? `${id}-error` : undefined}>
      <legend className="text-sm font-medium">{label}</legend>
      {options.length === 0 ? (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <p className="text-sm text-muted-foreground">{empty.text}</p>
          <Button asChild variant="outline" className="min-h-11">
            <Link href={empty.href}>{empty.cta}</Link>
          </Button>
        </div>
      ) : (
        <RadioGroup
          value={value}
          onValueChange={onChange}
          className="mt-2 gap-0 divide-y divide-border rounded-md border border-border"
        >
          {options.map((o) => (
            <label key={o.id} className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 px-3 py-2">
              <RadioGroupItem value={o.id} />
              <span className="min-w-0 text-sm">
                <span className="block truncate">{o.label}</span>
                {o.hint && <span className="block text-muted-foreground">{o.hint}</span>}
              </span>
            </label>
          ))}
        </RadioGroup>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  )
}
