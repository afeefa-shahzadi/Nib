"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { dismissReport, takedownContent, restoreContent, removeReportedComment } from "@/actions/moderation"
import { formatRelativeTime } from "@/lib/utils"
import { errorText } from "@/lib/user-error"

export type ModerationReport = {
  id: string
  content_object_id: string | null
  user_id: string | null
  reason: string
  status: string
  created_at: string
  target_type: string | null
  target_id: string | null
  comment: string | null
  person: { handle: string | null; name: string } | null
  piece: {
    title: string
    slug: string | null
    status: string
    author_handle: string | null
  } | null
}

export function ModerationQueue({ reports }: { reports: ModerationReport[] }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [busyId, setBusyId] = useState<string | null>(null)

  const run = (
    reportId: string,
    fn: () => Promise<{ success: boolean; error?: string }>,
    ok: string
  ) => {
    setBusyId(reportId)
    startTransition(async () => {
      try {
        const res = await fn()
        if (res.success) toast.success(ok)
        else toast.error(res.error || "Action failed")
      } catch (e) {
        toast.error(errorText(e))
      } finally {
        setBusyId(null)
        router.refresh()
      }
    })
  }

  if (reports.length === 0) {
    return (
      <div className="hairline rounded-lg px-4 py-16 text-center">
        <p className="text-sm text-muted-foreground">No pending reports. All clear.</p>
      </div>
    )
  }

  return (
    <div className="hairline divide-y divide-border overflow-hidden rounded-lg">
      {reports.map((r) => {
        const busy = pending && busyId === r.id
        const removable = r.target_type === "comment" || r.target_type === "debate_message"
        const noun = r.target_type === "debate_message" ? "message" : "response"
        return (
          <div key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 basis-full wrap-anywhere sm:flex-1 sm:basis-0">
              <p className="text-sm">
                {r.piece ? (
                  <Link
                    href={`/u/${r.piece.author_handle ?? "_"}/${r.piece.slug ?? ""}`}
                    className="font-medium hover:underline"
                  >
                    {r.piece.title}
                  </Link>
                ) : r.person ? (
                  <Link href={`/u/${r.person.handle ?? "_"}`} className="font-medium hover:underline">
                    {r.person.name} (@{r.person.handle})
                  </Link>
                ) : (
                  <span className="font-medium">
                    {r.target_type === "debate_message" ? "Debate without a piece" : "Unknown content"}
                  </span>
                )}
                {r.piece?.author_handle && (
                  <span className="text-muted-foreground"> by @{r.piece.author_handle}</span>
                )}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {r.reason} · {formatRelativeTime(r.created_at)}
              </p>
              {removable && (
                <p className="mt-2 border-l-2 border-border pl-3 text-sm break-words">
                  {r.comment ?? `This ${noun} was already deleted.`}
                </p>
              )}
            </div>
            <Badge variant="outline">{(r.target_type ?? "piece").replace("_", " ")}</Badge>
            {r.piece && r.piece.status !== "published" && (
              <Badge variant="secondary">{r.piece.status}</Badge>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                className="min-h-11"
                variant="ghost"
                disabled={busy}
                onClick={() => run(r.id, () => dismissReport({ reportId: r.id }), "Report dismissed")}
              >
                Dismiss
              </Button>
              {r.target_type === "profile" ? (
                r.person?.handle && (
                  <Button asChild className="min-h-11" variant="outline">
                    <Link href={`/admin/users?q=${encodeURIComponent(r.person.handle)}`}>Manage account</Link>
                  </Button>
                )
              ) : removable ? (
                <ConfirmDialog
                  destructive
                  title={`Remove this ${noun}?`}
                  description={`The ${noun} is deleted and its writer gets a strike. ${r.piece ? "The piece stays up. " : ""}This can't be undone.`}
                  confirmLabel={`Remove ${noun}`}
                  onConfirm={() =>
                    run(r.id, () => removeReportedComment({ reportId: r.id }), noun === "message" ? "Message removed" : "Response removed")
                  }
                  trigger={
                    <Button className="min-h-11" variant="destructive" disabled={busy}>
                      Remove {noun}
                    </Button>
                  }
                />
              ) : (
                r.content_object_id &&
                (r.piece?.status === "published" ? (
                  <>
                    <ConfirmDialog
                      destructive
                      title="Archive this piece?"
                      description="Readers can no longer open it, its author can't republish it, and the author gets a strike. You can restore it later."
                      confirmLabel="Archive piece"
                      onConfirm={() =>
                        run(
                          r.id,
                          () =>
                            takedownContent({
                              reportId: r.id,
                              contentObjectId: r.content_object_id!,
                              action: "archived",
                            }),
                          "Content archived"
                        )
                      }
                      trigger={
                        <Button className="min-h-11" variant="outline" disabled={busy}>
                          Archive
                        </Button>
                      }
                    />
                    <ConfirmDialog
                      destructive
                      title="Delete this piece?"
                      description="It is removed from Nib, its author can't republish it, and the author gets a strike."
                      confirmLabel="Delete piece"
                      onConfirm={() =>
                        run(
                          r.id,
                          () =>
                            takedownContent({
                              reportId: r.id,
                              contentObjectId: r.content_object_id!,
                              action: "deleted",
                            }),
                          "Content deleted"
                        )
                      }
                      trigger={
                        <Button className="min-h-11" variant="destructive" disabled={busy}>
                          Delete
                        </Button>
                      }
                    />
                  </>
                ) : (
                  <Button
                    className="min-h-11"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      run(
                        r.id,
                        () => restoreContent({ contentObjectId: r.content_object_id! }),
                        "Content restored"
                      )
                    }
                  >
                    Restore
                  </Button>
                ))
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
