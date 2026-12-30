/* eslint-disable @typescript-eslint/no-explicit-any */
"use client"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { ChevronLeft, Eye, Save, MoreHorizontal, Trash2, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuPortal,
} from "@/components/ui/dropdown-menu"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { MODES, MODE_LABEL, type ReadingMode } from "./types"
import { saveStatus } from "./save-queue"

interface ComposerHeaderProps {
  status: string
  slug: string
  saving: boolean
  savedAgo: string
  offline?: boolean
  saveFailed?: boolean
  previewMode: ReadingMode | null
  setPreviewMode: (mode: ReadingMode | null) => void
  readerPreview: boolean
  setReaderPreview: (value: boolean) => void
  heatmapEnabled: boolean
  setHeatmapEnabled: (value: boolean) => void
  setShowMeta: (value: boolean) => void
  setShowSchedule: (value: boolean) => void
  openInspector: () => void
  setInspectorTab: (tab: "inspector" | "archive") => void
  onShowMinimap: () => void
  onSave: () => void
  onPublish: () => void | Promise<void>
  /** Published piece: make the waiting edits live. */
  onUpdate: () => void | Promise<void>
  /** Shown in the publish box; the writer can still go ahead. */
  warnings?: string[]
  hasUnpublished: boolean
  onDelete: () => Promise<void>
  titleText: string
  pieceId: string
  authorHandle: string
  onStartTour?: () => void
  onUndo?: () => void
  onRedo?: () => void
  publishConfirmOpen?: boolean
  setPublishConfirmOpen?: (open: boolean) => void
}

import { dispatchNewsletter } from "@/actions/newsletter"
import { toast } from "sonner"
import { Mail, HelpCircle, TriangleAlert } from "lucide-react"
import { errorText } from "@/lib/user-error"

export function ComposerHeader({
  status,
  slug,
  saving,
  savedAgo,
  offline = false,
  saveFailed = false,
  previewMode,
  setPreviewMode,
  readerPreview,
  setReaderPreview,
  heatmapEnabled,
  setHeatmapEnabled,
  setShowMeta,
  setShowSchedule,
  openInspector,
  setInspectorTab,
  onShowMinimap,
  onSave,
  onPublish,
  onUpdate,
  warnings = [],
  hasUnpublished,
  onDelete,
  titleText,
  pieceId,
  authorHandle,
  onStartTour,
  onUndo,
  onRedo,
  publishConfirmOpen,
  setPublishConfirmOpen,
}: ComposerHeaderProps) {
  const router = useRouter()
  const [sending, setSending] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [unpublishOpen, setUnpublishOpen] = useState(false)
  const live = status === "published"
  const run = async (action: () => void | Promise<void>) => {
    setPublishing(true)
    try {
      await action()
    } finally {
      setPublishing(false)
    }
  }

  const handleSendNewsletter = async () => {
    if (sending) return
    setSending(true)
    try {
      const res = await dispatchNewsletter({ data: { pieceId } })
      if (res?.success) {
        const n = res.recipientsCount ?? 0
        const q = res.queuedCount ?? 0
        const lost = res.lostCount ?? 0
        if (lost > 0)
          toast.error(
            `Sent to ${n}${q ? `, ${q} queued for later` : ""}. ${lost} couldn't be sent or queued — try sending again later.`
          )
        else toast.success(
          q > 0
            ? `Sent to ${n}. ${q} more will go out automatically when the email limit resets.`
            : `Newsletter sent to ${n} ${n === 1 ? "reader" : "readers"}.`
        )
      } else {
        // Server returns { success: false } for "no recipients" / "not
        // published" — these used to surface as a false "sent to undefined".
        toast.error(res?.error || "Couldn't send the newsletter.")
      }
    } catch (e: any) {
      toast.error(errorText(e, "Failed to send newsletter"))
    } finally {
      setSending(false)
    }
  }

  const st = saveStatus({ saving, offline, failed: saveFailed, savedAgo })
  const savedLabel = st.label
  const dot = { busy: "animate-pulse bg-muted-foreground", ok: "bg-primary", warn: "bg-warn", error: "bg-destructive" }[st.tone]

  return (
    <header className="hairline-b flex h-14 shrink-0 items-center justify-between gap-2 px-2 sm:gap-3 sm:px-4">
      <div className="flex min-w-0 items-center gap-2">
        <Button
          variant="ghost"
          className="min-h-11 min-w-11 px-2 sm:px-3"
          onClick={() => router.push("/studio/drafts")}
        >
          <ChevronLeft className="size-4 sm:mr-1" /><span className="sr-only sm:not-sr-only">Drafts</span>
        </Button>

        <div className="flex items-center gap-1 border-l border-border pl-2">
          <Button
            variant="ghost"
            size="icon"
            className="size-11 text-muted-foreground lg:size-11"
            onClick={onUndo}
            title="Undo structural change"
            aria-label="Undo"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="hidden size-11 text-muted-foreground sm:inline-flex lg:size-11"
            onClick={onRedo}
            title="Redo structural change"
            aria-label="Redo"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7"/></svg>
          </Button>
        </div>

        <span className="ml-1 hidden min-w-0 truncate text-sm text-muted-foreground xl:inline">
          {status === "published" ? "Published" : status === "scheduled" ? "Scheduled" : "Draft"} · /{slug}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <span
          role="status"
          aria-live="polite"
          aria-label={savedLabel}
          title={savedLabel}
          className={`flex min-w-0 items-center gap-2 text-sm ${st.tone === "error" ? "text-destructive" : "text-muted-foreground"}`}
        >
          <span aria-hidden className={`size-2 shrink-0 rounded-full ${dot} md:hidden`} />
          <span aria-hidden className="hidden max-w-48 truncate md:inline lg:max-w-none">
            {st.tone === "warn" ? "Offline" : savedLabel}
          </span>
        </span>
        {st.tone === "error" && (
          <Button variant="outline" className="min-h-11" onClick={onSave}>
            Retry
          </Button>
        )}
        <div className="hairline-l mx-1 hidden h-6 sm:block" />
        <Button
          variant={readerPreview ? "default" : "ghost"}
          onClick={() => setReaderPreview(!readerPreview)}
          title="Toggle reader preview"
          className="hidden min-h-11 lg:inline-flex"
        >
          {readerPreview ? "Edit" : "Preview"}
        </Button>
        <Button variant="outline" onClick={onSave} disabled={saving} aria-busy={saving} className="min-h-11 min-w-11 px-3" aria-label="Save">
          {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />}
          <span className="hidden sm:inline">Save</span>
        </Button>
        <ConfirmDialog
          trigger={
            <Button
              className="min-h-11"
              variant={live && !hasUnpublished ? "outline" : "default"}
              title="Cmd/Ctrl + Enter"
              disabled={publishing}
              aria-busy={publishing}
            >
              {publishing && <Loader2 className="mr-1 size-4 animate-spin" aria-hidden />}
              {live ? "Update" : publishing ? "Publishing…" : "Publish"}
            </Button>
          }
          title={live ? "Update the published piece?" : "Publish this piece?"}
          description={
            <>
              {live
                ? "Readers will see your changes straight away. The current version is kept in History."
                : "It will appear on your profile and in the feed straight away."}
              {warnings.map((w) => (
                <span key={w} className="mt-3 flex items-start gap-2 text-foreground">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden /> {w}
                </span>
              ))}
            </>
          }
          confirmLabel={`${live ? "Update" : "Publish"}${warnings.length ? " anyway" : ""}`}
          onConfirm={() => run(live ? onUpdate : onPublish)}
          open={publishConfirmOpen}
          onOpenChange={setPublishConfirmOpen}
        />
        <ConfirmDialog
          title="Unpublish this piece?"
          description="Readers will no longer be able to open it. Your latest changes stay in the draft, and you can publish it again any time."
          confirmLabel="Unpublish"
          onConfirm={() => run(onPublish)}
          open={unpublishOpen}
          onOpenChange={setUnpublishOpen}
        />
        <DropdownMenu>
          {/* The tour's id sits on a wrapper: on the button it replaced the one the menu points to. */}
          <span id="tour-more" className="inline-flex">
            <DropdownMenuTrigger asChild>
              <Button size="icon" variant="ghost" className="size-11 lg:size-11" aria-label="More actions">
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
          </span>
          <DropdownMenuContent align="end" className="[&_[role=menuitem]]:min-h-11">
            {status === "published" && (
              <DropdownMenuItem
                onSelect={() =>
                  window.open(`/u/${authorHandle || "_"}/${slug}`, "_blank")
                }
              >
                Open reader page
              </DropdownMenuItem>
            )}
            {live && (
              <DropdownMenuItem onSelect={() => setUnpublishOpen(true)} disabled={publishing}>
                Unpublish
              </DropdownMenuItem>
            )}
            <ConfirmDialog
              trigger={
                <DropdownMenuItem
                  onSelect={(e) => e.preventDefault()}
                  disabled={status !== "published" || sending}
                >
                  <Mail className="mr-2 size-4" /> Send by email
                </DropdownMenuItem>
              }
              title="Email this piece to your followers?"
              description="Sends the published piece to every follower and subscriber with an email on file. This can't be unsent."
              confirmLabel="Send email"
              onConfirm={handleSendNewsletter}
            />
            {onStartTour && (
                <DropdownMenuItem onSelect={onStartTour}>
                  <HelpCircle className="mr-2 size-4" /> Restart tour
                </DropdownMenuItem>
              )}
            
            {/* Secondary actions: kept out of the top bar so it stays at six */}
            <DropdownMenuItem className="sm:hidden" onSelect={onRedo}>
              Redo
            </DropdownMenuItem>
            <DropdownMenuSeparator />

            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <Eye className="mr-2 size-4" /> Reading mode
              </DropdownMenuSubTrigger>
              <DropdownMenuPortal>
                <DropdownMenuSubContent>
                  <DropdownMenuItem onSelect={() => setPreviewMode(null)}>
                    All modes {previewMode === null && "✓"}
                  </DropdownMenuItem>
                  {MODES.map((m) => (
                    <DropdownMenuItem key={m} onSelect={() => setPreviewMode(m)}>
                      {MODE_LABEL[m]} {previewMode === m && "✓"}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuPortal>
            </DropdownMenuSub>

            <DropdownMenuItem
             
              onSelect={(e) => { e.preventDefault(); setReaderPreview(!readerPreview); }}
            >
              {readerPreview ? "Turn off preview" : "Preview as reader"}
            </DropdownMenuItem>
            <DropdownMenuItem
             
              onSelect={() => setShowMeta(true)}
            >
              Details (summary, tags, cover)
            </DropdownMenuItem>
            <DropdownMenuItem
             
              onSelect={onShowMinimap}
            >
              Minimap
            </DropdownMenuItem>
            <DropdownMenuItem
             
              onSelect={(e) => { e.preventDefault(); setHeatmapEnabled(!heatmapEnabled); }}
            >
              {heatmapEnabled ? "Turn off heatmap" : "Heatmap"}
            </DropdownMenuItem>
            <DropdownMenuItem
             
              onSelect={() => setShowSchedule(true)}
            >
              Schedule…
            </DropdownMenuItem>
            <DropdownMenuItem
             
              onSelect={() => {
                openInspector()
                setInspectorTab("archive")
              }}
            >
              Archive (find and reuse your past writing)
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <ConfirmDialog
              trigger={
                <DropdownMenuItem
                  onSelect={(e) => e.preventDefault()}
                  className="text-destructive focus:text-destructive"
                >
                  <Trash2 className="mr-2 size-4" /> Delete piece
                </DropdownMenuItem>
              }
              title="Delete this piece?"
              description="This permanently removes the piece, all of its blocks, and any branches. Cannot be undone."
              destructive
              confirmLabel="Delete piece"
              typedConfirm={titleText.trim().slice(0, 24) || "delete"}
              onConfirm={onDelete}
            />
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
