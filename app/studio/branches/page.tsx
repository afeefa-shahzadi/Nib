"use client"

import { useQuery } from "@tanstack/react-query"
import {
  listMyBranches,
  createBranch,
  deleteBranch,
  updateBranch,
} from "@/actions/content"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Skeleton } from "@/components/ui/skeleton"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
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
import { useState } from "react"
import { toast } from "sonner"
import Link from "next/link"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Archive, ArchiveRestore, ChevronsUpDown, Pencil, Plus, Trash2 } from "lucide-react"
import { BranchItem } from "@/lib/types/content"
import { BRANCH_TYPES } from "@/lib/content/studio/data"
import type { BranchType } from "@/lib/content/studio/data"
import { errorText } from "@/lib/user-error"

type Piece = { id: string; title: string; slug: string | null }
type Branch = BranchItem & {
  visibility: string
  state: string
  purpose: string | null
  summary: string | null
}
type Filter = "all" | "published" | "archived"
// null = closed; "new" = new branch; a Branch = editing that branch
type Editing = Branch | "new" | null

const TYPE_INFO: Record<BranchType, { label: string; hint: string }> = {
  audio: { label: "Audio", hint: "A version to listen to" },
  teaching: { label: "Teaching", hint: "The same idea for beginners" },
  premium: { label: "Premium", hint: "An extended take for supporters" },
  debate: { label: "Debate", hint: "A room to argue it out" },
  localized: { label: "Localized", hint: "Another language or region" },
}
// Values are the branches.visibility enum.
type VisibilityLevel = "public" | "members_only" | "private"
const VISIBILITY_LABEL: Record<VisibilityLevel, string> = {
  public: "Public",
  members_only: "Members",
  private: "Private",
}
const typeLabel = (t: string) => TYPE_INFO[t as BranchType]?.label ?? t
const plural = (n: number) => `${n} branch${n === 1 ? "" : "es"}`

export default function BranchesPage() {
  const q = useQuery({ queryKey: ["my-branches"], queryFn: () => listMyBranches() })
  const [editing, setEditing] = useState<Editing>(null)
  const [filter, setFilter] = useState<Filter>("all")
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const pieces = (q.data?.pieces ?? []) as Piece[]
  const all = (q.data?.branches ?? []) as Branch[]
  const handle = (q.data as { handle?: string | null } | undefined)?.handle ?? null
  const branches = all.filter((b) => filter === "all" || b.state === filter)

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const run = async (work: Promise<unknown>, done: string) => {
    try {
      await work
      toast.success(done)
      setSelected(new Set())
      q.refetch()
    } catch (e) {
      toast.error(errorText(e))
    }
  }
  const setState = (ids: string[], state: "archived" | "published") =>
    run(
      Promise.all(ids.map((id) => updateBranch({ data: { id, state } }))),
      state === "archived"
        ? ids.length > 1 ? `${plural(ids.length)} archived.` : "Branch archived."
        : "Branch restored."
    )
  const remove = (ids: string[]) =>
    run(
      Promise.all(ids.map((id) => deleteBranch({ data: { id } }))),
      ids.length > 1 ? `${plural(ids.length)} deleted.` : "Branch deleted."
    )

  // Group the visible branches under their piece, in piece order.
  const groups = pieces
    .map((p) => ({ piece: p, items: branches.filter((b) => b.parent_object_id === p.id) }))
    .filter((g) => g.items.length > 0)

  if (q.isPending) {
    return (
      <div className="mx-auto w-full max-w-350 px-4 py-6 sm:px-6 md:px-8 md:py-8">
        <Skeleton className="mb-6 h-16 w-64" />
        <Skeleton className="mb-4 h-11 w-72" />
        <div className="space-y-4">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-40 rounded-lg" />
          ))}
        </div>
      </div>
    )
  }

  const visibleIds = branches.map((b) => b.id)
  const allChecked = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id))

  return (
    <div className="mx-auto w-full max-w-350 px-4 py-6 sm:px-6 md:px-8 md:py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-foreground">Branches</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Other takes on a piece: audio, teaching, a debate, a translation.
          </p>
        </div>
        {all.length > 0 && (
          <Button className="min-h-11" onClick={() => setEditing("new")}>
            <Plus className="size-4" aria-hidden /> New branch
          </Button>
        )}
      </div>

      {q.isError ? (
        <div className="surface rounded-lg p-6 text-center">
          <p className="font-medium text-foreground">Couldn&apos;t load your branches</p>
          <Button variant="outline" className="mt-4 min-h-11" onClick={() => q.refetch()}>
            Try again
          </Button>
        </div>
      ) : all.length === 0 ? (
        <div className="surface flex flex-col items-center gap-2 rounded-lg p-8 text-center sm:p-12">
          <h2 className="font-display text-xl text-foreground">
            {pieces.length === 0 ? "Write a piece first" : "Create your first branch"}
          </h2>
          <p className="max-w-md text-sm text-muted-foreground">
            A branch is another take on one of your pieces, listed beside it for
            readers who want it a different way.
          </p>
          {pieces.length === 0 ? (
            <Button asChild className="mt-4 min-h-11">
              <Link href="/studio/drafts">Write a piece</Link>
            </Button>
          ) : (
            <Button className="mt-4 min-h-11" onClick={() => setEditing("new")}>
              <Plus className="size-4" aria-hidden /> New branch
            </Button>
          )}
        </div>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <ToggleGroup
              type="single"
              variant="outline"
              value={filter}
              onValueChange={(v) => {
                if (!v) return
                setFilter(v as Filter)
                setSelected(new Set())
              }}
              aria-label="Show branches"
            >
              {(["all", "published", "archived"] as const).map((f) => (
                <ToggleGroupItem key={f} value={f} className="min-h-11 px-4">
                  {f[0].toUpperCase() + f.slice(1)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            {visibleIds.length > 0 && (
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-muted-foreground">
                <Checkbox
                  checked={allChecked}
                  onCheckedChange={() =>
                    setSelected(allChecked ? new Set() : new Set(visibleIds))
                  }
                />
                Select all
              </label>
            )}
          </div>

          {selected.size > 0 && (
            <div className="surface-elevated sticky top-2 z-10 mb-4 flex flex-wrap items-center gap-2 rounded-lg p-2 pl-4">
              <span className="mr-auto text-sm text-muted-foreground">{selected.size} selected</span>
              <Button
                variant="outline"
                className="min-h-11"
                onClick={() => setState([...selected], "archived")}
              >
                <Archive className="size-4" aria-hidden /> Archive
              </Button>
              <ConfirmDialog
                trigger={
                  <Button variant="outline" className="min-h-11">
                    <Trash2 className="size-4" aria-hidden /> Delete
                  </Button>
                }
                title={`Delete ${plural(selected.size)}?`}
                description={`Any debate rooms attached to ${selected.size === 1 ? "it" : "them"} go too. This can't be undone.`}
                destructive
                confirmLabel="Delete"
                onConfirm={() => remove([...selected])}
              />
              <Button variant="ghost" className="min-h-11" onClick={() => setSelected(new Set())}>
                Clear
              </Button>
            </div>
          )}

          {groups.length === 0 ? (
            <p className="surface rounded-lg p-8 text-center text-sm text-muted-foreground">
              No {filter} branches.
            </p>
          ) : (
            <div className="space-y-4">
              {groups.map(({ piece, items }) => (
                <section key={piece.id} className="surface min-w-0 rounded-lg">
                  <header className="flex min-h-11 items-center justify-between gap-3 border-b border-border px-4 py-2">
                    {handle && piece.slug ? (
                      <Link
                        href={`/u/${handle}/${piece.slug}`}
                        className="flex min-h-11 min-w-0 items-center font-medium text-foreground hover:underline"
                      >
                        <span className="truncate">{piece.title}</span>
                      </Link>
                    ) : (
                      <span className="min-w-0 truncate font-medium text-foreground">{piece.title}</span>
                    )}
                    <span className="shrink-0 text-sm text-muted-foreground">{plural(items.length)}</span>
                  </header>
                  <ul className="divide-y divide-border">
                    {items.map((b) => (
                      <BranchRow
                        key={b.id}
                        branch={b}
                        checked={selected.has(b.id)}
                        onCheck={() => toggle(b.id)}
                        onEdit={() => setEditing(b)}
                        onArchive={() =>
                          setState([b.id], b.state === "archived" ? "published" : "archived")
                        }
                        onDelete={() => remove([b.id])}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </>
      )}

      <BranchDialog
        key={editing === null ? "closed" : editing === "new" ? "new" : editing.id}
        editing={editing}
        pieces={pieces}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null)
          q.refetch()
        }}
      />
    </div>
  )
}

function BranchRow({
  branch: b,
  checked,
  onCheck,
  onEdit,
  onArchive,
  onDelete,
}: {
  branch: Branch
  checked: boolean
  onCheck: () => void
  onEdit: () => void
  onArchive: () => void
  onDelete: () => void
}) {
  const archived = b.state === "archived"
  return (
    <li className="flex flex-wrap items-start gap-x-2 gap-y-1 py-2 pr-2 pl-1 sm:flex-nowrap">
      <label className="flex size-11 shrink-0 cursor-pointer items-center justify-center">
        <Checkbox checked={checked} onCheckedChange={onCheck} aria-label={`Select ${typeLabel(b.branch_type)} branch`} />
      </label>
      <div className="min-w-0 flex-1 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{typeLabel(b.branch_type)}</Badge>
          {b.visibility !== "public" && (
            <Badge variant="outline">{VISIBILITY_LABEL[b.visibility as VisibilityLevel] ?? b.visibility}</Badge>
          )}
          {archived && <Badge variant="outline">Archived</Badge>}
        </div>
        <p className={`mt-2 text-sm ${b.purpose ? "text-foreground" : "text-muted-foreground"}`}>
          {b.purpose || "No purpose yet"}
        </p>
        {b.summary && <p className="mt-1 text-sm text-muted-foreground">{b.summary}</p>}
      </div>
      <div className="ml-12 flex shrink-0 gap-1 sm:ml-0">
        <Button variant="ghost" className="min-h-11" onClick={onEdit}>
          <Pencil className="size-4" aria-hidden /> Edit
        </Button>
        <Button variant="ghost" className="min-h-11" onClick={onArchive}>
          {archived ? (
            <>
              <ArchiveRestore className="size-4" aria-hidden /> Restore
            </>
          ) : (
            <>
              <Archive className="size-4" aria-hidden /> Archive
            </>
          )}
        </Button>
        <ConfirmDialog
          trigger={
            <Button variant="ghost" size="icon" className="size-11 lg:size-11" aria-label="Delete branch">
              <Trash2 className="size-4" aria-hidden />
            </Button>
          }
          title="Delete this branch?"
          description="Any debate rooms attached to it go too. This can't be undone."
          destructive
          confirmLabel="Delete branch"
          onConfirm={onDelete}
        />
      </div>
    </li>
  )
}

function BranchDialog({
  editing,
  pieces,
  onClose,
  onSaved,
}: {
  editing: Editing
  pieces: Piece[]
  onClose: () => void
  onSaved: () => void
}) {
  const existing = editing && editing !== "new" ? editing : null
  const [parent, setParent] = useState(existing?.parent_object_id ?? "")
  const [type, setType] = useState<BranchType>((existing?.branch_type as BranchType) ?? "teaching")
  const [purpose, setPurpose] = useState(existing?.purpose ?? "")
  const [summary, setSummary] = useState(existing?.summary ?? "")
  const [visibility, setVisibility] = useState<VisibilityLevel>(
    (existing?.visibility as VisibilityLevel) ?? "public"
  )
  const [pickerOpen, setPickerOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const parentTitle = pieces.find((p) => p.id === parent)?.title

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!existing && !parent) return setError("Pick a piece.")
    setBusy(true)
    try {
      if (existing) {
        await updateBranch({
          data: { id: existing.id, purpose: purpose.trim() || null, summary: summary.trim() || null, visibility },
        })
        toast.success("Branch saved.")
      } else {
        await createBranch({
          data: {
            parent_object_id: parent,
            branch_type: type,
            purpose: purpose.trim() || undefined,
            summary: summary.trim() || undefined,
            visibility,
          },
        })
        toast.success("Branch created.")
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
            <DialogTitle>{existing ? "Edit branch" : "New branch"}</DialogTitle>
            <DialogDescription>
              {existing
                ? `${typeLabel(existing.branch_type)} branch of ${parentTitle ?? "your piece"}.`
                : "Another take on one of your pieces, listed beside it."}
            </DialogDescription>
          </DialogHeader>

          <div className="my-6 space-y-6">
            {!existing && (
              <>
                <div>
                  <Label id="branch-piece-label">Piece</Label>
                  <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        role="combobox"
                        aria-labelledby="branch-piece-label"
                        aria-expanded={pickerOpen}
                        aria-invalid={!!error}
                        aria-describedby={error ? "branch-piece-error" : undefined}
                        className="mt-2 min-h-11 w-full justify-between font-normal"
                      >
                        <span className={`min-w-0 truncate ${parentTitle ? "" : "text-muted-foreground"}`}>
                          {parentTitle ?? "Choose a piece"}
                        </span>
                        <ChevronsUpDown className="size-4 shrink-0 opacity-50" aria-hidden />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
                      <Command>
                        <CommandInput placeholder="Search your pieces" className="min-h-11" />
                        <CommandList>
                          <CommandEmpty>No pieces by that name.</CommandEmpty>
                          {pieces.map((p) => (
                            <CommandItem
                              key={p.id}
                              value={`${p.title} ${p.id}`}
                              className="min-h-11"
                              onSelect={() => {
                                setParent(p.id)
                                setError(null)
                                setPickerOpen(false)
                              }}
                            >
                              <span className="truncate">{p.title}</span>
                            </CommandItem>
                          ))}
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  {error && (
                    <p id="branch-piece-error" className="mt-1 text-sm text-destructive">
                      {error}
                    </p>
                  )}
                </div>

                <fieldset>
                  <legend className="text-sm font-medium">Type</legend>
                  <RadioGroup
                    value={type}
                    onValueChange={(v) => setType(v as BranchType)}
                    className="mt-2 gap-0 divide-y divide-border rounded-md border border-border"
                  >
                    {BRANCH_TYPES.map((t) => (
                      <label
                        key={t}
                        className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2"
                      >
                        <RadioGroupItem value={t} />
                        <span className="text-sm">
                          {TYPE_INFO[t].label}
                          <span className="block text-muted-foreground">{TYPE_INFO[t].hint}</span>
                        </span>
                      </label>
                    ))}
                  </RadioGroup>
                </fieldset>
              </>
            )}

            <div>
              <Label htmlFor="branch-purpose">Purpose</Label>
              <Input
                id="branch-purpose"
                className="mt-2 min-h-11"
                placeholder="For example, for beginners"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="branch-summary">Summary</Label>
              <Textarea
                id="branch-summary"
                className="mt-2"
                rows={3}
                placeholder="What a reader gets from this take"
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
              />
            </div>
            <div>
              <p id="branch-visibility-label" className="text-sm font-medium">
                Who can see it
              </p>
              <ToggleGroup
                type="single"
                variant="outline"
                value={visibility}
                onValueChange={(v) => v && setVisibility(v as VisibilityLevel)}
                aria-labelledby="branch-visibility-label"
                className="mt-2 w-full"
              >
                {(Object.keys(VISIBILITY_LABEL) as VisibilityLevel[]).map((v) => (
                  <ToggleGroupItem key={v} value={v} className="min-h-11 flex-1">
                    {VISIBILITY_LABEL[v]}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <p className="mt-1 text-sm text-muted-foreground">
                {visibility === "public"
                  ? "Everyone reading the piece sees it."
                  : visibility === "members_only"
                    ? "Listed for everyone; only your members see what it says."
                    : "Only you see it."}
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" className="min-h-11" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="min-h-11" disabled={busy}>
              {busy ? "Saving…" : existing ? "Save branch" : "Create branch"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
