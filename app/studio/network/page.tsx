"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { toast } from "sonner"
import { Check, ExternalLink, Pencil, Search, Trash2 } from "lucide-react"
import { searchProfiles } from "@/actions/search"
import {
  addRecommendation,
  getMyRecommendations,
  removeRecommendation,
  updateRecommendationNote,
} from "@/actions/network"
import { getMyProfile } from "@/actions/content"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { errorText } from "@/lib/user-error"

type Person = { id: string; handle: string; display_name: string; avatar_url: string | null; bio?: string | null }
type Rec = { id: string; blurb: string | null; created_at: string; profiles: Person }
// Who the note dialog is for, and whether it edits an existing endorsement.
type NoteFor = { person: Person; blurb: string; editing: boolean } | null
const NOTE_MAX = 280

function Face({ p }: { p: Person }) {
  return (
    <Avatar className="size-10 shrink-0">
      {p.avatar_url && <AvatarImage src={p.avatar_url} alt="" />}
      <AvatarFallback>{p.display_name.charAt(0).toUpperCase()}</AvatarFallback>
    </Avatar>
  )
}

export default function NetworkPage() {
  const q = useQuery({ queryKey: ["my-recommendations"], queryFn: () => getMyRecommendations() })
  const me = useQuery({ queryKey: ["my-profile"], queryFn: () => getMyProfile() })
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<Person[] | null>(null)
  const [noteFor, setNoteFor] = useState<NoteFor>(null)

  const recs = (q.data ?? []) as unknown as Rec[]
  const endorsed = new Set(recs.map((r) => r.profiles.id))
  const myId = (me.data as { id?: string } | undefined)?.id
  const myHandle = (me.data as { handle?: string } | undefined)?.handle

  // Search as you type, 300ms after the last key.
  useEffect(() => {
    const term = query.trim()
    if (!term) return
    let live = true
    const t = setTimeout(() => {
      searchProfiles({ data: { q: term } })
        .then((r) => live && setResults((r ?? []) as Person[]))
        .catch(() => live && setResults([]))
    }, 300)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [query])

  const remove = async (p: Person) => {
    try {
      await removeRecommendation({ data: { recommendedId: p.id } })
      toast.success(`Removed ${p.display_name}.`)
      q.refetch()
    } catch (e) {
      toast.error(errorText(e))
    }
  }

  const shown = query.trim() ? (results ?? []).filter((p) => p.id !== myId) : []

  return (
    <div className="mx-auto w-full max-w-350 px-4 py-6 sm:px-6 md:px-8 md:py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-foreground">Network</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Writers you recommend. They show on your profile under Recommends.
          </p>
        </div>
        {myHandle && (
          <Button asChild variant="outline" className="min-h-11">
            <Link href={`/u/${myHandle}`}>
              <ExternalLink className="size-4" aria-hidden /> View on your profile
            </Link>
          </Button>
        )}
      </div>

      <div className="grid items-start gap-8 lg:grid-cols-2">
        <section aria-labelledby="find-title" className="surface min-w-0 rounded-lg p-4 sm:p-6">
          <h2 id="find-title" className="font-display text-xl text-foreground">
            Recommend a writer
          </h2>
          <div className="relative mt-4">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              type="search"
              aria-label="Search writers by name or handle"
              placeholder="Search by name or handle"
              className="min-h-11 pl-9"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                if (!e.target.value.trim()) setResults(null)
              }}
            />
          </div>
          {query.trim() && results !== null && (
            <ul className="mt-3 divide-y divide-border">
              {shown.length === 0 ? (
                <li className="py-4 text-sm text-muted-foreground">Nobody found by that name.</li>
              ) : (
                shown.map((p) => (
                  <li key={p.id} className="flex min-h-11 items-center gap-3 py-2">
                    <Face p={p} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-foreground">{p.display_name}</span>
                      <span className="block truncate text-sm text-muted-foreground">@{p.handle}</span>
                    </span>
                    {endorsed.has(p.id) ? (
                      <span className="inline-flex min-h-11 items-center gap-1 px-2 text-sm text-muted-foreground">
                        <Check className="size-4" aria-hidden /> Recommended
                      </span>
                    ) : (
                      <Button variant="outline" className="min-h-11" onClick={() => setNoteFor({ person: p, blurb: "", editing: false })}>
                        Recommend
                      </Button>
                    )}
                  </li>
                ))
              )}
            </ul>
          )}
        </section>

        <section aria-labelledby="recs-title" className="min-w-0">
          <h2 id="recs-title" className="mb-4 font-display text-xl text-foreground">
            Your recommendations{recs.length > 0 && <span className="text-muted-foreground"> · {recs.length}</span>}
          </h2>
          {q.isPending ? (
            <div className="space-y-3">
              {[0, 1].map((i) => (
                <Skeleton key={i} className="h-24 rounded-lg" />
              ))}
            </div>
          ) : q.isError ? (
            <div className="surface rounded-lg p-6 text-center">
              <p className="font-medium text-foreground">Couldn&apos;t load your recommendations</p>
              <Button variant="outline" className="mt-4 min-h-11" onClick={() => q.refetch()}>
                Try again
              </Button>
            </div>
          ) : recs.length === 0 ? (
            <div className="surface rounded-lg p-6 text-center sm:p-8">
              <p className="font-medium text-foreground">No recommendations yet</p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
                Search for writers you admire. Readers who visit your profile can find them under Recommends.
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {recs.map((r) => (
                <li key={r.id} className="surface min-w-0 rounded-lg p-4">
                  <Link href={`/u/${r.profiles.handle}`} className="flex min-h-11 items-center gap-3 hover:text-primary">
                    <Face p={r.profiles} />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{r.profiles.display_name}</span>
                      <span className="block truncate text-sm text-muted-foreground">@{r.profiles.handle}</span>
                    </span>
                  </Link>
                  {r.blurb && <p className="mt-2 text-sm break-words text-muted-foreground">“{r.blurb}”</p>}
                  <div className="mt-2 -ml-2 flex flex-wrap gap-1">
                    <Button
                      variant="ghost"
                      className="min-h-11"
                      onClick={() => setNoteFor({ person: r.profiles, blurb: r.blurb ?? "", editing: true })}
                    >
                      <Pencil className="size-4" aria-hidden /> {r.blurb ? "Edit note" : "Add a note"}
                    </Button>
                    <ConfirmDialog
                      trigger={
                        <Button variant="ghost" className="min-h-11">
                          <Trash2 className="size-4" aria-hidden /> Remove
                        </Button>
                      }
                      title={`Stop recommending ${r.profiles.display_name}?`}
                      description="They'll no longer show on your profile. You can recommend them again later."
                      destructive
                      confirmLabel="Remove"
                      onConfirm={() => remove(r.profiles)}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <NoteDialog
        key={noteFor ? `${noteFor.person.id}-${noteFor.editing}` : "closed"}
        noteFor={noteFor}
        onClose={() => setNoteFor(null)}
        onSaved={() => {
          setNoteFor(null)
          q.refetch()
        }}
      />
    </div>
  )
}

function NoteDialog({ noteFor, onClose, onSaved }: { noteFor: NoteFor; onClose: () => void; onSaved: () => void }) {
  const [blurb, setBlurb] = useState(noteFor?.blurb ?? "")
  const [busy, setBusy] = useState(false)

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!noteFor) return
    setBusy(true)
    try {
      const data = { recommendedId: noteFor.person.id, blurb }
      if (noteFor.editing) await updateRecommendationNote({ data })
      else await addRecommendation({ data })
      toast.success(noteFor.editing ? "Note saved." : `You now recommend ${noteFor.person.display_name}.`)
      onSaved()
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={noteFor !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="overflow-x-hidden sm:max-w-md">
        <form onSubmit={save} className="min-w-0">
          <DialogHeader>
            <DialogTitle className="break-words">
              {noteFor?.editing ? "Edit note" : `Recommend ${noteFor?.person.display_name ?? ""}`}
            </DialogTitle>
            <DialogDescription>Readers see this note beside them on your profile.</DialogDescription>
          </DialogHeader>
          <div className="my-6">
            <Label htmlFor="rec-note">
              Why you recommend them <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Textarea
              id="rec-note"
              className="mt-2"
              rows={3}
              maxLength={NOTE_MAX}
              value={blurb}
              onChange={(e) => setBlurb(e.target.value)}
              aria-describedby="rec-note-count"
            />
            <p id="rec-note-count" className="mt-1 text-sm text-muted-foreground tabular-nums">
              {blurb.length} / {NOTE_MAX}
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" className="min-h-11" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="min-h-11" disabled={busy}>
              {busy ? "Saving…" : noteFor?.editing ? "Save note" : "Recommend"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
