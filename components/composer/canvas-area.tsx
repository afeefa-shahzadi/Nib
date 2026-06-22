"use client"
import { useRef, useMemo, useEffect } from "react"
import Image from "next/image"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { ArrowUp, ArrowDown } from "lucide-react"
import { CitationContext } from "./citation-context"
import { BlockCard } from "./block-card"
import { BlockView, type Block as RBlock } from "@/components/block-renderer"
import type { BlockDraft, ReadingMode, BlockKind } from "./types"

interface CanvasAreaProps {
  title: string
  setTitle: (value: string) => void
  coverImageUrl?: string | null
  setCoverImageUrl?: (url: string | null) => void
  summary: string
  readerPreview: boolean
  previewMode: ReadingMode | null
  heatmapEnabled: boolean
  diffingUid: string | null
  diffingMode: ReadingMode | null
  blocks: BlockDraft[]
  activeUid: string | null
  setActiveUid: (uid: string | null) => void
  presences?: Record<
    string,
    {
      id: string
      handle: string
      activeBlockId: string | null
      avatar_url?: string
    }
  >
  generateVariant: (uid: string, mode: ReadingMode) => void
  acceptDiff: () => void
  discardDiff: () => void
  updateBlock: (uid: string, patch: Partial<BlockDraft>) => void
  updateBlockContent: (
    uid: string,
    patch: Partial<BlockDraft["content"]>
  ) => void
  insertBlock: (afterUid: string | null, kind: BlockKind) => void
  moveBlock: (uid: string, dir: -1 | 1) => void
  removeBlock: (uid: string) => void
  reorderTo: (sourceUid: string, targetUid: string) => void
  handleSlashTrigger: (uid: string, rect: DOMRect, query: string) => void
  repostFooter?: React.ReactNode
}

export function CanvasArea({
  title,
  setTitle,
  coverImageUrl,
  setCoverImageUrl,
  summary,
  readerPreview,
  previewMode,
  heatmapEnabled,
  diffingUid,
  diffingMode,
  blocks,
  activeUid,
  setActiveUid,
  presences = {},
  generateVariant,
  acceptDiff,
  discardDiff,
  updateBlock,
  updateBlockContent,
  insertBlock,
  moveBlock,
  removeBlock,
  reorderTo,
  handleSlashTrigger,
  repostFooter,
}: CanvasAreaProps) {
  const citations = useMemo(() => {
    const map = new Map<string, string>()
    blocks.forEach((b) => {
      if (typeof b.content.html === "string") {
        const matches = b.content.html.matchAll(/<(?:a|span|cite)[^>]*data-(?:type="inline-citation"|citation="true")[^>]*>/g)
        for (const match of matches) {
          const tag = match[0]
          const hrefMatch = tag.match(/href="([^"]+)"/) || tag.match(/url="([^"]+)"/) || tag.match(/data-url="([^"]+)"/)
          const labelMatch = tag.match(/data-label="([^"]+)"/) || tag.match(/label="([^"]+)"/)
          if (hrefMatch && labelMatch) {
            if (!map.has(hrefMatch[1])) {
              map.set(hrefMatch[1], labelMatch[1])
            }
          }
        }
      }
    })
    return Array.from(map.entries())
      .map(([url, label]) => ({ url, label }))
      .sort((a, b) => {
        const na = parseInt(a.label)
        const nb = parseInt(b.label)
        if (!isNaN(na) && !isNaN(nb)) return na - nb
        return a.label.localeCompare(b.label)
      })
  }, [blocks])

  const citationContextValue = useMemo(() => {
    const map = new Map<string, string>()
    citations.forEach((c) => map.set(c.url, c.label))
    const nextLabel = citations.length
      ? String(Math.max(...citations.map((c) => parseInt(c.label) || 0)) + 1)
      : "1"
    return { map, nextLabel }
  }, [citations])

  useEffect(() => {
    let changed = false
    const newMap = new Map<string, string>()
    let counter = 1

    blocks.forEach((b) => {
      if (typeof b.content.html === "string") {
        const matches = b.content.html.matchAll(/<(?:a|span|cite)[^>]*data-(?:type="inline-citation"|citation="true")[^>]*>/g)
        for (const match of matches) {
          const tag = match[0]
          const hrefMatch = tag.match(/href="([^"]+)"/) || tag.match(/url="([^"]+)"/) || tag.match(/data-url="([^"]+)"/)
          if (hrefMatch) {
            const url = hrefMatch[1]
            if (!newMap.has(url)) {
              newMap.set(url, counter.toString())
              counter++
            }
          }
        }
      }
    })

    blocks.forEach((b) => {
      if (typeof b.content.html === "string") {
        let updatedHtml = b.content.html
        const matches = Array.from(updatedHtml.matchAll(/<(?:a|span|cite)[^>]*data-(?:type="inline-citation"|citation="true")[^>]*>/g))
        
        matches.forEach(match => {
          const tag = match[0]
          const hrefMatch = tag.match(/href="([^"]+)"/) || tag.match(/url="([^"]+)"/) || tag.match(/data-url="([^"]+)"/)
          const labelMatch = tag.match(/data-label="([^"]+)"/) || tag.match(/label="([^"]+)"/)
          
          if (hrefMatch && labelMatch) {
            const url = hrefMatch[1]
            const currentLabel = labelMatch[1]
            const expectedLabel = newMap.get(url)
            
            if (expectedLabel && currentLabel !== expectedLabel) {
              changed = true
              const newTag = tag
                .replace(new RegExp(`data-label="${currentLabel}"`, 'g'), `data-label="${expectedLabel}"`)
                .replace(new RegExp(`>${currentLabel}</a>`, 'g'), `>${expectedLabel}</a>`)
                .replace(new RegExp(`>${currentLabel}</span>`, 'g'), `>${expectedLabel}</span>`)
                .replace(new RegExp(`>${currentLabel}</cite>`, 'g'), `>${expectedLabel}</cite>`)
              
              updatedHtml = updatedHtml.replace(tag, newTag)
            }
          }
        })

        if (updatedHtml !== b.content.html) {
          updateBlockContent(b.uid, { html: updatedHtml })
        }
      }
    })
  }, [blocks, updateBlockContent])

  // drag state (encapsulated within the canvas area)
  const dragUid = useRef<string | null>(null)

  return (
    <CitationContext.Provider value={citationContextValue}>
      <main className="no-scrollbar min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-6xl space-y-3 px-8 pt-10 pb-96">
        {/* Title (always editable, large) */}
        {!readerPreview && (
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Untitled piece"
            className="h-auto border-0 px-0 py-2 font-display text-3xl shadow-none focus-visible:ring-0 md:text-4xl"
          />
        )}

        {/* Reader preview vs. edit */}
        {readerPreview ? (
          <article className="pt-2">
            {coverImageUrl && (
              <div className="mb-8 w-full overflow-hidden rounded-lg">
                <img src={coverImageUrl} alt="Cover" className="w-full object-cover max-h-100" />
              </div>
            )}
            {title && (
              <h1 className="mb-2 font-display text-3xl text-foreground md:text-4xl">
                {title}
              </h1>
            )}
            {summary && <p className="mb-6 text-muted-foreground">{summary}</p>}
            {blocks
              .filter((b) => !previewMode || b.modeVisibility[previewMode])
              .map((b, i) => {
                const rb: RBlock = {
                  id: b.uid,
                  type: ([
                    "paragraph",
                    "heading",
                    "quote",
                    "callout",
                    "code",
                    "citation",
                    "question",
                    "image",
                  ].includes(b.kind)
                    ? b.kind
                    : "paragraph") as RBlock["type"],
                  content: b.content as unknown as Record<string, unknown>,
                  mode_visibility: b.modeVisibility,
                  monetization_eligible: b.monetizationEligible,
                  semantic_role: b.semanticRole,
                  position: i,
                }
                return <BlockView key={b.uid} block={rb} />
              })}
            {blocks.length === 0 && (
              <p className="text-muted-foreground italic">No blocks yet.</p>
            )}
          </article>
        ) : (
          <>
            {/* Blocks */}
            {blocks.map((b, i) => {
              const activeCoAuthor = Object.values(presences).find(
                (p) => p.activeBlockId === b.uid
              )
              return (
                <div
                  key={b.uid}
                  className={
                    activeCoAuthor
                      ? "relative rounded-lg ring-2 ring-primary/50"
                      : ""
                  }
                >
                  {activeCoAuthor && (
                    <div className="absolute -top-3 right-2 z-10 flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[10px] text-primary-foreground">
                      {activeCoAuthor.avatar_url && (
                        <Image
                          src={activeCoAuthor.avatar_url}
                          alt=""
                          width={12}
                          height={12}
                          unoptimized
                          className="h-3 w-3 rounded-full"
                        />
                      )}
                      {activeCoAuthor.handle} is editing...
                    </div>
                  )}
                  <BlockCard
                    block={b}
                    index={i}
                    isActive={activeUid === b.uid}
                    previewMode={previewMode}
                    heatmapEnabled={heatmapEnabled}
                    diffMode={diffingUid === b.uid ? diffingMode : null}
                    onGenerateVariant={(mode) => generateVariant(b.uid, mode)}
                    onAcceptDiff={acceptDiff}
                    onDiscardDiff={discardDiff}
                    onFocus={() => setActiveUid(b.uid)}
                    onUpdate={(patch) => updateBlock(b.uid, patch)}
                    onUpdateContent={(patch) =>
                      updateBlockContent(b.uid, patch)
                    }
                    onAddBelow={() => insertBlock(b.uid, "paragraph")}
                    onMove={(dir) => moveBlock(b.uid, dir)}
                    onRemove={() => removeBlock(b.uid)}
                    onDragStart={() => {
                      dragUid.current = b.uid
                    }}
                    onDragOver={(e) => {
                      e.preventDefault()
                    }}
                    onDrop={() => {
                      if (dragUid.current && dragUid.current !== b.uid)
                        reorderTo(dragUid.current, b.uid)
                      dragUid.current = null
                    }}
                    onSlashTrigger={(rect, query) =>
                      handleSlashTrigger(b.uid, rect, query)
                    }
                  />
                  {activeCoAuthor && (
                    <div
                      className="absolute inset-0 z-20 cursor-not-allowed bg-transparent"
                      title={`Locked by ${activeCoAuthor.handle}`}
                    />
                  )}
                </div>
              )
            })}

            <button
              onClick={() =>
                insertBlock(blocks[blocks.length - 1]?.uid ?? null, "paragraph")
              }
              className="w-full rounded-md border border-dashed border-border py-3 text-sm text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
            >
              + Add block (or type / inside a block)
            </button>
            {repostFooter && <div className="mt-12">{repostFooter}</div>}
          </>
        )}

        {/* References List */}
        {citations.length > 0 && (
          <div className="mt-12 border-t border-border pt-8">
            <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              References
            </h3>
            <div className="flex flex-col gap-2">
              {citations.map((cit, idx) => (
                <div key={idx} className="flex items-start gap-3 rounded-lg border border-border p-3 hover:bg-muted/50 transition-colors">
                  <div className="flex flex-col items-center gap-1">
                    {!readerPreview && (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-4 w-4"
                        disabled={idx === 0}
                        onClick={() => {
                          const newCitations = [...citations]
                          const temp = newCitations[idx - 1]
                          newCitations[idx - 1] = newCitations[idx]
                          newCitations[idx] = temp
                          
                          blocks.forEach((b) => {
                            if (typeof b.content.html === "string") {
                              let updatedHtml = b.content.html
                              updatedHtml = updatedHtml.replace(
                                new RegExp(`data-label="${cit.label}"`, 'g'),
                                `data-label="___TEMP___"`
                              )
                              updatedHtml = updatedHtml.replace(
                                new RegExp(`data-label="${temp.label}"`, 'g'),
                                `data-label="${cit.label}"`
                              )
                              updatedHtml = updatedHtml.replace(
                                new RegExp(`data-label="___TEMP___"`, 'g'),
                                `data-label="${temp.label}"`
                              )
                              if (updatedHtml !== b.content.html) {
                                updateBlockContent(b.uid, { html: updatedHtml })
                              }
                            }
                          })
                        }}
                      >
                        <ArrowUp className="h-3 w-3" />
                      </Button>
                    )}
                    <span className="text-xs font-medium text-muted-foreground mt-1 mb-1">
                      [{cit.label}]
                    </span>
                    {!readerPreview && (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-4 w-4"
                        disabled={idx === citations.length - 1}
                        onClick={() => {
                          const newCitations = [...citations]
                          const temp = newCitations[idx + 1]
                          newCitations[idx + 1] = newCitations[idx]
                          newCitations[idx] = temp

                          blocks.forEach((b) => {
                            if (typeof b.content.html === "string") {
                              let updatedHtml = b.content.html
                              updatedHtml = updatedHtml.replace(
                                new RegExp(`data-label="${cit.label}"`, 'g'),
                                `data-label="___TEMP___"`
                              )
                              updatedHtml = updatedHtml.replace(
                                new RegExp(`data-label="${temp.label}"`, 'g'),
                                `data-label="${cit.label}"`
                              )
                              updatedHtml = updatedHtml.replace(
                                new RegExp(`data-label="___TEMP___"`, 'g'),
                                `data-label="${temp.label}"`
                              )
                              if (updatedHtml !== b.content.html) {
                                updateBlockContent(b.uid, { html: updatedHtml })
                              }
                            }
                          })
                        }}
                      >
                        <ArrowDown className="h-3 w-3" />
                      </Button>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col justify-center py-1">
                    <a
                      href={cit.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm text-primary hover:underline break-all"
                    >
                      {cit.url}
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
    </CitationContext.Provider>
  )
}
