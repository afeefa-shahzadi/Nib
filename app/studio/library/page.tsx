import Link from "next/link"
import { redirect } from "next/navigation"
import { createAdminClient, createClient } from "@/lib/supabase/server"
import { LIBRARY_TABS, libraryPage, type LibraryTab } from "@/lib/library.server"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { ClearHistory, RemoveRow } from "./library-actions"

export const metadata = { title: "Library — Studio · Nib" }
export const dynamic = "force-dynamic"

const LABEL: Record<LibraryTab, string> = { saved: "Saved", history: "History", highlights: "Highlights", notes: "Notes" }
const EMPTY: Record<LibraryTab, string> = {
  saved: "Nothing saved yet. Use the bookmark on any piece to keep it here.",
  history: "Pieces you open while signed in show up here. Only you can see this list.",
  highlights: "Select a passage while reading and choose Highlight to keep it here.",
  notes: "Select a passage while reading and add a note. Your notes are private.",
}
const date = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string }> }) {
  const params = await searchParams
  const tab = LIBRARY_TABS.find((t) => t === params.tab) ?? "saved"
  const page = Math.min(500, Math.max(0, Math.floor(Number(params.page) || 0)))
  const { data } = await (await createClient()).auth.getUser()
  if (!data.user) redirect(`/login?redirect=${encodeURIComponent("/studio/library")}`)
  const { rows, hasMore } = await libraryPage(await createAdminClient(), data.user.id, tab, page)
  const href = (n: number) => `/studio/library?tab=${tab}${n ? `&page=${n}` : ""}`

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 md:px-8 md:py-8">
      <h1 className="font-display text-3xl text-foreground">Library</h1>
      <p className="mt-1 text-sm text-muted-foreground">What you saved, read, highlighted and noted. Only you can see it.</p>

      <nav aria-label="Library" className="no-scrollbar mt-6 flex gap-1 overflow-x-auto border-b border-border">
        {LIBRARY_TABS.map((t) => (
          <Link
            key={t}
            href={`/studio/library?tab=${t}`}
            aria-current={t === tab ? "page" : undefined}
            className={cn(
              "-mb-px inline-flex min-h-11 shrink-0 items-center border-b-2 px-3 text-sm transition-colors",
              t === tab ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {LABEL[t]}
          </Link>
        ))}
      </nav>

      {tab === "history" && rows.length > 0 && (
        <div className="mt-2 flex justify-end">
          <ClearHistory />
        </div>
      )}

      {rows.length === 0 ? (
        <div className="py-12 text-center">
          <p className="mx-auto max-w-md text-muted-foreground">{page ? "Nothing more here." : EMPTY[tab]}</p>
          <Button asChild variant="outline" className="mt-6 min-h-11">
            <Link href={page ? href(0) : "/feed"}>{page ? "Back to the start" : "Find something to read"}</Link>
          </Button>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {rows.map((r) => (
            <li key={r.id} className="flex items-start gap-3 py-4">
              <div className="min-w-0 flex-1">
                {r.text && <blockquote className="mb-2 border-l-2 border-primary/30 pl-3 text-foreground">{r.text}</blockquote>}
                {r.notes?.map((n, i) => (
                  <p key={i} className="mb-2 text-sm break-words whitespace-pre-wrap text-foreground">
                    <span className="text-muted-foreground">Your note: </span>
                    {n}
                  </p>
                ))}
                {r.piece ? (
                  <Link href={r.piece.href} className={cn("inline-flex min-h-11 items-center break-words hover:underline", r.text ? "text-sm text-muted-foreground" : "font-medium text-foreground")}>
                    {r.piece.title}
                  </Link>
                ) : (
                  <p className="flex min-h-11 items-center text-sm text-muted-foreground">This piece is no longer available</p>
                )}
                <p className="text-sm text-muted-foreground">
                  {r.piece && `${r.piece.by} · `}
                  {date(r.at)}
                </p>
              </div>
              {tab !== "notes" && <RemoveRow tab={tab} id={tab === "highlights" ? r.id : r.pieceId} hasNote={!!r.notes?.length} />}
            </li>
          ))}
        </ul>
      )}

      {(page > 0 || hasMore) && rows.length > 0 && (
        <nav aria-label="Pages" className="mt-6 flex justify-between gap-4">
          {page > 0 ? <Button asChild variant="outline" className="min-h-11"><Link href={href(page - 1)}>Newer</Link></Button> : <span />}
          {hasMore && <Button asChild variant="outline" className="min-h-11"><Link href={href(page + 1)}>Older</Link></Button>}
        </nav>
      )}
    </div>
  )
}
