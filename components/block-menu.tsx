"use client"
import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Ban, Flag, MoreHorizontal, VolumeX } from "lucide-react"
import { toast } from "sonner"
import { getMyBlock, setBlock } from "@/actions/blocks"
import type { BlockKind } from "@/lib/blocks.server"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { ReportButton } from "@/components/report-button"
import { askToSignIn } from "@/components/sign-in-prompt"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { errorText } from "@/lib/user-error"

/** Mute, block and report, on someone's profile. */
export function BlockMenu({ personId, handle, authed }: { personId: string; handle: string; authed: boolean }) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ["my-block", personId], queryFn: () => getMyBlock(personId), enabled: authed })
  const kind = q.data ?? null
  const [confirmBlock, setConfirmBlock] = useState(false)
  const [reporting, setReporting] = useState(false)

  const save = async (next: BlockKind | null) => {
    try {
      await setBlock(personId, next)
      qc.setQueryData(["my-block", personId], next)
      qc.invalidateQueries({ queryKey: ["my-blocks"] })
      toast.success(next === "mute" ? `@${handle} is muted` : next === "block" ? `@${handle} is blocked` : kind === "block" ? `@${handle} is unblocked` : `@${handle} is no longer muted`)
      // Blocking removes the follow; let any Follow button on the page know.
      if (next === "block") window.location.reload()
    } catch (e) {
      toast.error(errorText(e))
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" aria-label={`More about @${handle}`}>
            <MoreHorizontal className="size-4" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="[&_[role=menuitem]]:min-h-11">
          {kind !== "block" && (
            <DropdownMenuItem onSelect={() => (authed ? save(kind === "mute" ? null : "mute") : askToSignIn(`mute @${handle}`))}>
              <VolumeX className="size-4" aria-hidden /> {kind === "mute" ? "Unmute" : "Mute"}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => (!authed ? askToSignIn(`block @${handle}`) : kind === "block" ? save(null) : setConfirmBlock(true))}>
            <Ban className="size-4" aria-hidden /> {kind === "block" ? "Unblock" : "Block"}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => (authed ? setReporting(true) : askToSignIn("report this profile"))}>
            <Flag className="size-4" aria-hidden /> Report
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={confirmBlock}
        onOpenChange={setConfirmBlock}
        title={`Block @${handle}?`}
        description="You won't see their pieces, responses or debate replies. They can't follow you, mention you, or reply to you and your pieces. If either of you follows the other, that ends. They aren't told, and they can still read what you publish."
        confirmLabel="Block"
        destructive
        onConfirm={() => save("block")}
      />
      <ReportButton authed={authed} targetType="profile" targetId={personId} open={reporting} onOpenChange={setReporting} />
    </>
  )
}
