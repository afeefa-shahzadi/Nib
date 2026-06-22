import type { ReactNode } from "react"
import { Lock } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import DOMPurify from "isomorphic-dompurify"
import {
  HeadingBlock,
  ParagraphBlock,
  QuoteBlock,
  CitationBlock,
  CodeBlock,
  CalloutBlock,
  QuestionBlock,
  ImageBlock,
  ChartBlock,
  ExerciseBlock,
  AudioNoteBlock,
  EmbedBlock,
  MermaidBlock,
  FlowchartBlock,
} from "./reader/block-views"

export type Block = {
  id?: string
  type:
    | "paragraph"
    | "heading"
    | "citation"
    | "code"
    | "callout"
    | "question"
    | "quote"
    | "image"
    | "chart"
    | "mermaid"
    | "flowchart"
    | "exercise"
    | "audio_note"
    | "embed"
  content: Record<string, unknown>
  mode_visibility?: Record<string, boolean>
  monetization_eligible?: boolean
  semantic_role?: string | null
  position?: number
  is_nsfw?: boolean | null
  sources?: { title: string; url: string }[] | null
}

export type ReadingMode = "skim" | "standard" | "expert" | "teach" | "debate"

// ---------- helpers ----------
export function getText(c: Record<string, unknown>): string {
  return typeof c.text === "string" ? c.text : ""
}
export function getHtml(c: Record<string, unknown>): string | null {
  const h = c.html
  return typeof h === "string" && h.trim() ? h : null
}
export function getStr(c: Record<string, unknown>, k: string): string | null {
  const v = c[k]
  return typeof v === "string" && v.trim() ? v : null
}

// Robust HTML sanitizer using DOMPurify (battle-tested against XSS bypasses).
export function sanitize(html: string): string {
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ["style", "iframe", "form", "object", "embed", "link", "meta"],
    FORBID_ATTR: ["style", "srcdoc", "formaction"],
  })
}

/** Slugify a string for stable in-page anchors. */
export function slugifyId(s: string): string {
  return (
    s
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, "")
      .replace(/\s+/g, "-")
      .slice(0, 80) || "section"
  )
}

export function RichOrText({
  content,
  className,
  as: As = "p",
}: {
  content: Record<string, unknown>
  className?: string
  as?: "p" | "div" | "span"
}) {
  const html = getHtml(content)
  if (html)
    return (
      <As
        className={className}
        dangerouslySetInnerHTML={{ __html: sanitize(html) }}
      />
    )
  return <As className={className}>{getText(content)}</As>
}

// ---------- block view ----------
export function BlockView({ block, isPreview }: { block: Block; isPreview?: boolean }): ReactNode {
  switch (block.type) {
    case "heading":
      return <HeadingBlock block={block} />
    case "paragraph":
      return <ParagraphBlock block={block} />
    case "quote":
      return <QuoteBlock block={block} />
    case "citation":
      return <CitationBlock block={block} />
    case "code":
      return <CodeBlock block={block} isPreview={isPreview} />
    case "callout":
      return <CalloutBlock block={block} />
    case "question":
      return <QuestionBlock block={block} />
    case "image":
      return <ImageBlock block={block} />
    case "chart":
      return <ChartBlock block={block} />
    case "mermaid":
      return <MermaidBlock block={block} />
    case "flowchart":
      return <FlowchartBlock block={block} />
    case "exercise":
      return <ExerciseBlock block={block} />
    case "audio_note":
      return <AudioNoteBlock block={block} />
    case "embed":
      return <EmbedBlock block={block} />
    default:
      return null
  }
}

// ---------- body ----------
export function ReaderBody({
  blocks,
  mode,
  hasAccess = true,
  is_adult = false,
  has_dob = false,
  onUnlock,
}: {
  blocks: Block[]
  mode: ReadingMode
  hasAccess?: boolean
  is_adult?: boolean
  has_dob?: boolean
  onUnlock?: () => void
}) {
  const visible = blocks.filter((b) => {
    if (!b.mode_visibility) return true
    if (Array.isArray(b.mode_visibility)) {
      return (b.mode_visibility as string[]).includes(mode)
    }
    if (typeof b.mode_visibility === "object") {
      return (b.mode_visibility as Record<string, boolean>)[mode] !== false
    }
    return true
  })
  return (
    <div>
      {visible.map((b, i) => {
        if (b.monetization_eligible && !hasAccess) {
          return (
            <aside
              key={b.id ?? i}
              className="surface-elevated my-6 rounded-md border border-primary/40 p-6 text-center"
            >
              <Lock className="mx-auto mb-2 size-5 text-primary" aria-hidden />
              <p className="mb-1 text-xs tracking-[0.18em] text-primary uppercase">
                Members only
              </p>
              <p className="mb-3 text-foreground/90">
                Tip the author or subscribe to unlock this block.
              </p>
              {onUnlock && (
                <button
                  onClick={onUnlock}
                  className="rounded text-sm text-primary hover:underline focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
                >
                  Unlock →
                </button>
              )}
            </aside>
          )
        }

        const isNsfwBlocked = b.is_nsfw && !is_adult

        return (
          <div key={b.id ?? i} id={b.id ? `block-${b.id}` : undefined} className="relative">
            {isNsfwBlocked && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center rounded-md bg-background/80 backdrop-blur-xl">
                <span className="text-4xl">🔞</span>
                <p className="mt-2 text-sm font-medium text-foreground">
                  Content hidden. Adult users only.
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {has_dob
                    ? "This content is not for you."
                    : "Please update your Date of Birth in Settings."}
                </p>
                <div className="mt-4">
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/settings">
                      Contact Support / Update DoB
                    </Link>
                  </Button>
                </div>
              </div>
            )}
            <div className={isNsfwBlocked ? "pointer-events-none opacity-10" : ""}>
              <BlockView block={b} />
              {b.sources && b.sources.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5 text-xs text-muted-foreground/60 select-none">
                  {b.sources.map((s, idx) => (
                    <a
                      key={idx}
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={s.title}
                      className="hover:text-foreground hover:underline transition-colors"
                    >
                      [{idx + 1}]
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        )
      })}
      {visible.length === 0 && (
        <p className="text-muted-foreground italic">
          No blocks visible in {mode} mode.
        </p>
      )}
    </div>
  )
}

// ---------- utilities for outline / reading time ----------

export function extractHeadings(
  blocks: Block[],
  mode: ReadingMode
): { id: string; text: string }[] {
  return blocks
    .filter((b) => {
      if (b.type !== "heading") return false
      if (!b.mode_visibility) return true
      if (Array.isArray(b.mode_visibility)) {
        return (b.mode_visibility as string[]).includes(mode)
      }
      if (typeof b.mode_visibility === "object") {
        return (b.mode_visibility as Record<string, boolean>)[mode] !== false
      }
      return true
    })
    .map((b) => {
      const t = getText(b.content) || "Section"
      return { id: slugifyId(t), text: t }
    })
}

export function estimateReadingMinutes(
  blocks: Block[],
  mode: ReadingMode
): number {
  const visible = blocks.filter((b) => {
    if (!b.mode_visibility) return true
    if (Array.isArray(b.mode_visibility)) {
      return (b.mode_visibility as string[]).includes(mode)
    }
    if (typeof b.mode_visibility === "object") {
      return (b.mode_visibility as Record<string, boolean>)[mode] !== false
    }
    return true
  })
  const words = visible.reduce((acc, b) => {
    const t = (getText(b.content) || getHtml(b.content) || "").replace(
      /<[^>]+>/g,
      " "
    )
    return acc + t.trim().split(/\s+/).filter(Boolean).length
  }, 0)
  return Math.max(1, Math.round(words / 225))
}
