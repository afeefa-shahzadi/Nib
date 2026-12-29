"use client"
import { useEffect, useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"

export type Shortcut = { keys: string[]; label: string }

export const READER_SHORTCUTS: Shortcut[] = [
  { keys: ["1", "2", "…"], label: "Switch reading mode (when the piece offers more than one)" },
  { keys: ["Select text"], label: "Highlight, annotate, comment or share a quote" },
  { keys: ["Esc"], label: "Close a popover or image" },
  { keys: ["?"], label: "Show this list" },
]

export const COMPOSER_SHORTCUTS: Shortcut[] = [
  { keys: ["Ctrl/⌘", "S"], label: "Save now" },
  { keys: ["Ctrl/⌘", "Enter"], label: "Publish or unpublish" },
  { keys: ["/"], label: "Insert a block (at the start of an empty line)" },
  { keys: ["@"], label: "Mention a writer" },
  { keys: ["Ctrl/⌘", "B"], label: "Bold" },
  { keys: ["Ctrl/⌘", "I"], label: "Italic" },
  { keys: ["Ctrl/⌘", "Z"], label: "Undo" },
  { keys: ["Ctrl/⌘", "Shift", "Z"], label: "Redo" },
  { keys: ["Ctrl/⌘", "/"], label: "Show this list (works while typing)" },
]

function inField(t: EventTarget | null) {
  const el = t as HTMLElement | null
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)
}

/** "?" (outside text fields) or Ctrl/⌘+/ opens a list of keyboard shortcuts. */
export function ShortcutHelp({ shortcuts }: { shortcuts: Shortcut[] }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      if ((e.key === "?" && !mod && !e.altKey && !inField(e.target)) || (mod && e.key === "/")) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Press ? any time to see this list.</DialogDescription>
        </DialogHeader>
        <dl className="divide-y divide-border">
          {shortcuts.map((s) => (
            <div key={s.label} className="flex items-center justify-between gap-4 py-2 text-sm">
              <dt className="text-muted-foreground">{s.label}</dt>
              <dd className="flex shrink-0 gap-1">
                {s.keys.map((k) => (
                  <kbd key={k} className="rounded border bg-muted px-1.5 py-0.5 font-mono text-xs">
                    {k}
                  </kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  )
}
