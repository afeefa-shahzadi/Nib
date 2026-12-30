"use client"
import { useState } from "react"
import { toast } from "sonner"
import { setReaderPreferences } from "@/actions/preferences"
import { TopicPicker } from "@/components/topic-picker"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { errorText } from "@/lib/user-error"

export function TopicsDialog({
  open,
  onOpenChange,
  current,
  options,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  current: string[]
  options: string[]
}) {
  const [topics, setTopics] = useState(current)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try {
      await setReaderPreferences({ topics })
      // A fresh load: the feed's first page is chosen on the server from these.
      window.location.assign("/feed")
    } catch (e) {
      toast.error(errorText(e))
      setBusy(false)
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setTopics(current)
        onOpenChange(o)
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Topics for your feed</DialogTitle>
          <DialogDescription>Your feed starts with pieces on these. You can always switch to everything.</DialogDescription>
        </DialogHeader>
        {options.length + current.length ? (
          <TopicPicker options={options} value={topics} onChange={setTopics} />
        ) : (
          <p className="text-sm text-muted-foreground">No topics to choose from yet.</p>
        )}
        <DialogFooter>
          <Button className="min-h-11" onClick={save} disabled={busy}>
            {busy ? "Saving…" : "Save topics"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
