import Link from "next/link"
import { redirect } from "next/navigation"
import { getMyRole } from "@/actions/content/profile"
import { listAudit } from "@/actions/admin/users"
import { Button } from "@/components/ui/button"

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ user?: string; page?: string }> }) {
  const { primary } = await getMyRole()
  if (primary !== "admin") redirect("/")

  const { user, page: rawPage } = await searchParams
  const page = Math.max(0, Math.floor(Number(rawPage) || 0))
  const log = await listAudit({ userId: user, page }).catch(() => null)
  const to = (p: number) => `/admin/audit?${new URLSearchParams({ ...(user && { user }), page: String(p) })}`

  return (
    <main className="mx-auto w-full max-w-350 p-6 md:p-8">
      <h1 className="font-display text-3xl tracking-tight">Audit log</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
        Every moderation decision and who made it, newest first. Times are in India time.
      </p>
      {user && (
        <Button asChild variant="link" className="mt-2 min-h-11 px-0">
          <Link href="/admin/audit">Showing one person. See everything</Link>
        </Button>
      )}

      {log === null ? (
        <p role="alert" className="mt-6 text-sm text-destructive">Couldn&apos;t load the audit log. Refresh to try again.</p>
      ) : log.entries.length === 0 ? (
        <p className="hairline mt-6 rounded-lg px-4 py-16 text-center text-sm text-muted-foreground">
          {user ? "Nothing recorded for this person." : "Nothing recorded yet."}
        </p>
      ) : (
        <ul className="hairline mt-6 divide-y divide-border rounded-lg">
          {log.entries.map((e) => {
            const about = e.target ?? e.piece?.author
            return (
              <li key={e.id} className="p-4 text-sm">
                <p className="font-medium wrap-anywhere">
                  {e.label}
                  {about?.handle && <> · @{about.handle}</>}
                </p>
                {e.piece && <p className="mt-1 wrap-anywhere">Piece: {e.piece.title || "Untitled"}</p>}
                {e.reason && <p className="mt-1 whitespace-pre-wrap wrap-anywhere">{e.reason}</p>}
                <p className="mt-1 text-muted-foreground wrap-anywhere">
                  {e.created_at && when(e.created_at)} · by {e.admin?.handle ? `@${e.admin.handle}` : "an admin"}
                </p>
              </li>
            )
          })}
        </ul>
      )}
      {log && (page > 0 || log.hasMore) && (
        <div className="mt-6 flex gap-2">
          {page > 0 && <Button asChild variant="outline" className="min-h-11"><Link href={to(page - 1)}>Newer</Link></Button>}
          {log.hasMore && <Button asChild variant="outline" className="min-h-11"><Link href={to(page + 1)}>Older</Link></Button>}
        </div>
      )}
    </main>
  )
}
