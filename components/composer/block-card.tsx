"use client"
import {
  GripVertical,
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  Quote as QuoteIcon,
  Wand2,
} from "lucide-react"
import { useState } from "react"
import { RichBlockEditor } from "./rich-block-editor"
import { ImageBlockEditor } from "./image-block-editor"
import { CodeBlockEditor } from "./code-block-editor"
import { ChartBlockEditor } from "./chart-block-editor"
import { MermaidBlockEditor } from "./mermaid-block-editor"
import { EmbedBlockEditor } from "./embed-block-editor"
import { ExerciseBlockEditor } from "./exercise-block-editor"
import { AudioBlockEditor } from "./audio-block-editor"
import dynamic from "next/dynamic"

const FlowchartBlockEditor = dynamic(
  () =>
    import("./flowchart-block-editor").then((mod) => mod.FlowchartBlockEditor),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-64 animate-pulse items-center justify-center rounded-md border border-border bg-muted/20 text-xs text-muted-foreground">
        Loading interactive flowchart...
      </div>
    ),
  }
)

import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { CitationPicker } from "./citation-picker"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  KIND_META,
  MODES,
  htmlToText,
  encodeBlock,
  type BlockDraft,
  type ReadingMode,
  type BlockKind,
} from "./types"
import { BlockView } from "@/components/block-renderer"

interface Props {
  block: BlockDraft
  index: number
  isActive: boolean
  /** Mode currently being previewed in the canvas; dims block if not visible. */
  previewMode: ReadingMode | null
  heatmapEnabled?: boolean
  diffMode?: ReadingMode | null
  onGenerateVariant?: (mode: ReadingMode) => void
  onAcceptDiff?: () => void
  onDiscardDiff?: () => void
  onFocus: () => void
  onUpdate: (patch: Partial<BlockDraft>) => void
  onUpdateContent: (patch: Partial<BlockDraft["content"]>) => void
  onAddBelow: () => void
  onMove: (dir: -1 | 1) => void
  onRemove: () => void
  onDragStart: () => void
  onDragOver: (e: React.DragEvent) => void
  onDrop: () => void
  onSlashTrigger?: (rect: DOMRect, query: string) => void
}

const RICH_KINDS = new Set([
  "paragraph",
  "quote",
  "callout",
  "question",
  "thesis",
  "evidence",
  "counter",
  "footnote",
  "gated",
])

export function BlockCard({
  block,
  index,
  isActive,
  previewMode,
  heatmapEnabled,
  diffMode,
  onGenerateVariant,
  onAcceptDiff,
  onDiscardDiff,
  onFocus,
  onUpdate,
  onUpdateContent,
  onAddBelow,
  onMove,
  onRemove,
  onDragStart,
  onDragOver,
  onDrop,
  onSlashTrigger,
}: Props) {
  const meta = KIND_META[block.kind]
  const dimmed = previewMode && !block.modeVisibility[previewMode]
  const [citationPicker, setCitationPicker] = useState(false)
  const [isLocalPreview, setIsLocalPreview] = useState(false)

  return (
    <div
      data-block-uid={block.uid}
      onClick={onFocus}
      onDragOver={onDragOver}
      onDrop={onDrop}
      className={`group relative rounded-md transition-all ${
        isActive ? "bg-card ring-1 ring-primary/40" : "hover:bg-accent/20"
      } ${dimmed ? "opacity-30" : ""} ${
        heatmapEnabled
          ? block.modeVisibility.skim
            ? "bg-emerald-500/10"
            : block.modeVisibility.expert
              ? "bg-amber-500/10"
              : "bg-blue-500/10"
          : ""
      }`}
    >
      {/* Left rail: handle + plus */}
      <div className="absolute top-1 -left-10 hidden flex-col gap-0.5 opacity-70 group-hover:flex">
        <button
          draggable
          onDragStart={onDragStart}
          title="Drag to reorder"
          className="inline-flex size-6 cursor-grab items-center justify-center rounded hover:bg-accent active:cursor-grabbing"
        >
          <GripVertical className="size-3.5" />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation()
            onAddBelow()
          }}
          title="Add block below"
          className="inline-flex size-6 items-center justify-center rounded hover:bg-accent"
        >
          <Plus className="size-3.5" />
        </button>
      </div>

      {/* Header chip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-2 text-[11px] text-muted-foreground">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="-m-1 flex items-center gap-1.5 rounded p-1 transition-colors hover:bg-accent/50"
                title="Change block type"
              >
                <span className="inline-flex size-4 items-center justify-center rounded bg-muted text-[10px]">
                  {meta.icon}
                </span>
                {meta.label}
                <ChevronDown className="size-3" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="max-h-64 w-48 overflow-y-auto"
            >
              {Object.entries(KIND_META).map(([k, m]) => (
                <DropdownMenuItem
                  key={k}
                  onClick={(e) => {
                    e.stopPropagation()
                    onUpdate({ kind: k as BlockKind })
                  }}
                  className="flex items-center gap-2 text-xs"
                >
                  <span className="inline-flex size-4 items-center justify-center rounded bg-muted text-[10px]">
                    {m.icon}
                  </span>
                  {m.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {block.semanticRole && block.semanticRole !== block.kind && (
            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px]">
              {block.semanticRole}
            </span>
          )}
          {block.monetizationEligible && (
            <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] text-primary">
              gated
            </span>
          )}

          <button
            onClick={(e) => {
              e.stopPropagation()
              setIsLocalPreview(!isLocalPreview)
            }}
            className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${isLocalPreview ? "bg-primary/20 text-primary hover:bg-primary/30" : "bg-transparent text-muted-foreground hover:bg-accent/50"}`}
          >
            {isLocalPreview ? "Edit" : "Preview"}
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation()
              onUpdate({ isNsfw: !block.isNsfw })
            }}
            className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${block.isNsfw ? "bg-red-500/20 text-red-500 hover:bg-red-500/30" : "bg-transparent text-muted-foreground hover:bg-accent/50"}`}
            title="Mark as explicit (18+ only)"
          >
            {block.isNsfw ? "18+" : "NSFW"}
          </button>
        </div>
        <div className="flex shrink-0 items-center gap-1 ml-auto">
          {/* mode dots */}
          <span
            className="mr-1 flex items-center gap-0.5"
            title="Mode visibility"
          >
            {MODES.map((m) => (
              <span
                key={m}
                title={m}
                className={`size-1.5 rounded-full ${
                  block.modeVisibility[m] ? "bg-primary" : "bg-border"
                }`}
              />
            ))}
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="inline-flex size-5 items-center justify-center rounded text-primary hover:bg-primary/10"
                title="Generate AI Variant"
                onClick={(e) => e.stopPropagation()}
              >
                <Wand2 className="size-3" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-32">
              {MODES.map((m) => (
                <DropdownMenuItem
                  key={m}
                  onClick={(e) => {
                    e.stopPropagation()
                    onGenerateVariant?.(m)
                  }}
                  className="text-xs"
                >
                  {m.charAt(0).toUpperCase() + m.slice(1)} Mode
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <button
            onClick={(e) => {
              e.stopPropagation()
              onMove(-1)
            }}
            className="inline-flex size-5 items-center justify-center rounded hover:bg-accent"
            title="Move up"
          >
            <ChevronUp className="size-3" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation()
              onMove(1)
            }}
            className="inline-flex size-5 items-center justify-center rounded hover:bg-accent"
            title="Move down"
          >
            <ChevronDown className="size-3" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation()
              onRemove()
            }}
            className="inline-flex size-5 items-center justify-center rounded hover:bg-destructive/10 hover:text-destructive"
            title="Delete"
          >
            <Trash2 className="size-3" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="px-3 pt-1 pb-3">
        {isLocalPreview ? (
          <div className="pointer-events-none rounded border border-border p-3 opacity-90">
            <BlockView block={encodeBlock(block) as Parameters<typeof BlockView>[0]["block"]} />
          </div>
        ) : diffMode ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-4">
              <div className="rounded border border-border bg-muted/20 p-3 opacity-60">
                <p className="mb-2 text-[10px] tracking-widest text-muted-foreground uppercase">
                  Original
                </p>
                <div
                  dangerouslySetInnerHTML={{
                    __html: block.content.html || block.content.text || "",
                  }}
                  className="prose prose-sm dark:prose-invert"
                />
              </div>
              <div className="rounded border border-primary/30 bg-primary/5 p-3">
                <p className="mb-2 text-[10px] tracking-widest text-primary uppercase">
                  AI Variant ({diffMode})
                </p>
                <div
                  dangerouslySetInnerHTML={{
                    __html:
                      block.content.aiVariants?.[diffMode]?.html ||
                      block.content.aiVariants?.[diffMode]?.text ||
                      "",
                  }}
                  className="prose prose-sm dark:prose-invert"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={onDiscardDiff}>
                Discard
              </Button>
              <Button size="sm" onClick={onAcceptDiff}>
                Accept Variant
              </Button>
            </div>
          </div>
        ) : block.kind === "heading" ? (
          <Input
            value={block.content.text}
            onChange={(e) =>
              onUpdateContent({ text: e.target.value, html: "" })
            }
            placeholder="Heading…"
            className="h-auto border-0 px-0 py-1 font-display text-xl shadow-none focus-visible:ring-0"
          />
        ) : block.kind === "code" ? (
          <CodeBlockEditor
            lang={block.content.lang as string}
            text={block.content.text as string}
            files={block.content.files as import("./code-block-editor").CodeFile[]}
            onChange={(patch) => onUpdateContent({ ...patch, html: "" })}
          />
        ) : block.kind === "image" ? (
          <ImageBlockEditor
            imageUrl={block.content.imageUrl}
            alt={block.content.alt}
            caption={block.content.caption}
            onChange={(patch) => onUpdateContent(patch)}
          />
        ) : block.kind === "citation" ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                <QuoteIcon className="size-3" /> Citation
              </span>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-[11px]"
                onClick={(e) => {
                  e.stopPropagation()
                  setCitationPicker(true)
                }}
              >
                {block.content.source || block.content.url
                  ? "Edit details"
                  : "Add details"}
              </Button>
            </div>
            {block.content.quote || block.content.source ? (
              <blockquote className="border-l-2 border-border pl-3 text-sm italic">
                {block.content.quote && <p>“{block.content.quote}”</p>}
                {(block.content.source || block.content.url) && (
                  <footer className="mt-1 text-[11px] text-muted-foreground not-italic">
                    —{" "}
                    {block.content.source ??
                      new URL(block.content.url!).hostname}
                    {block.content.page && `, p. ${block.content.page}`}
                  </footer>
                )}
              </blockquote>
            ) : (
              <p className="text-xs text-muted-foreground">
                No citation yet. Click &ldquo;Add details&rdquo; to insert a
                quote, source, URL, and page.
              </p>
            )}
            {citationPicker && (
              <CitationPicker
                initial={{
                  source: block.content.source ?? "",
                  url: block.content.url ?? "",
                  page: block.content.page ?? "",
                  quote: block.content.quote ?? "",
                }}
                onClose={() => setCitationPicker(false)}
                onConfirm={(p) => {
                  onUpdateContent({
                    source: p.source || "",
                    url: p.url || "",
                    page: p.page || "",
                    quote: p.quote || "",
                    text: p.quote || p.source || "",
                  })
                  setCitationPicker(false)
                }}
              />
            )}
          </div>
        ) : block.kind === "chart" ? (
          <ChartBlockEditor
            chartType={block.content.chartType ?? "bar"}
            labels={block.content.labels ?? []}
            series={block.content.series ?? []}
            caption={block.content.caption}
            onChange={(patch) => onUpdateContent(patch)}
          />
        ) : block.kind === "mermaid" ? (
          <MermaidBlockEditor
            mermaidCode={block.content.mermaidCode ?? ""}
            caption={block.content.caption}
            onChange={(patch) => onUpdateContent(patch)}
          />
        ) : block.kind === "flowchart" ? (
          <FlowchartBlockEditor
            nodes={(block.content.nodes as React.ComponentProps<typeof FlowchartBlockEditor>["nodes"]) ?? []}
            edges={(block.content.edges as React.ComponentProps<typeof FlowchartBlockEditor>["edges"]) ?? []}
            caption={block.content.caption}
            onChange={(patch) => onUpdateContent(patch)}
          />
        ) : block.kind === "exercise" ? (
          <ExerciseBlockEditor
            block={block}
            onUpdateContent={onUpdateContent}
          />
        ) : block.kind === "audio_note" ? (
          <AudioBlockEditor
            audioUrl={block.content.audioUrl}
            transcript={block.content.transcript}
            caption={block.content.caption}
            onChange={(patch) => onUpdateContent(patch)}
          />
        ) : block.kind === "embed" ? (
          <EmbedBlockEditor
            embedUrl={block.content.embedUrl}
            embedTitle={block.content.embedTitle}
            onChange={(patch) => onUpdateContent(patch)}
          />
        ) : RICH_KINDS.has(block.kind) ? (
          <div
            className={
              block.kind === "callout"
                ? "border-l-2 border-primary pl-3"
                : block.kind === "quote"
                  ? "border-l-2 border-border pl-3 italic"
                  : block.kind === "thesis"
                    ? "border-l-2 border-amber-500 pl-3"
                    : block.kind === "counter"
                      ? "border-l-2 border-destructive pl-3"
                      : block.kind === "evidence"
                        ? "border-l-2 border-emerald-500 pl-3"
                        : block.kind === "footnote"
                          ? "border-l-2 border-border pl-3 text-sm text-muted-foreground"
                          : block.kind === "gated"
                            ? "rounded-r border-l-2 border-primary bg-primary/5 pl-3"
                            : block.kind === "question"
                              ? "border-l-2 border-blue-500 pl-3"
                              : ""
            }
          >
            <RichBlockEditor
              value={
                block.content.html ||
                (block.content.text ? `<p>${block.content.text}</p>` : "")
              }
              onChange={(html) =>
                onUpdateContent({ html, text: htmlToText(html) })
              }
              placeholder={meta.label + "…"}
              onFocus={onFocus}
              onSlashTrigger={onSlashTrigger}
            />
          </div>
        ) : null}
      </div>

      {/* Number ribbon */}
      <span className="absolute top-3 -left-6 text-[10px] text-muted-foreground/50 tabular-nums select-none">
        {String(index + 1).padStart(2, "0")}
      </span>
    </div>
  )
}
