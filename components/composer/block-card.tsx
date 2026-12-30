/* eslint-disable @typescript-eslint/no-explicit-any */
"use client"
import {
  GripVertical,
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Quote as QuoteIcon,
  Wand2,
  EyeOff,
  MoreHorizontal,
} from "lucide-react"
import { useState, memo, useEffect, useMemo, useRef } from "react"
import { RichBlockEditor, type FocusPoint } from "./rich-block-editor"
import { ImageBlockEditor } from "./image-block-editor"
import { CodeBlockEditor } from "./code-block-editor"
import { sanitize } from "@/components/block-renderer"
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
  DropdownMenuCheckboxItem,
  DropdownMenuSeparator,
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
import { DiffViewer } from "./diff-viewer"

interface Props {
  block: BlockDraft
  index: number
  isActive: boolean
  /** Mode currently being previewed in the canvas; dims block if not visible. */
  previewMode: ReadingMode | null
  heatmapEnabled?: boolean
  diffMode?: ReadingMode | null
  focusMode?: { mode: ReadingMode; ts: number }
  onGenerateVariant?: (mode: ReadingMode) => void
  onAcceptDiff?: () => void
  onDiscardDiff?: () => void
  onFocus: () => void
  /** Where the cursor should go when the block opens; null = leave focus alone. */
  focusPoint?: FocusPoint | null
  /** Open the text for editing with the cursor there. */
  onEdit: (at: FocusPoint) => void
  onUpdate: (patch: Partial<BlockDraft>) => void
  onUpdateContent: (patch: Partial<BlockDraft["content"]>) => void
  onAddBelow: () => void
  onMove: (dir: -1 | 1) => void
  onRemove: () => void
  onDragStart: (e: React.DragEvent) => void
  onDragOver: (e: React.DragEvent) => void
  onDrop: () => void
  onDragEnd: () => void
  onSlashTrigger?: (rect: DOMRect, query: string) => void
  onSlashClose?: () => void
  // Fix #5: citation picker state lifted to CanvasArea
  citationPickerOpen?: boolean
  onCitationPickerOpen?: () => void
  onCitationPickerClose?: () => void
  ydoc?: any
  provider?: any
  currentUser?: any
}

// Fix #18: lookup map replaces 9-level nested ternary
const RICH_KIND_CLASS: Partial<Record<BlockKind, string>> = {
  callout: "border-l-2 border-primary pl-3",
  quote: "border-l-2 border-border pl-3 italic",
  thesis: "border-l-2 border-note pl-3",
  counter: "border-l-2 border-destructive pl-3",
  evidence: "border-l-2 border-success pl-3",
  footnote: "border-l-2 border-border pl-3 text-sm text-muted-foreground",
  gated: "rounded-r border-l-2 border-primary bg-primary/5 pl-3",
  question: "border-l-2 border-info pl-3",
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

const getHeatmapStyle = (modeVisibility: Record<ReadingMode, boolean>) => {
  const activeModes = Object.entries(modeVisibility)
    .filter(([, v]) => v)
    .map(([k]) => k as ReadingMode)
  
  if (activeModes.length === 0) {
    return { backgroundColor: "color-mix(in oklab, var(--muted-foreground) 10%, transparent)" }
  }
  
  const modeColors: Record<ReadingMode, string> = {
    skim: "color-mix(in oklab, var(--note) 15%, transparent)",
    standard: "color-mix(in oklab, var(--primary) 15%, transparent)", // primary
    expert: "color-mix(in oklab, var(--success) 15%, transparent)",
    teach: "color-mix(in oklab, var(--info) 15%, transparent)",
    debate: "color-mix(in oklab, var(--destructive) 15%, transparent)",
  }

  if (activeModes.length === 1) {
    return { backgroundColor: modeColors[activeModes[0]] || modeColors.standard }
  }

  // Gradient for multiple modes
  const colors = activeModes.map(m => modeColors[m] || modeColors.standard)
  return { backgroundImage: `linear-gradient(135deg, ${colors.join(', ')})` }
}

export const BlockCard = memo(function BlockCard({
  block,
  index,
  isActive,
  previewMode,
  heatmapEnabled,
  diffMode,
  focusMode,
  onGenerateVariant,
  onAcceptDiff,
  onDiscardDiff,
  onFocus,
  focusPoint = null,
  onEdit,
  onUpdate,
  onUpdateContent,
  onAddBelow,
  onMove,
  onRemove,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onSlashTrigger,
  onSlashClose,
  citationPickerOpen = false,
  onCitationPickerOpen,
  onCitationPickerClose,
  ydoc,
  provider,
  currentUser,
}: Props) {
  const meta = KIND_META[block.kind]
  const dimmed = previewMode && !block.modeVisibility[previewMode]
  const [isLocalPreview, setIsLocalPreview] = useState(false)
  const [localMode, setLocalMode] = useState<ReadingMode>(previewMode || "standard")

  useEffect(() => {
    setLocalMode(previewMode || "standard")
  }, [previewMode])

  useEffect(() => {
    if (diffMode) {
      setLocalMode(diffMode)
    }
  }, [diffMode])

  useEffect(() => {
    if (focusMode) {
      setLocalMode(focusMode.mode)
    }
  }, [focusMode])

  // A block just added or converted: text kinds focus their own editor, the
  // rest get their first field.
  const bodyRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!focusPoint || RICH_KINDS.has(block.kind)) return
    const find = (sel: string) => bodyRef.current?.querySelector<HTMLElement>(sel)
    ;(find("input:not([type=file]), textarea") ?? find("button"))?.focus()
  }, [focusPoint, block.kind])

  const switchMode = (dir: -1 | 1) => {
    const idx = MODES.indexOf(localMode)
    const newIdx = (idx + dir + MODES.length) % MODES.length
    setLocalMode(MODES[newIdx])
  }

  const isVariantMode = localMode !== "standard"
  const activeContent = useMemo(() => {
    if (!isVariantMode) return block.content
    const variant = block.content.aiVariants?.[localMode] || {}
    const baseFiles = block.content.files?.map(f => ({ ...f, content: "" })) || []
    
    if (variant.text && !variant.files && baseFiles.length > 0) {
      baseFiles[0].content = variant.text
    }

    return {
      ...block.content,
      // Provide blank fallbacks so variants start empty rather than inheriting standard content
      text: "",
      html: "",
      files: baseFiles,
      imageUrl: "",
      caption: "",
      audioUrl: "",
      transcript: "",
      embedUrl: "",
      embedTitle: "",
      mermaidCode: "",
      labels: [],
      series: [],
      nodes: [],
      edges: [],
      source: "",
      url: "",
      quote: "",
      page: "",
      // Override with whatever the variant actually has defined so far
      ...variant,
    }
  }, [isVariantMode, block.content, localMode])

  const handleUpdateContent = (patch: Partial<BlockDraft["content"]>) => {
    if (isVariantMode) {
      onUpdateContent({
        aiVariants: {
          ...block.content.aiVariants,
          [localMode]: { ...block.content.aiVariants?.[localMode], ...patch },
        },
      })
    } else {
      onUpdateContent(patch)
    }
  }


  const modeLabel = localMode.charAt(0).toUpperCase() + localMode.slice(1)
  const modeDots = MODES.map((m) => (
    <span
      key={m}
      title={m}
      className={`size-2 rounded-full ${
        block.modeVisibility[m] ? "bg-primary" : "bg-border"
      }`}
    />
  ))

  return (
    <div
      data-block-uid={block.uid}
      onClick={onFocus}
      onDragOver={onDragOver}
      onDrop={onDrop}
      className={`group relative rounded-md transition-all ${
        isActive ? "bg-card ring-1 ring-primary/40" : "hover:bg-accent/20"
      } ${dimmed ? "opacity-40 grayscale" : ""}`}
      style={heatmapEnabled && !dimmed ? getHeatmapStyle(block.modeVisibility) : undefined}
    >
      {dimmed && (
        <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
          <div className="flex items-center gap-1.5 rounded-full bg-background/80 px-3 py-1 text-xs font-medium text-muted-foreground shadow-sm backdrop-blur-sm border border-border">
            <EyeOff className="size-3.5" />
            Hidden in {previewMode}
          </div>
        </div>
      )}

      {/* Left rail: handle + plus */}
      <div className="absolute top-1 -left-12 hidden flex-col gap-0.5 opacity-70 group-hover:flex">
        <button
          type="button"
          draggable
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          title="Drag to reorder"
          aria-label="Drag to reorder"
          className="inline-flex size-11 cursor-grab items-center justify-center rounded-md hover:bg-accent active:cursor-grabbing"
        >
          <GripVertical className="size-4" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onAddBelow()
          }}
          title="Add block below"
          aria-label="Add block below"
          className="inline-flex size-11 items-center justify-center rounded-md hover:bg-accent"
        >
          <Plus className="size-4" />
        </button>
      </div>

      {/* Header toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1 px-2 pt-1 text-xs text-muted-foreground">
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="flex min-h-11 items-center gap-2 rounded-md px-2 transition-colors hover:bg-accent/50"
                title="Change block type"
              >
                <span className="inline-flex size-5 items-center justify-center rounded bg-muted text-xs">
                  {meta.icon}
                </span>
                {meta.label}
                <ChevronDown className="size-4" />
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
                  className="flex min-h-11 items-center gap-2 text-sm"
                >
                  <span className="inline-flex size-5 items-center justify-center rounded bg-muted text-xs">
                    {m.icon}
                  </span>
                  {m.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {block.semanticRole && block.semanticRole !== block.kind && (
            <span className="rounded bg-muted px-2 py-0.5 text-xs">
              {block.semanticRole}
            </span>
          )}
          {block.monetizationEligible && (
            <span className="rounded bg-primary/10 px-2 py-0.5 text-xs text-primary">
              Gated
            </span>
          )}

          <button
            type="button"
            aria-pressed={isLocalPreview}
            onClick={(e) => {
              e.stopPropagation()
              setIsLocalPreview(!isLocalPreview)
            }}
            className={`hidden min-h-11 rounded-md px-3 text-xs font-medium transition-colors sm:inline-flex sm:items-center ${isLocalPreview ? "bg-primary/20 text-primary hover:bg-primary/30" : "bg-transparent text-muted-foreground hover:bg-accent/50"}`}
          >
            {isLocalPreview ? "Edit" : "Preview"}
          </button>

          <button
            type="button"
            aria-pressed={!!block.isNsfw}
            onClick={(e) => {
              e.stopPropagation()
              onUpdate({ isNsfw: !block.isNsfw })
            }}
            className={`hidden min-h-11 rounded-md px-3 text-xs font-medium transition-colors sm:inline-flex sm:items-center ${block.isNsfw ? "bg-destructive/20 text-destructive hover:bg-destructive/30" : "bg-transparent text-muted-foreground hover:bg-accent/50"}`}
            title="Mark as explicit (18+ only)"
          >
            {block.isNsfw ? "18+" : "NSFW"}
          </button>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {/* Mode visibility dots (sm+) */}
          <span
            className="mode-chrome mr-1 hidden items-center gap-1 sm:flex"
            title="Mode visibility"
          >
            {modeDots}
          </span>

          <div className="mode-chrome hidden items-center rounded-md border border-border/50 bg-muted/30 sm:flex">
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); switchMode(-1); }}
              className="inline-flex size-11 items-center justify-center rounded-l-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              title="Previous mode variant"
              aria-label="Previous mode variant"
            >
              <ChevronLeft className="size-4" />
            </button>
            <span className="w-18 text-center text-xs font-medium text-muted-foreground select-none" title="Currently editing variant">
              {modeLabel}
            </span>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); switchMode(1); }}
              className="inline-flex size-11 items-center justify-center rounded-r-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              title="Next mode variant"
              aria-label="Next mode variant"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="mode-chrome inline-flex size-11 items-center justify-center rounded-md text-primary hover:bg-primary/10"
                title="Generate AI variant"
                aria-label="Generate AI variant"
                onClick={(e) => e.stopPropagation()}
              >
                <Wand2 className="size-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              {MODES.filter((m) => m !== "standard").map((m) => (
                <DropdownMenuItem
                  key={m}
                  onClick={(e) => {
                    e.stopPropagation()
                    onGenerateVariant?.(m)
                  }}
                  className="min-h-11 text-sm"
                >
                  {m.charAt(0).toUpperCase() + m.slice(1)} mode
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onMove(-1)
            }}
            className="hidden size-11 items-center justify-center rounded-md hover:bg-accent sm:inline-flex"
            title="Move up"
            aria-label="Move up"
          >
            <ChevronUp className="size-4" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onMove(1)
            }}
            className="hidden size-11 items-center justify-center rounded-md hover:bg-accent sm:inline-flex"
            title="Move down"
            aria-label="Move down"
          >
            <ChevronDown className="size-4" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onRemove()
            }}
            className="hidden size-11 items-center justify-center rounded-md hover:bg-destructive/10 hover:text-destructive sm:inline-flex"
            title="Delete"
            aria-label="Delete block"
          >
            <Trash2 className="size-4" />
          </button>

          {/* Mobile: everything else in one menu */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="inline-flex size-11 items-center justify-center rounded-md hover:bg-accent sm:hidden"
                aria-label="More block actions"
                title="More block actions"
                onClick={(e) => e.stopPropagation()}
              >
                <MoreHorizontal className="size-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56" onClick={(e) => e.stopPropagation()}>
              <DropdownMenuCheckboxItem
                checked={isLocalPreview}
                onCheckedChange={() => setIsLocalPreview(!isLocalPreview)}
                className="min-h-11 text-sm"
              >
                Preview
              </DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem
                checked={!!block.isNsfw}
                onCheckedChange={() => onUpdate({ isNsfw: !block.isNsfw })}
                className="min-h-11 text-sm"
              >
                NSFW (18+ only)
              </DropdownMenuCheckboxItem>
              <DropdownMenuSeparator />
              <div className="mode-chrome flex min-h-11 items-center justify-between gap-2 px-2 text-sm text-muted-foreground">
                Visible in
                <span className="flex items-center gap-1" title="Mode visibility">{modeDots}</span>
              </div>
              <div className="mode-chrome flex items-center justify-between px-1">
                <DropdownMenuItem
                  onSelect={(e) => { e.preventDefault(); switchMode(-1) }}
                  className="size-11 justify-center"
                  aria-label="Previous mode variant"
                >
                  <ChevronLeft className="size-4" />
                </DropdownMenuItem>
                <span className="text-sm font-medium" title="Currently editing variant">{modeLabel}</span>
                <DropdownMenuItem
                  onSelect={(e) => { e.preventDefault(); switchMode(1) }}
                  className="size-11 justify-center"
                  aria-label="Next mode variant"
                >
                  <ChevronRight className="size-4" />
                </DropdownMenuItem>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => onMove(-1)} className="min-h-11 gap-2 text-sm">
                <ChevronUp className="size-4" /> Move up
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onMove(1)} className="min-h-11 gap-2 text-sm">
                <ChevronDown className="size-4" /> Move down
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => onRemove()}
                className="min-h-11 gap-2 text-sm text-destructive focus:bg-destructive/10 focus:text-destructive"
              >
                <Trash2 className="size-4" /> Delete block
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Body */}
      <div ref={bodyRef} className="px-3 pt-1 pb-3">
        {isLocalPreview ? (
          <div className="pointer-events-none rounded border border-border p-3 opacity-90">
            <BlockView block={encodeBlock(block) as Parameters<typeof BlockView>[0]["block"]} />
          </div>
        ) : diffMode ? (
          <div className="space-y-3">
            <div className="mt-4 flex flex-col gap-4">
              {["paragraph", "code", "heading", "quote"].includes(block.kind) ? (
                <div className="rounded border border-primary/20 bg-background/50 p-3 shadow-inner">
                  <p className="mb-2 text-xs font-medium text-primary">
                    AI variant diff ({diffMode})
                  </p>
                  <DiffViewer
                    originalText={block.content.text || ""}
                    newText={block.content.aiVariants?.[diffMode]?.text || ""}
                    type={block.kind === "code" ? "code" : "text"}
                  />
                </div>
              ) : (
                <>
                  <div className="rounded border border-border bg-muted/20 p-3 opacity-60">
                    <p className="mb-2 text-xs font-medium text-muted-foreground">
                      Original
                    </p>
                    <div className="pointer-events-none">
                      <BlockView block={encodeBlock(block) as Parameters<typeof BlockView>[0]["block"]} />
                    </div>
                  </div>
                  <div className="rounded border border-primary/30 bg-primary/5 p-3">
                    <p className="mb-2 text-xs font-medium text-primary">
                      AI variant ({diffMode})
                    </p>
                    <div className="pointer-events-none">
                      <BlockView 
                        block={encodeBlock({
                          ...block,
                          content: { ...block.content, ...block.content.aiVariants?.[diffMode] }
                        }) as Parameters<typeof BlockView>[0]["block"]} 
                      />
                    </div>
                  </div>
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button size="sm" className="min-h-11" variant="ghost" onClick={onDiscardDiff}>
                Dismiss
              </Button>
              <Button size="sm" className="min-h-11" variant="outline" onClick={() => onGenerateVariant?.(diffMode)}>
                <Wand2 className="size-4" /> Regenerate
              </Button>
              <Button size="sm" className="min-h-11" onClick={onAcceptDiff}>
                Apply
              </Button>
            </div>
          </div>
        ) : block.kind === "heading" ? (
          <div className="flex items-center gap-2">
            <div className="flex shrink-0 overflow-hidden rounded border border-border">
              {[2, 3].map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    handleUpdateContent({ level: lvl })
                  }}
                  className={`min-h-11 min-w-11 px-3 text-xs font-medium ${
                    (Number(activeContent.level) || 2) === lvl
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-accent"
                  }`}
                  title={`Heading ${lvl}`}
                >
                  H{lvl}
                </button>
              ))}
            </div>
            <Input
              value={activeContent.text}
              onChange={(e) =>
                handleUpdateContent({ text: e.target.value, html: "" })
              }
              placeholder="Heading…"
              className={`h-auto border-0 px-0 py-1 font-display shadow-none focus-visible:ring-0 ${
                (Number(activeContent.level) || 2) === 3 ? "text-lg" : "text-xl"
              }`}
            />
          </div>
        ) : block.kind === "code" ? (
          <CodeBlockEditor
            lang={activeContent.lang as string}
            text={activeContent.text as string}
            files={activeContent.files as import("./code-block-editor").CodeFile[]}
            onChange={(patch) => handleUpdateContent({ ...patch, html: "" })}
          />
        ) : block.kind === "image" ? (
          <ImageBlockEditor
            imageUrl={activeContent.imageUrl}
            alt={activeContent.alt}
            caption={activeContent.caption}
            credit={activeContent.credit}
            creditUrl={activeContent.creditUrl}
            onChange={(patch) => handleUpdateContent(patch)}
          />
        ) : block.kind === "citation" ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <QuoteIcon className="size-4" /> Citation
              </span>
              <Button
                size="sm"
                variant="outline"
                className="min-h-11 text-xs"
                onClick={(e) => {
                  e.stopPropagation()
                  onCitationPickerOpen?.()
                }}
              >
                {activeContent.source || activeContent.url
                  ? "Edit details"
                  : "Add details"}
              </Button>
            </div>
            {activeContent.quote || activeContent.source || activeContent.url ? (
              <blockquote className="border-l-2 border-border pl-3 text-sm italic">
                {activeContent.quote && <p>“{activeContent.quote}”</p>}
                {(activeContent.source || activeContent.url) && (
                  <footer className="mt-1 text-xs text-muted-foreground not-italic">
                    {/* source is stored as "" when blank (?? won't fall back),
                        and new URL() throws on legacy/AI-written junk — both took
                        down the canvas. Use || and a guarded parse. */}
                    —{" "}
                    {activeContent.source ||
                      (() => {
                        try {
                          return new URL(activeContent.url!).hostname
                        } catch {
                          return activeContent.url || ""
                        }
                      })()}
                    {activeContent.page && `, p. ${activeContent.page}`}
                  </footer>
                )}
              </blockquote>
            ) : (
              <p className="text-xs text-muted-foreground">
                No citation yet. Click &ldquo;Add details&rdquo; to insert a
                quote, source, URL, and page.
              </p>
            )}
            {citationPickerOpen && (
              <CitationPicker
                initial={{
                  source: activeContent.source ?? "",
                  url: activeContent.url ?? "",
                  page: activeContent.page ?? "",
                  quote: activeContent.quote ?? "",
                }}
                onClose={() => onCitationPickerClose?.()}
                onConfirm={(p) => {
                  handleUpdateContent({
                    source: p.source || "",
                    url: p.url || "",
                    page: p.page || "",
                    quote: p.quote || "",
                    text: p.quote || p.source || "",
                  })
                  onCitationPickerClose?.()
                }}
              />
            )}
          </div>
        ) : block.kind === "chart" ? (
          <ChartBlockEditor
            chartType={activeContent.chartType ?? "bar"}
            labels={activeContent.labels ?? []}
            series={activeContent.series ?? []}
            caption={activeContent.caption}
            onChange={(patch) => handleUpdateContent(patch)}
          />
        ) : block.kind === "mermaid" ? (
          <MermaidBlockEditor
            mermaidCode={activeContent.mermaidCode ?? ""}
            caption={activeContent.caption}
            onChange={(patch) => handleUpdateContent(patch)}
          />
        ) : block.kind === "flowchart" ? (
          <FlowchartBlockEditor
            // FlowchartBuilder seeds its node/edge state once on mount, so remount
            // it when the displayed variant changes — otherwise a variant switch
            // keeps showing (and editing into) the standard graph.
            key={`${block.uid}-${localMode}`}
            nodes={(activeContent.nodes as React.ComponentProps<typeof FlowchartBlockEditor>["nodes"]) ?? []}
            edges={(activeContent.edges as React.ComponentProps<typeof FlowchartBlockEditor>["edges"]) ?? []}
            caption={activeContent.caption}
            onChange={(patch) => handleUpdateContent(patch)}
          />
        ) : block.kind === "exercise" ? (
          <ExerciseBlockEditor
            block={{ ...block, content: activeContent as BlockDraft["content"] }}
            onUpdateContent={handleUpdateContent}
          />
        ) : block.kind === "audio_note" ? (
          <AudioBlockEditor
            audioUrl={activeContent.audioUrl}
            transcript={activeContent.transcript}
            caption={activeContent.caption}
            onChange={(patch) => handleUpdateContent(patch)}
          />
        ) : block.kind === "embed" ? (
          <EmbedBlockEditor
            embedUrl={activeContent.embedUrl}
            embedTitle={activeContent.embedTitle}
            onChange={(patch) => handleUpdateContent(patch)}
          />
        ) : RICH_KINDS.has(block.kind) ? (
          <div className={RICH_KIND_CLASS[block.kind] ?? ""}>
            {isActive ? (
              <RichBlockEditor
                label={`${meta.label}, block ${index + 1}${isVariantMode ? `, ${localMode} version` : ""}`}
                value={activeContent.html || (activeContent.text ? `<p>${activeContent.text}</p>` : "")}
                onChange={(html) => {
                  handleUpdateContent({ html, text: htmlToText(html) })
                }}
                placeholder={isVariantMode ? `Write manual '${localMode}' variant...` : meta.label + "…"}
                onFocus={onFocus}
                focusPoint={focusPoint}
                onSlashTrigger={onSlashTrigger}
                onSlashClose={onSlashClose}
                ydoc={ydoc}
                provider={provider}
                currentUser={currentUser}
                blockUid={block.uid}
              />
            ) : (
              <div 
                className="prose prose-sm dark:prose-invert max-w-none text-foreground min-h-[1.75rem] cursor-text rounded focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                role="textbox"
                tabIndex={0}
                aria-label={`${meta.label}, block ${index + 1}. Press Enter to edit`}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" || e.target !== e.currentTarget) return
                  e.preventDefault()
                  onEdit("end")
                }}
                dangerouslySetInnerHTML={{ 
                  __html: sanitize(activeContent.html || (activeContent.text ? `<p>${activeContent.text}</p>` : "")) || `<p class="text-muted-foreground">${isVariantMode ? `Empty ${localMode} variant…` : meta.label + "…"}</p>`
                }}
                onClick={(e) => {
                  e.stopPropagation() // the card's own click opens it without the cursor
                  onEdit({ left: e.clientX, top: e.clientY })
                }}
              />
            )}
          </div>
        ) : null}
      </div>

      {/* Number ribbon */}
      <span className="absolute top-3 -left-6 text-xs group-hover:hidden text-muted-foreground tabular-nums select-none">
        {String(index + 1).padStart(2, "0")}
      </span>
    </div>
  )
}, (prev, next) => {
  return (
    prev.block === next.block &&
    prev.index === next.index &&
    prev.isActive === next.isActive &&
    prev.previewMode === next.previewMode &&
    prev.heatmapEnabled === next.heatmapEnabled &&
    prev.diffMode === next.diffMode &&
    prev.focusMode === next.focusMode &&
    prev.focusPoint === next.focusPoint &&
    prev.citationPickerOpen === next.citationPickerOpen
  )
})
