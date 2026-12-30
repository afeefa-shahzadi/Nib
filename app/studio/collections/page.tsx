"use client"

import { useQuery } from "@tanstack/react-query"
import { useState } from "react"
import Link from "next/link"
import { toast } from "sonner"
import {
  myCollections,
  createCollection,
  updateCollection,
  deleteCollection,
  getCollection,
  addToCollection,
  removeFromCollection,
  reorderCollection,
} from "@/actions/monetization"
import { listMyPieces } from "@/actions/content"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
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
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { ArrowDown, ArrowUp, Bookmark, ExternalLink, Pencil, Plus, Trash2, X } from "lucide-react"
import { errorText } from "@/lib/user-error"

type Row = Awaited<ReturnType<typeof myCollections>>[number]
type Piece = { id: string; title: string }
// null = closed; "new" = new collection; a Row = editing it
type Editing = Row | "new" | null

const TYPES: Record<string, { label: string; hint: string }> = {
  list: { label: "Reading list", hint: "Pieces worth reading, in any order" },
  course: { label: "Course", hint: "Read in order to learn something" },
  playbook: { label: "Playbook", hint: "Pieces to come back to when doing the work" },
}
const plural = (n: number) => `${n} piece${n === 1 ? "" : "s"}`

export default function CollectionsPage() {
  const q = useQuery({ queryKey: ["my-collections"], queryFn: () => myCollections() })
  const [editing, setEditing] = useState<Editing>(null)
  const [openId, setOpenId] = useState<string | null>(null)

  const all = (q.data ?? []) as Row[]
  const saved = all.find((c) => c.is_personal)
  const rows = all.filter((c) => !c.is_personal)

  const remove = async (id: string) => {
    try {
      await deleteCollection({ data: { id } })
      toast.success("Collection deleted.")
      q.refetch()
    } catch (e) {
      toast.error(errorText(e))
    }
  }

  if (q.isPending) {
    return (
      <div className="mx-auto w-full max-w-350 px-4 py-6 sm:px-6 md:px-8 md:py-8">
        <Skeleton className="mb-6 h-16 w-64" />
        <Skeleton className="mb-4 h-16 rounded-lg" />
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
          <h1 className="font-display text-3xl text-foreground">Collections</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Reading paths of your own and other writers&apos; pieces. When a reader buys a
            piece through your collection, you earn 15%.
          </p>
        </div>
        {rows.length > 0 && (
          <Button className="min-h-11" onClick={() => setEditing("new")}>
            <Plus className="size-4" aria-hidden /> New collection
          </Button>
        )}
      </div>

      {q.isError ? (
        <div className="surface rounded-lg p-6 text-center">
          <p className="font-medium text-foreground">Couldn&apos;t load your collections</p>
          <Button variant="outline" className="mt-4 min-h-11" onClick={() => q.refetch()}>
            Try again
          </Button>
        </div>
      ) : (
        <>
          {saved && (
            <Link
              href={`/collections/${saved.id}`}
              className="surface mb-6 flex min-h-11 items-center gap-3 rounded-lg px-4 py-3 hover:bg-accent"
            >
              <Bookmark className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="font-medium text-foreground">Saved</span>
                <span className="block text-sm text-muted-foreground">
                  {plural(saved.piece_count)} you saved while reading. Only you see this.
                </span>
              </span>
            </Link>
          )}

          {rows.length === 0 ? (
            <div className="surface flex flex-col items-center gap-2 rounded-lg p-8 text-center sm:p-12">
              <h2 className="font-display text-xl text-foreground">Make your first collection</h2>
              <p className="max-w-md text-sm text-muted-foreground">
                Gather pieces, yours or anyone&apos;s, into a path a reader can follow from
                start to finish.
              </p>
              <Button className="mt-4 min-h-11" onClick={() => setEditing("new")}>
                <Plus className="size-4" aria-hidden /> New collection
              </Button>
            </div>
          ) : (
            <div className="grid items-start gap-4 md:grid-cols-2">
              {rows.map((c) => (
                <article key={c.id} className="surface flex min-w-0 flex-col gap-3 rounded-lg p-4 sm:p-6">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">{TYPES[c.collection_type]?.label ?? "Reading list"}</Badge>
                    {!c.is_public && <Badge variant="outline">Private</Badge>}
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-display text-xl text-foreground">{c.title}</h2>
                    {c.description && <p className="mt-1 text-sm text-muted-foreground">{c.description}</p>}
                    <p className="mt-1 text-sm text-muted-foreground">{plural(c.piece_count)}</p>
                  </div>
                  <div className="-ml-2 flex flex-wrap gap-1">
                    <Button
                      variant="ghost"
                      className="min-h-11"
                      aria-expanded={openId === c.id}
                      onClick={() => setOpenId(openId === c.id ? null : c.id)}
                    >
                      {openId === c.id ? "Done" : "Manage pieces"}
                    </Button>
                    <Button variant="ghost" className="min-h-11" onClick={() => setEditing(c)}>
                      <Pencil className="size-4" aria-hidden /> Edit
                    </Button>
                    <Button asChild variant="ghost" className="min-h-11">
                      <Link href={`/collections/${c.id}`}>
                        <ExternalLink className="size-4" aria-hidden /> View page
                      </Link>
                    </Button>
                    <ConfirmDialog
                      trigger={
                        <Button variant="ghost" className="min-h-11">
                          <Trash2 className="size-4" aria-hidden /> Delete
                        </Button>
                      }
                      title="Delete this collection?"
                      description="The pieces stay where they are; only the collection goes. This can't be undone."
                      destructive
                      confirmLabel="Delete collection"
                      onConfirm={() => remove(c.id)}
                    />
                  </div>
                  {openId === c.id && (
                    <CollectionPieces
                      collectionId={c.id}
                      savedId={saved?.id ?? null}
                      onChanged={() => q.refetch()}
                    />
                  )}
                </article>
              ))}
            </div>
          )}
        </>
      )}

      <CollectionDialog
        key={editing === null ? "closed" : editing === "new" ? "new" : editing.id}
        editing={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null)
          q.refetch()
        }}
      />
    </div>
  )
}

function CollectionPieces({
  collectionId,
  savedId,
  onChanged,
}: {
  collectionId: string
  savedId: string | null
  onChanged: () => void
}) {
  const iq = useQuery({
    queryKey: ["collection", collectionId],
    queryFn: () => getCollection({ data: { id: collectionId } }),
  })
  const mine = useQuery({ queryKey: ["my-pieces"], queryFn: () => listMyPieces() })
  const sq = useQuery({
    queryKey: ["collection", savedId],
    queryFn: () => getCollection({ data: { id: savedId } }),
    enabled: !!savedId,
  })
  const [open, setOpen] = useState(false)

  const items = (iq.data?.pieces ?? []) as Piece[]
  const inIds = new Set(items.map((p) => p.id))
  const myPieces = ((mine.data ?? []) as (Piece & { status?: string; visibility?: string })[]).filter(
    (p) => p.status === "published" && p.visibility === "public" && !inIds.has(p.id)
  )
  const savedPieces = ((sq.data?.pieces ?? []) as Piece[]).filter(
    (p) => !inIds.has(p.id) && !myPieces.some((m) => m.id === p.id)
  )

  // Shown at once; the saved order replaces it on refetch, or the old one if saving failed.
  const [moving, setMoving] = useState<Piece[] | null>(null)
  const [said, setSaid] = useState("")
  const shown = moving ?? items
  const move = async (from: number, to: number) => {
    const next = [...shown]
    next.splice(to, 0, ...next.splice(from, 1))
    setMoving(next)
    try {
      await reorderCollection(collectionId, next.map((p) => p.id))
      setSaid(`${next[to].title} is now number ${to + 1} of ${next.length}.`)
      await iq.refetch()
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setMoving(null)
    }
  }

  const change = async (work: Promise<unknown>, done: string) => {
    try {
      await work
      toast.success(done)
      iq.refetch()
      onChanged()
    } catch (e) {
      toast.error(errorText(e))
    }
  }

  if (iq.isPending) {
    return (
      <div className="space-y-2 border-t border-border pt-3">
        <Skeleton className="h-11" />
        <Skeleton className="h-11" />
      </div>
    )
  }
  if (iq.isError) {
    return (
      <div className="border-t border-border pt-3 text-sm">
        <p className="text-muted-foreground">Couldn&apos;t load the pieces.</p>
        <Button variant="outline" className="mt-2 min-h-11" onClick={() => iq.refetch()}>
          Try again
        </Button>
      </div>
    )
  }

  const nothingToAdd = myPieces.length === 0 && savedPieces.length === 0
  return (
    <div className="min-w-0 border-t border-border pt-3">
      <p className="sr-only" role="status">{said}</p>
      {items.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">No pieces yet.</p>
      ) : (
        <ol className="divide-y divide-border">
          {shown.map((p, i) => (
            <li key={p.id} className="flex min-w-0 items-center gap-2">
              <span className="w-6 shrink-0 text-right font-mono text-sm text-muted-foreground tabular-nums">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1 py-2 text-sm wrap-anywhere">{p.title}</span>
              {shown.length > 1 &&
                ([[ArrowUp, "up", i - 1], [ArrowDown, "down", i + 1]] as const).map(([Icon, way, to]) => (
                  <Button
                    key={way}
                    variant="ghost"
                    size="icon"
                    className="size-11 shrink-0 lg:size-11"
                    aria-label={`Move ${p.title} ${way}`}
                    // aria-disabled, not disabled: a disabled button drops keyboard focus mid-move.
                    aria-disabled={!!moving || to < 0 || to >= shown.length}
                    onClick={() => !moving && to >= 0 && to < shown.length && void move(i, to)}
                  >
                    <Icon className="size-4" aria-hidden />
                  </Button>
                ))}
              <Button
                variant="ghost"
                size="icon"
                className="size-11 shrink-0 lg:size-11"
                aria-label={`Remove ${p.title}`}
                onClick={() =>
                  change(
                    removeFromCollection({ data: { collectionId, contentObjectId: p.id } }),
                    "Piece removed."
                  )
                }
              >
                <X className="size-4" aria-hidden />
              </Button>
            </li>
          ))}
        </ol>
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" className="mt-3 min-h-11 w-full" disabled={nothingToAdd}>
            <Plus className="size-4" aria-hidden />
            {nothingToAdd ? "Publish or save a piece to add it" : "Add a piece"}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) min-w-64 p-0" align="start">
          <Command>
            <CommandInput placeholder="Search pieces" className="min-h-11" />
            <CommandList>
              <CommandEmpty>No pieces by that name.</CommandEmpty>
              {[
                ["Your pieces", myPieces],
                ["Saved", savedPieces],
              ].map(([heading, list]) =>
                (list as Piece[]).length ? (
                  <CommandGroup key={heading as string} heading={heading as string}>
                    {(list as Piece[]).map((p) => (
                      <CommandItem
                        key={p.id}
                        value={`${p.title} ${p.id}`}
                        className="min-h-11"
                        onSelect={() => {
                          setOpen(false)
                          change(addToCollection({ data: { collectionId, contentObjectId: p.id } }), "Piece added.")
                        }}
                      >
                        <span className="truncate">{p.title}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                ) : null
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  )
}

function CollectionDialog({
  editing,
  onClose,
  onSaved,
}: {
  editing: Editing
  onClose: () => void
  onSaved: () => void
}) {
  const existing = editing && editing !== "new" ? editing : null
  const [title, setTitle] = useState(existing?.title ?? "")
  const [desc, setDesc] = useState(existing?.description ?? "")
  const [type, setType] = useState(existing?.collection_type ?? "list")
  const [isPublic, setIsPublic] = useState(existing ? existing.is_public : true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const t = title.trim()
    if (t.length < 2) return setError("Give the collection a title of at least 2 characters.")
    setBusy(true)
    try {
      if (existing) {
        await updateCollection({
          data: { id: existing.id, title: t, description: desc.trim() || null, collection_type: type, is_public: isPublic },
        })
        toast.success("Collection saved.")
      } else {
        await createCollection({
          data: { title: t, description: desc.trim() || undefined, is_public: isPublic, price_paise: 0, collection_type: type },
        })
        toast.success("Collection created.")
      }
      onSaved()
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={editing !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-x-hidden overflow-y-auto sm:max-w-lg">
        <form onSubmit={submit} noValidate className="min-w-0">
          <DialogHeader>
            <DialogTitle>{existing ? "Edit collection" : "New collection"}</DialogTitle>
            <DialogDescription>A path through pieces, yours or anyone&apos;s.</DialogDescription>
          </DialogHeader>

          <div className="my-6 min-w-0 space-y-6">
            <div>
              <Label htmlFor="collection-title">Title</Label>
              <Input
                id="collection-title"
                className="mt-2 min-h-11"
                maxLength={120}
                value={title}
                aria-invalid={!!error}
                aria-describedby={error ? "collection-title-error" : undefined}
                onChange={(e) => {
                  setTitle(e.target.value)
                  setError(null)
                }}
              />
              {error && (
                <p id="collection-title-error" className="mt-1 text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
            <div>
              <Label htmlFor="collection-description">Description</Label>
              <Textarea
                id="collection-description"
                className="mt-2"
                rows={3}
                maxLength={2000}
                placeholder="Who it's for and what they'll get from it"
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
              />
            </div>
            <fieldset>
              <legend className="text-sm font-medium">Type</legend>
              <RadioGroup
                value={type}
                onValueChange={setType}
                className="mt-2 gap-0 divide-y divide-border rounded-md border border-border"
              >
                {Object.entries(TYPES).map(([k, t]) => (
                  <label key={k} className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2">
                    <RadioGroupItem value={k} />
                    <span className="text-sm">
                      {t.label}
                      <span className="block text-muted-foreground">{t.hint}</span>
                    </span>
                  </label>
                ))}
              </RadioGroup>
            </fieldset>
            <div className="flex min-h-11 items-center justify-between gap-4">
              <Label htmlFor="collection-public" className="flex-1">
                Public
                <span className="block text-sm font-normal text-muted-foreground">
                  Listed on Collections and your profile
                </span>
              </Label>
              <Switch id="collection-public" checked={isPublic} onCheckedChange={setIsPublic} />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" className="min-h-11" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="min-h-11" disabled={busy}>
              {busy ? "Saving…" : existing ? "Save collection" : "Create collection"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
