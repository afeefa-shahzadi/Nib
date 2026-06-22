import {
  KIND_META,
  MODES,
  type BlockDraft,
  type ReadingMode,
  htmlToText,
  encodeBlock,
} from "./types"
import { useQuery } from "@tanstack/react-query"
import { listPieceVersions, restorePieceVersion, createPieceVersion } from "@/actions/content"
import { CommitDialog } from "./commit-dialog"
import { toast } from "sonner"
import { RotateCcw } from "lucide-react"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

interface Props {
  pieceId: string
  blocks: BlockDraft[]
  activeUid: string | null
  onJump: (uid: string) => void
  onRestore: (blocksSnapshot: Record<string, unknown>[]) => void
  onCollapse: () => void
}

function preview(b: BlockDraft): string {
  if (b.kind === "citation")
    return b.content.source || b.content.url || "(citation)"
  if (b.kind === "code") return b.content.text.split("\n")[0] || "(code)"
  if (b.kind === "heading") return b.content.text || "(heading)"
  const raw = b.content.html ? htmlToText(b.content.html) : b.content.text
  return raw || `(empty ${b.kind})`
}

const MODE_DOT_COLOR: Record<ReadingMode, string> = {
  skim: "#f59e0b",
  standard: "var(--primary)",
  expert: "#10b981",
  teach: "#3b82f6",
  debate: "#ef4444",
}

export function OutlinePane({ pieceId, blocks, activeUid, onJump, onRestore, onCollapse }: Props) {
  const { data: versions, refetch } = useQuery({
    queryKey: ["piece-versions", pieceId],
    queryFn: () => listPieceVersions({ data: { piece_id: pieceId } }),
  })

  const handleCommit = async (message: string) => {
    try {
      const payload = blocks.map(encodeBlock)
      await createPieceVersion({
        data: {
          piece_id: pieceId,
          message,
          blocks_snapshot: payload,
          is_auto: false,
        },
      })
      toast.success("Version saved")
      refetch()
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  const handleRestore = async (versionId: string) => {
    try {
      const { blocks: restoredBlocks } = await restorePieceVersion({ data: { version_id: versionId } })
      toast.success("Restored version")
      onRestore(restoredBlocks)
      refetch()
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <Tabs defaultValue="outline" className="flex h-full flex-col">
        <div className="hairline-b flex items-center justify-between px-3 pt-3 pb-2">
          <button
            onClick={onCollapse}
            className="flex items-center justify-center size-8 -ml-2 text-[10px] tracking-[0.15em] text-muted-foreground uppercase hover:text-foreground hover:bg-accent/50 rounded"
            title="Collapse outline"
          >
            «
          </button>
          <TabsList className="bg-transparent p-0 flex items-center gap-1 h-auto">
            <TabsTrigger
              value="outline"
              className="rounded px-2 py-1 text-[10px] tracking-[0.15em] uppercase data-[state=active]:bg-accent data-[state=active]:text-foreground text-muted-foreground hover:text-foreground shadow-none data-[state=active]:shadow-none font-normal"
            >
              Outline
            </TabsTrigger>
            <TabsTrigger
              value="history"
              className="rounded px-2 py-1 text-[10px] tracking-[0.15em] uppercase data-[state=active]:bg-accent data-[state=active]:text-foreground text-muted-foreground hover:text-foreground shadow-none data-[state=active]:shadow-none font-normal"
            >
              History
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="outline" className="flex-1 overflow-y-auto p-4 m-0 data-[state=inactive]:hidden">
          <div className="mb-2 flex items-center justify-between px-2">
            <p className="text-[10px] tracking-[0.2em] text-muted-foreground uppercase">
              Blocks
            </p>
            <div
              className="flex items-center gap-0.5"
              title="Mode visibility (legend)"
              aria-label="Reading mode legend"
            >
              {MODES.map((m) => (
                <span
                  key={m}
                  className="inline-block size-1.5 rounded-full"
                  style={{ background: MODE_DOT_COLOR[m] }}
                  title={m}
                />
              ))}
            </div>
          </div>
          {blocks.length === 0 && (
            <p className="px-2 text-xs text-muted-foreground">No blocks yet.</p>
          )}
          <div className="space-y-1">
            {blocks.map((b, i) => {
              const visibleCount = MODES.filter((m) => b.modeVisibility[m]).length
              const restricted = visibleCount < MODES.length
              return (
                <button
                  key={b.uid}
                  onClick={() => onJump(b.uid)}
                  className={`flex w-full items-start gap-2 rounded px-2 py-1.5 text-left text-xs ${
                    activeUid === b.uid
                      ? "bg-accent text-accent-foreground"
                      : "text-muted-foreground hover:bg-accent/50"
                  } ${b.kind === "heading" ? "font-medium text-foreground" : ""}`}
                  title={
                    restricted
                      ? `Visible in ${visibleCount}/${MODES.length} modes`
                      : "Visible in every mode"
                  }
                >
                  <span className="w-4 pt-0.5 text-right text-[10px] tabular-nums opacity-50">
                    {i + 1}
                  </span>
                  <span className="inline-flex w-4 items-center justify-center pt-0.5 text-[10px] opacity-70">
                    {KIND_META[b.kind].icon}
                  </span>
                  <span className="line-clamp-2 flex-1 leading-snug">
                    {preview(b)}
                  </span>
                  <span
                    className="flex shrink-0 flex-col items-center gap-0.5 pt-0.5"
                    aria-hidden
                  >
                    {MODES.map((m) => (
                      <span
                        key={m}
                        className="size-1 rounded-full transition-opacity"
                        style={{
                          background: MODE_DOT_COLOR[m],
                          opacity: b.modeVisibility[m] ? 0.85 : 0.15,
                        }}
                      />
                    ))}
                  </span>
                </button>
              )
            })}
          </div>
        </TabsContent>

        <TabsContent value="history" className="flex-1 overflow-y-auto p-4 m-0 data-[state=inactive]:hidden flex flex-col gap-4">
          <CommitDialog onCommit={handleCommit} disabled={blocks.length === 0} />
          
          <div className="space-y-3">
            {!versions ? (
              <p className="text-xs text-muted-foreground">Loading history...</p>
            ) : versions.length === 0 ? (
              <p className="text-xs text-muted-foreground">No versions saved yet.</p>
            ) : (
              versions.map((v: {
                id: string;
                message?: string;
                is_auto?: boolean;
                created_at: string;
                author?: { display_name?: string } | { display_name?: string }[] | null
              }) => (
                <div key={v.id} className="rounded-md border border-border p-3 text-sm relative group">
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <p className="font-medium text-foreground line-clamp-2">
                      {v.message || "Unnamed version"}
                    </p>
                    {v.is_auto && (
                      <span className="shrink-0 text-[10px] bg-accent text-accent-foreground px-1.5 py-0.5 rounded">
                        Auto
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      {new Date(v.created_at).toLocaleDateString()} {new Date(v.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    <span>{(Array.isArray(v.author) ? v.author[0]?.display_name : v.author?.display_name) || "Unknown"}</span>
                  </div>
                  
                  <div className="mt-3 hidden group-hover:block">
                    <ConfirmDialog
                      trigger={
                        <button className="flex w-full items-center justify-center gap-1.5 rounded bg-muted/50 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground">
                          <RotateCcw className="size-3" />
                          Restore this version
                        </button>
                      }
                      title="Restore version?"
                      description="This will replace your current draft with the blocks from this version. A new commit will be created to preserve your history."
                      confirmLabel="Restore"
                      onConfirm={() => handleRestore(v.id)}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}
