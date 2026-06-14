"use client"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"

interface ScheduleDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  status: string
  scheduledFor: string | null | undefined
  onSchedule: (when: Date) => Promise<void>
  onClear: () => Promise<void>
}

export function ScheduleDialog({
  open,
  onOpenChange,
  status,
  scheduledFor,
  onSchedule,
  onClear,
}: ScheduleDialogProps) {
  const [scheduleLocal, setScheduleLocal] = useState<string>("")

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => {
        if (scheduledFor) {
          const d = new Date(scheduledFor)
          const pad = (n: number) => String(n).padStart(2, "0")
          setScheduleLocal(
            `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
          )
        } else {
          setScheduleLocal("")
        }
      })
    }
  }, [open, scheduledFor])

  const handleClear = async () => {
    try {
      await onClear()
      toast.success("Schedule cleared")
      onOpenChange(false)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  const handleSchedule = async () => {
    if (!scheduleLocal) {
      toast.error("Pick a date")
      return
    }
    const when = new Date(scheduleLocal)
    if (when.getTime() <= Date.now()) {
      toast.error("Pick a future date")
      return
    }
    try {
      await onSchedule(when)
      toast.success(`Scheduled for ${when.toLocaleString()}`)
      onOpenChange(false)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Schedule publication</DialogTitle>
          <DialogDescription>
            Pick a future date — the piece moves to &quot;scheduled&quot; and
            publishes automatically.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <input
            aria-label="Schedule Date"
            type="datetime-local"
            value={scheduleLocal}
            onChange={(e) => setScheduleLocal(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          />
          <p className="text-[11px] text-muted-foreground">
            Current status: <span className="font-mono">{status}</span>
          </p>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={handleClear}>
            Clear
          </Button>
          <Button onClick={handleSchedule}>Schedule</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
