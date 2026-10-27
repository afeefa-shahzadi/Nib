import { Accessibility } from "lucide-react"

// Document-upload verification is parked (park/paid-features); during the
// free launch every accessibility feature is already unlocked for everyone.
export function AccessibilitySettings() {
  return (
    <div className="surface-elevated space-y-2 rounded-md p-6">
      <p className="font-medium text-foreground flex items-center gap-2">
        <Accessibility className="size-4" /> Accessibility features
      </p>
      <p className="text-sm text-muted-foreground">
        Free launch — all features unlocked, including AI voice listening,
        ELI5 summaries, transcripts and voice dictation. No verification needed.
      </p>
    </div>
  )
}
