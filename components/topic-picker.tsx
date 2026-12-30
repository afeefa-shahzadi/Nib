"use client"
import { Check } from "lucide-react"
import { MAX_TOPICS } from "@/lib/topics"
import { cn } from "@/lib/utils"

/** Topic chips to switch on and off. Picked topics that aren't popular any more stay listed. */
export function TopicPicker({ options, value, onChange }: { options: string[]; value: string[]; onChange: (topics: string[]) => void }) {
  const all = [...new Set([...options, ...value])]
  const full = value.length >= MAX_TOPICS
  return (
    <>
      <ul className="flex flex-wrap gap-2">
        {all.map((t) => {
          const on = value.includes(t)
          return (
            <li key={t}>
              <button
                type="button"
                aria-pressed={on}
                disabled={!on && full}
                onClick={() => onChange(on ? value.filter((x) => x !== t) : [...value, t])}
                className={cn(
                  "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm transition-colors disabled:opacity-50",
                  on ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-accent"
                )}
              >
                {on && <Check className="size-3.5" aria-hidden />}
                {t}
              </button>
            </li>
          )
        })}
      </ul>
      {full && <p className="mt-2 text-sm text-muted-foreground">That&apos;s the most you can pick. Turn one off to choose another.</p>}
    </>
  )
}
