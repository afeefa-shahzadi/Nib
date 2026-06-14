"use client"
import { useRouter } from "next/navigation"
import { ChevronLeft, Eye, Save, MoreHorizontal, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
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

interface ComposerHeaderProps {
  status: string
  slug: string
  saving: boolean
  savedAgo: string
  previewMode: ReadingMode | null
  setPreviewMode: (mode: ReadingMode | null) => void
  readerPreview: boolean
  setReaderPreview: (value: boolean) => void
  heatmapEnabled: boolean
  setHeatmapEnabled: (value: boolean) => void
  setShowMeta: (value: boolean) => void
  setShowSchedule: (value: boolean) => void
  setInspectorCollapsed: (value: boolean) => void
  setInspectorTab: (tab: "inspector" | "archive") => void
  onSave: () => void
  onPublish: () => void
  onDelete: () => Promise<void>
  titleText: string
  pieceId: string
  authorHandle: string
}

import { dispatchNewsletter } from "@/actions/newsletter"
import { toast } from "sonner"
import { Mail } from "lucide-react"

export function ComposerHeader({
  status,
  slug,
  saving,
  savedAgo,
  previewMode,
  setPreviewMode,
  readerPreview,
  setReaderPreview,
  heatmapEnabled,
  setHeatmapEnabled,
  setShowMeta,
  setShowSchedule,
  setInspectorCollapsed,
  setInspectorTab,
  onSave,
  onPublish,
  onDelete,
  titleText,
  pieceId,
  authorHandle,
}: ComposerHeaderProps) {
  const router = useRouter()

  const handleSendNewsletter = async () => {
    try {
      toast.info("Sending newsletter...")
      const res = await dispatchNewsletter({ data: { pieceId } })
      toast.success(`Newsletter sent to ${res?.recipientsCount} followers!`)
    } catch (e: unknown) {
      if (e instanceof Error) {
        toast.error(e.message || "Failed to send newsletter")
      } else {
        toast.error("Failed to send newsletter")
      }
    }
  }

  return (
    <header className="hairline-b flex h-14 shrink-0 items-center justify-between gap-3 px-4">
      <div className="flex min-w-0 items-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => router.push("/studio/drafts")}
        >
          <ChevronLeft className="mr-1 size-4" /> Drafts
        </Button>
        <span className="max-w-lg truncate text-xs tracking-[0.2em] text-muted-foreground uppercase">
          {status} · /{slug}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <span className="hidden sm:inline-block text-xs text-muted-foreground truncate max-w-25 md:max-w-none">
          {saving ? "Saving…" : `Saved · ${savedAgo}`}
        </span>
        <div className="hairline-l mx-1 h-6" />
        {/* preview mode */}
        <div className="hidden items-center gap-1 text-xs md:flex">
          <Eye className="size-3.5 text-muted-foreground" />
          <Select
            value={previewMode ?? "all"}
            onValueChange={(v) =>
              setPreviewMode(v === "all" ? null : (v as ReadingMode))
            }
          >
            <SelectTrigger className="h-8 w-32.5 text-xs">
              <SelectValue placeholder="All modes" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All modes</SelectItem>
              {MODES.map((m) => (
                <SelectItem key={m} value={m}>
                  {MODE_LABEL[m]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button
          size="sm"
          variant={readerPreview ? "default" : "ghost"}
          onClick={() => setReaderPreview(!readerPreview)}
          title="Toggle reader preview"
          className="hidden md:inline-flex"
        >
          {readerPreview ? "Edit" : "Preview"}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setShowMeta(true)} className="hidden md:inline-flex">
          Meta
        </Button>
        <Button
          size="sm"
          variant={heatmapEnabled ? "default" : "ghost"}
          onClick={() => setHeatmapEnabled(!heatmapEnabled)}
          title="Toggle mode visibility heatmap"
          className="hidden lg:inline-flex"
        >
          Heatmap
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setShowSchedule(true)}
          title="Schedule publication"
          className="hidden md:inline-flex"
        >
          Schedule
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setInspectorCollapsed(false)
            setInspectorTab("archive")
          }}
          title="Search your archive for prior writing"
          className="hidden lg:inline-flex"
        >
          Archive
        </Button>
        <Button size="sm" variant="outline" onClick={onSave}>
          <Save className="mr-1 size-4" /> Save
        </Button>
        <Button size="sm" onClick={onPublish} title="Cmd/Ctrl + Enter">
          {status === "published" ? "Unpublish" : "Publish"}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon" variant="ghost">
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onSelect={() =>
                window.open(`/u/${authorHandle || "_"}/${slug}`, "_blank")
              }
            >
              Open reader page
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={handleSendNewsletter}>
              <Mail className="mr-2 size-4" /> Send via Email
            </DropdownMenuItem>
            
            {/* Mobile Actions */}
            <DropdownMenuSeparator className="md:hidden" />
            
            <DropdownMenuSub>
              <DropdownMenuSubTrigger className="md:hidden">
                <Eye className="mr-2 size-4" /> Reading Mode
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
              className="md:hidden"
              onSelect={(e) => { e.preventDefault(); setReaderPreview(!readerPreview); }}
            >
              {readerPreview ? "Disable Preview" : "Preview Mode"}
            </DropdownMenuItem>
            <DropdownMenuItem
              className="md:hidden"
              onSelect={() => setShowMeta(true)}
            >
              Meta
            </DropdownMenuItem>
            <DropdownMenuItem
              className="lg:hidden"
              onSelect={(e) => { e.preventDefault(); setHeatmapEnabled(!heatmapEnabled); }}
            >
              {heatmapEnabled ? "Disable Heatmap" : "Heatmap"}
            </DropdownMenuItem>
            <DropdownMenuItem
              className="md:hidden"
              onSelect={() => setShowSchedule(true)}
            >
              Schedule
            </DropdownMenuItem>
            <DropdownMenuItem
              className="lg:hidden"
              onSelect={() => {
                setInspectorCollapsed(false)
                setInspectorTab("archive")
              }}
            >
              Archive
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
              typedConfirm={titleText.slice(0, 24)}
              onConfirm={onDelete}
            />
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
