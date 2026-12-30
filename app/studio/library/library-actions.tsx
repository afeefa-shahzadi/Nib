"use client"
import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { X } from "lucide-react"
import { toast } from "sonner"
import { unsavePiece } from "@/actions/content"
import { deleteHighlight } from "@/actions/highlights"
import { clearHistory, removeFromHistory } from "@/actions/library"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { errorText } from "@/lib/user-error"

export function RemoveRow({ tab, id, hasNote }: { tab: "saved" | "history" | "highlights"; id: string; hasNote: boolean }) {
  const router = useRouter()
  const [busy, start] = useTransition()
  const remove = async () => {
    try {
      if (tab === "saved") await unsavePiece({ data: { content_object_id: id } })
      else if (tab === "history") await removeFromHistory(id)
      else {
        const r = await deleteHighlight(id)
        if (!r.success) return void toast.error(r.error)
      }
      start(() => router.refresh())
    } catch (e) {
      toast.error(errorText(e))
    }
  }
  const button = (onClick?: () => void) => (
    <Button
      variant="ghost"
      size="icon"
      className="size-11 shrink-0 text-muted-foreground"
      disabled={busy}
      aria-label={tab === "saved" ? "Remove from saved" : tab === "history" ? "Remove from history" : "Delete highlight"}
      onClick={onClick}
    >
      <X className="size-4" aria-hidden />
    </Button>
  )
  if (tab !== "highlights") return button(remove)
  return (
    <ConfirmDialog
      trigger={button()}
      title="Delete this highlight?"
      description={hasNote ? "Your note on it is deleted too. This can't be undone." : "This can't be undone."}
      confirmLabel="Delete"
      destructive
      onConfirm={remove}
    />
  )
}

export function ClearHistory() {
  const router = useRouter()
  return (
    <ConfirmDialog
      trigger={<Button variant="ghost" className="min-h-11 text-muted-foreground">Clear history</Button>}
      title="Clear your reading history?"
      description="Every piece in the list is removed, and Continue reading starts fresh. This can't be undone."
      confirmLabel="Clear history"
      destructive
      onConfirm={async () => {
        try {
          await clearHistory()
          toast.success("History cleared")
          router.refresh()
        } catch (e) {
          toast.error(errorText(e))
        }
      }}
    />
  )
}
