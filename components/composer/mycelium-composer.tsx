"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { OutlinePane } from "./outline-pane"
import { SlashMenu } from "./slash-menu"
import { ComposerHeader } from "./composer-header"
import { CanvasArea } from "./canvas-area"
import { InspectorAside } from "./inspector-aside"
import { EmbeddedRepost } from "@/components/reader/embedded-repost"
import { MetaDialog } from "./meta-dialog"
import { ScheduleDialog } from "./schedule-dialog"
import {
  makeBlock,
  decodeBlock,
  encodeBlock,
  type BlockDraft,
  type ReadingMode,
  type BlockKind,
} from "./types"
import {
  getMyPiece,
  updatePiece,
  saveBlocks,
  deletePiece,
  createPieceVersion,
} from "@/actions/content"
import { generateModeVariant, suggestPieceMeta } from "@/actions/ai"
import { get, set, del } from "idb-keyval"
import { getMyProfile } from "@/actions/content"
import { usePiecePresence } from "@/hooks/use-piece-presence"
import { usePieceSync } from "@/hooks/use-piece-sync"

interface Props {
  pieceId: string
}

const AUTOSAVE_MS = 3000

export function MyceliumComposer({ pieceId }: Props) {
  const router = useRouter()
  const getFn = getMyPiece
  const updateFn = updatePiece
  const saveBlocksFn = saveBlocks
  const deleteFn = deletePiece
  const aiVariantFn = generateModeVariant
  const aiMetaFn = suggestPieceMeta
  const createVersionFn = createPieceVersion

  const q = useQuery({
    queryKey: ["my-piece", pieceId],
    queryFn: () => getFn({ data: { id: pieceId } }),
  })

  const getProfileFn = getMyProfile
  const profileQuery = useQuery({
    queryKey: ["my-profile"],
    queryFn: () => getProfileFn(),
  })
  const currentUser = profileQuery.data
    ? {
        id: profileQuery.data.id,
        handle: profileQuery.data.handle,
        avatar_url: profileQuery.data.avatar_url || undefined,
      }
    : { id: "", handle: "" }

  const status = q.data?.piece.status ?? "draft"
  const slug = q.data?.piece.slug ?? ""

  const [title, setTitle] = useState("")
  const [summary, setSummary] = useState("")
  const [thesis, setThesis] = useState("")
  const [tags, setTags] = useState("")
  const [tipsEnabled, setTipsEnabled] = useState(true)
  const [sponsorshipEnabled, setSponsorshipEnabled] = useState(false)
  const [repostCreditsRequired, setRepostCreditsRequired] = useState(true)
  const [isNsfw, setIsNsfw] = useState(false)
  const [coverImageUrl, setCoverImageUrl] = useState<string | null>(null)
  const [blocks, setBlocks] = useState<BlockDraft[]>([])
  const [activeUid, setActiveUid] = useState<string | null>(null)
  const [previewMode, setPreviewMode] = useState<ReadingMode | null>(null)
  const [aiMetaBusy, setAiMetaBusy] = useState(false)
  const [aiBlockBusy, setAiBlockBusy] = useState(false)
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [savedAgo, setSavedAgo] = useState("—")
  const [saving, setSaving] = useState(false)
  const [showMeta, setShowMeta] = useState(false)
  const [diffingUid, setDiffingUid] = useState<string | null>(null)
  const [diffingMode, setDiffingMode] = useState<ReadingMode | null>(null)
  const [showSchedule, setShowSchedule] = useState(false)
  const [readerPreview, setReaderPreview] = useState(false)
  const [heatmapEnabled, setHeatmapEnabled] = useState(false)
  const [outlineCollapsed, setOutlineCollapsed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false
    return window.localStorage.getItem("composer:outline-collapsed") === "1"
  })
  const [inspectorCollapsed, setInspectorCollapsed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false
    return window.localStorage.getItem("composer:inspector-collapsed") === "1"
  })
  const [inspectorTab, setInspectorTab] = useState<"inspector" | "archive">(
    "inspector"
  )

  const { presences, updateActiveBlock } = usePiecePresence(
    pieceId,
    currentUser
  )

  const handleBlocksUpdated = useCallback(
    (newBlocks: Record<string, unknown>[]) => {
      // Simple async sync: update if not currently saving our own changes
      // A robust version would use CRDTs to merge
      setBlocks(() => {
        // if we have local unsaved changes, skip remote overwrite to avoid data loss
        // or we just take the remote payload since it's the source of truth
        return newBlocks.map((b) =>
          decodeBlock(
            b as unknown as {
              id: string
              type: string
              content: unknown
              semantic_role: string | null
              mode_visibility: unknown
              monetization_eligible: boolean
            }
          )
        )
      })
    },
    []
  )
  usePieceSync(pieceId, handleBlocksUpdated)

  useEffect(() => {
    window.localStorage.setItem(
      "composer:outline-collapsed",
      outlineCollapsed ? "1" : "0"
    )
  }, [outlineCollapsed])

  const [isOnline, setIsOnline] = useState(true)
  useEffect(() => {
    const t = setTimeout(() => {
      if (!navigator.onLine) setIsOnline(false)
    }, 0)
    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)
    window.addEventListener("online", handleOnline)
    window.addEventListener("offline", handleOffline)
    return () => {
      clearTimeout(t)
      window.removeEventListener("online", handleOnline)
      window.removeEventListener("offline", handleOffline)
    }
  }, [])

  useEffect(() => {
    window.localStorage.setItem(
      "composer:inspector-collapsed",
      inspectorCollapsed ? "1" : "0"
    )
  }, [inspectorCollapsed])

  // slash menu
  const [slash, setSlash] = useState<{
    uid: string
    anchor: { x: number; y: number }
    query: string
  } | null>(null)

  // dirty tracking
  const lastSerialized = useRef<string>("")
  const blocksDirty = useRef(false)
  const metaDirty = useRef(false)

  // Load from server — only once per pieceId, so a refetch after autosave
  // doesn't overwrite locally edited blocks (which caused phantom duplicates).
  const loadedFor = useRef<string | null>(null)
  useEffect(() => {
    if (!q.data?.piece) return
    if (loadedFor.current === pieceId) return
    loadedFor.current = pieceId

    const piece = q.data.piece
    const dataBlocks = q.data.blocks

    get(`draft_blocks_${pieceId}`).then((localBlocks) => {
      if (localBlocks && Array.isArray(localBlocks)) {
        toast.info("Restored unsynced offline draft")
        const loaded = localBlocks.map((b) => decodeBlock(b))
        setBlocks(loaded)
        setActiveUid(loaded[0]?.uid ?? null)

        setTitle(piece.title)
        setSummary(piece.summary ?? "")
        setThesis(piece.canonical_thesis ?? "")
        setTags((piece.tags ?? []).join(", "))
        setTipsEnabled(piece.tips_enabled ?? true)
        setSponsorshipEnabled(piece.sponsorship_enabled ?? false)
        setRepostCreditsRequired(piece.repost_credits_required ?? true)
        setIsNsfw(piece.is_nsfw ?? false)
        setCoverImageUrl(piece.cover_image_url ?? null)

        blocksDirty.current = true
        return
      }

      setTitle(piece.title)
      setSummary(piece.summary ?? "")
      setThesis(piece.canonical_thesis ?? "")
      setTags((piece.tags ?? []).join(", "))
      setTipsEnabled(piece.tips_enabled ?? true)
      setSponsorshipEnabled(piece.sponsorship_enabled ?? false)
      setRepostCreditsRequired(piece.repost_credits_required ?? true)
      setIsNsfw(piece.is_nsfw ?? false)
      setCoverImageUrl(piece.cover_image_url ?? null)
      const loaded = dataBlocks.map((b: Parameters<typeof decodeBlock>[0]) =>
        decodeBlock(b)
      )
      setBlocks(loaded)
      setActiveUid(loaded[0]?.uid ?? null)
      lastSerialized.current = JSON.stringify(loaded.map(encodeBlock))
      blocksDirty.current = false
      metaDirty.current = false
      setSavedAt(Date.now())
    })
  }, [q.data, pieceId])

  // ---------- mutations ----------
  const updateBlock = useCallback(
    (uid: string, patch: Partial<BlockDraft>) => {
      setBlocks((bs) => bs.map((b) => (b.uid === uid ? { ...b, ...patch } : b)))
      blocksDirty.current = true
    },
    [setBlocks]
  )

  const updateBlockContent = useCallback(
    (uid: string, patch: Partial<BlockDraft["content"]>) => {
      setBlocks((bs) =>
        bs.map((b) =>
          b.uid === uid ? { ...b, content: { ...b.content, ...patch } } : b
        )
      )
      blocksDirty.current = true
    },
    [setBlocks]
  )

  const insertBlock = useCallback(
    (afterUid: string | null, kind: BlockKind) => {
      setBlocks((bs) => {
        const nb = makeBlock(kind)
        if (!afterUid) return [...bs, nb]
        const i = bs.findIndex((b) => b.uid === afterUid)
        const copy = [...bs]
        copy.splice(i + 1, 0, nb)
        setActiveUid(nb.uid)
        return copy
      })
      blocksDirty.current = true
    },
    [setBlocks]
  )

  /** Insert a fully-formed block (e.g. from the Retrieval Assistant) after the active block. */
  const insertReadyBlock = useCallback(
    (nb: BlockDraft) => {
      setBlocks((bs) => {
        const i = activeUid ? bs.findIndex((b) => b.uid === activeUid) : -1
        const copy = [...bs]
        if (i < 0) copy.push(nb)
        else copy.splice(i + 1, 0, nb)
        return copy
      })
      setActiveUid(nb.uid)
      blocksDirty.current = true
      toast.success("Inserted from archive")
    },
    [activeUid, setBlocks]
  )

  const moveBlock = useCallback(
    (uid: string, dir: -1 | 1) => {
      setBlocks((bs) => {
        const i = bs.findIndex((b) => b.uid === uid)
        const j = i + dir
        if (i < 0 || j < 0 || j >= bs.length) return bs
        const copy = [...bs]
        ;[copy[i], copy[j]] = [copy[j], copy[i]]
        return copy
      })
      blocksDirty.current = true
    },
    [setBlocks]
  )

  const removeBlock = useCallback(
    (uid: string) => {
      setBlocks((bs) => bs.filter((b) => b.uid !== uid))
      blocksDirty.current = true
    },
    [setBlocks]
  )

  const reorderTo = useCallback(
    (sourceUid: string, targetUid: string) => {
      setBlocks((bs) => {
        const si = bs.findIndex((b) => b.uid === sourceUid)
        const ti = bs.findIndex((b) => b.uid === targetUid)
        if (si < 0 || ti < 0 || si === ti) return bs
        const copy = [...bs]
        const [moved] = copy.splice(si, 1)
        copy.splice(ti, 0, moved)
        return copy
      })
      blocksDirty.current = true
    },
    [setBlocks]
  )

  // ---------- autosave ----------
  const saveChain = useRef<Promise<void>>(Promise.resolve())

  // Immediate local backup on keystrokes to prevent data loss
  useEffect(() => {
    if (!blocksDirty.current || blocks.length === 0) return
    const payload = blocks.map(encodeBlock)
    set(`draft_blocks_${pieceId}`, payload).catch(() => {})
  }, [blocks, pieceId])

  const flushBlocks = useCallback(async () => {
    if (!blocksDirty.current) return
    const payload = blocks.map(encodeBlock)
    const ser = JSON.stringify(payload)
    if (ser === lastSerialized.current) {
      blocksDirty.current = false
      return
    }

    if (!navigator.onLine) {
      setSavedAt(Date.now())
      return // Needs server sync eventually, blocksDirty remains true
    }

    blocksDirty.current = false // optimistic
    setSaving(true)
    const run = saveChain.current.then(async () => {
      try {
        await saveBlocksFn({
          data: { content_object_id: pieceId, blocks: payload },
        })
        lastSerialized.current = ser
        setSavedAt(Date.now())
        await del(`draft_blocks_${pieceId}`).catch(() => {})
      } catch (e) {
        blocksDirty.current = true // revert
        toast.error((e as Error).message)
      }
    })
    saveChain.current = run.finally(() => setSaving(false))
    await saveChain.current
  }, [blocks, pieceId, saveBlocksFn])

  // debounced server sync
  useEffect(() => {
    if (!q.data?.piece) return
    const t = setTimeout(() => {
      if (blocksDirty.current) void flushBlocks()
    }, AUTOSAVE_MS)
    return () => clearTimeout(t)
  }, [blocks, flushBlocks, q.data])

  // auto-commit every 10 minutes
  useEffect(() => {
    if (!q.data?.piece || blocks.length === 0) return
    let lastCommittedSer = lastSerialized.current
    const t = setInterval(async () => {
      const currentSer = JSON.stringify(blocks.map(encodeBlock))
      if (currentSer !== lastCommittedSer) {
        try {
          await createVersionFn({
            data: {
              piece_id: pieceId,
              message: "Auto-save",
              is_auto: true,
              blocks_snapshot: JSON.parse(currentSer),
            }
          })
          lastCommittedSer = currentSer
        } catch (e) {
          console.error("Auto-commit failed", e)
        }
      }
    }, 10 * 60 * 1000) // 10 minutes
    return () => clearInterval(t)
  }, [blocks, pieceId, q.data, createVersionFn])

  const flushMeta = useCallback(
    async (extra: Record<string, unknown> = {}) => {
      if (!metaDirty.current && Object.keys(extra).length === 0) return
      setSaving(true)
      try {
        await updateFn({
          data: {
            id: pieceId,
            title: title.trim() || "Untitled",
            summary: summary || null,
            canonical_thesis: thesis || null,
            tags: tags
              .split(",")
              .map((t: string) => t.trim())
              .filter(Boolean),
            tips_enabled: tipsEnabled,
            sponsorship_enabled: sponsorshipEnabled,
            repost_credits_required: repostCreditsRequired,
            is_nsfw: isNsfw,
            cover_image_url: coverImageUrl,
            ...extra,
          },
        })
        metaDirty.current = false
        setSavedAt(Date.now())
      } catch (e) {
        toast.error((e as Error).message)
      } finally {
        setSaving(false)
      }
    },
    [
      pieceId,
      title,
      summary,
      thesis,
      tags,
      tipsEnabled,
      sponsorshipEnabled,
      repostCreditsRequired,
      isNsfw,
      coverImageUrl,
      updateFn,
    ]
  )

  const prevOnline = useRef(isOnline)
  useEffect(() => {
    if (isOnline && !prevOnline.current) {
      if (blocksDirty.current) void flushBlocks()
      if (metaDirty.current) void flushMeta()
    }
    prevOnline.current = isOnline
  }, [isOnline, flushBlocks, flushMeta])

  const isLoaded = !!q.data?.piece
  useEffect(() => {
    if (!isLoaded) return
    metaDirty.current = true
    const t = setTimeout(() => {
      void flushMeta()
    }, AUTOSAVE_MS)
    return () => clearTimeout(t)
  }, [
    title,
    summary,
    thesis,
    tags,
    tipsEnabled,
    sponsorshipEnabled,
    repostCreditsRequired,
    isNsfw,
    flushMeta,
    isLoaded,
  ])

  // flush on unmount
  useEffect(
    () => () => {
      void flushBlocks()
      void flushMeta()
    },
    [flushBlocks, flushMeta]
  )

  const togglePublish = useCallback(async () => {
    await flushBlocks()
    await flushMeta({ status: status === "published" ? "draft" : "published" })
    toast.success(status === "published" ? "Unpublished" : "Published")
  }, [flushBlocks, flushMeta, status])

  // keyboard shortcut: Cmd/Ctrl+S (save), Cmd/Ctrl+Enter (publish/unpublish)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault()
        void flushBlocks()
        void flushMeta()
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault()
        void togglePublish()
      }
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [flushBlocks, flushMeta, togglePublish])

  // ---------- AI ----------
  const generateVariant = useCallback(
    async (uid: string, mode: ReadingMode) => {
      const b = blocks.find((x) => x.uid === uid)
      if (!b) return
      const src = (b.content.html || b.content.text || "")
        .replace(/<[^>]+>/g, " ")
        .trim()
      if (!src) {
        toast.error("Block is empty")
        return
      }
      setAiBlockBusy(true)
      try {
        const { text } = await aiVariantFn({
          data: { mode, source: src, blockType: b.kind },
        })
        updateBlockContent(uid, {
          aiVariants: {
            ...(b.content.aiVariants ?? {}),
            [mode]: { text, html: `<p>${text.replace(/\n/g, "<br/>")}</p>` },
          },
        })
        toast.success(`Generated ${mode} variant`)
      } catch (e) {
        toast.error((e as Error).message)
      } finally {
        setAiBlockBusy(false)
      }
    },
    [blocks, aiVariantFn, updateBlockContent]
  )

  const reviewVariant = useCallback(
    (uid: string, mode: ReadingMode) => {
      setDiffingUid(uid)
      setDiffingMode(mode)
      setActiveUid(uid)
      updateActiveBlock(uid)
    },
    [updateActiveBlock]
  )

  const acceptDiff = useCallback(() => {
    if (!diffingUid || !diffingMode) return
    const b = blocks.find((x) => x.uid === diffingUid)
    if (!b) return
    const v = b.content.aiVariants?.[diffingMode]
    if (v) {
      updateBlockContent(diffingUid, {
        text: v.text,
        html: v.html || `<p>${v.text}</p>`,
      })
      toast.success(`Accepted ${diffingMode} variant`)
    }
    setDiffingUid(null)
    setDiffingMode(null)
  }, [blocks, diffingUid, diffingMode, updateBlockContent])

  const discardDiff = useCallback(() => {
    setDiffingUid(null)
    setDiffingMode(null)
  }, [])

  const suggestMeta = useCallback(async () => {
    const blocksText = blocks
      .map((b) =>
        b.content.html
          ? b.content.html.replace(/<[^>]+>/g, " ")
          : b.content.text
      )
      .join("\n\n")
      .trim()
    if (!blocksText) {
      toast.error("Add content first")
      return
    }
    setAiMetaBusy(true)
    try {
      const { summary: s, thesis: t, tags: tg } = await aiMetaFn({
        data: { title, blocksText },
      })
      if (s) setSummary(s)
      if (t) setThesis(t)
      if (tg) setTags(tg)
      toast.success("Suggested — review & autosave will commit")
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setAiMetaBusy(false)
    }
  }, [blocks, title, aiMetaFn])

  // ---------- slash menu ----------
  const handleSlashTrigger = (
    uid: string,
    rect: DOMRect,
    query: string = ""
  ) => {
    setSlash({ uid, anchor: { x: rect.left, y: rect.bottom }, query })
  }
  const handleSlashSelect = (kind: BlockKind) => {
    if (!slash) return
    const b = blocks.find((x) => x.uid === slash.uid)
    if (!b) {
      setSlash(null)
      return
    }

    // Strip the trailing "/" from the triggering block
    const strippedText = (b.content.text || "").replace(/\/\s*$/, "")
    const strippedHtml = (b.content.html || "")
      .replace(/\/(<\/[a-z0-9]+>)?$/i, "$1")
      .replace(/\/$/, "")
    const plain = strippedHtml.replace(/<[^>]+>/g, "").trim()
    const isEmpty = !strippedText.trim() && !plain

    if (isEmpty) {
      // Convert this block to the chosen kind in place
      const fresh = makeBlock(kind)
      updateBlock(slash.uid, {
        kind,
        semanticRole: fresh.semanticRole,
        monetizationEligible: fresh.monetizationEligible,
        content: { ...b.content, text: "", html: "" },
      })
      setActiveUid(slash.uid)
    } else {
      updateBlockContent(slash.uid, { text: strippedText, html: strippedHtml })
      insertBlock(slash.uid, kind)
    }
    setSlash(null)
  }

  useEffect(() => {
    if (!savedAt) return
    const update = () => {
      const s = Math.round((Date.now() - savedAt) / 1000)
      if (s < 5) setSavedAgo("just now")
      else if (s < 60) setSavedAgo(`${s}s ago`)
      else if (s < 3600) setSavedAgo(`${Math.round(s / 60)}m ago`)
      else setSavedAgo(new Date(savedAt).toLocaleTimeString())
    }
    update()
    const t = setInterval(update, 5000)
    return () => clearInterval(t)
  }, [savedAt])

  const onDelete = async () => {
    await deleteFn({ data: { id: pieceId } })
    toast.success("Piece deleted")
    router.push("/studio/drafts")
  }

  // Scroll to active
  const scrollTo = (uid: string) => {
    setActiveUid(uid)
    document
      .querySelector(`[data-block-uid="${uid}"]`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" })
  }

  const handleScheduleClear = useCallback(async () => {
    await flushMeta({ status: "draft", scheduled_for: null })
  }, [flushMeta])

  const handleScheduleSubmit = useCallback(
    async (when: Date) => {
      await flushBlocks()
      await flushMeta({
        status: "scheduled",
        scheduled_for: when.toISOString(),
      })
    },
    [flushBlocks, flushMeta]
  )

  if (q.isLoading)
    return <div className="p-8 text-muted-foreground">Loading composer…</div>
  if (!q.data?.piece)
    return <div className="p-8 text-muted-foreground">Piece not found.</div>

  const active = blocks.find((b) => b.uid === activeUid) ?? null

  return (
    <div className="flex h-screen flex-col bg-background">
      <ComposerHeader
        status={status}
        slug={slug}
        saving={saving}
        savedAgo={savedAgo}
        previewMode={previewMode}
        setPreviewMode={setPreviewMode}
        readerPreview={readerPreview}
        setReaderPreview={setReaderPreview}
        heatmapEnabled={heatmapEnabled}
        setHeatmapEnabled={setHeatmapEnabled}
        setShowMeta={setShowMeta}
        setShowSchedule={setShowSchedule}
        setInspectorCollapsed={setInspectorCollapsed}
        setInspectorTab={setInspectorTab}
        onSave={() => {
          void flushBlocks()
          void flushMeta()
        }}
        onPublish={togglePublish}
        onDelete={onDelete}
        titleText={q.data.piece.title || "delete"}
        pieceId={pieceId}
        authorHandle={currentUser?.handle ?? ""}
      />

      {/* Body: three panes */}
      <div className="flex min-h-0 flex-1 relative overflow-hidden">
        {/* Mobile Backdrop for Sidebars */}
        {(!outlineCollapsed || !inspectorCollapsed) && (
          <div 
            className="absolute inset-0 z-10 bg-background/50 backdrop-blur-sm lg:hidden"
            onClick={() => {
              if (!outlineCollapsed) setOutlineCollapsed(true);
              if (!inspectorCollapsed) setInspectorCollapsed(true);
            }}
          />
        )}

        {/* Outline */}
        <aside 
          className={`z-20 transition-all duration-300 ease-in-out bg-background hairline-r shrink-0 overflow-hidden ${
            outlineCollapsed 
              ? "w-8 relative" 
              : "absolute inset-y-0 left-0 w-70 shadow-2xl lg:shadow-none lg:static lg:w-65"
          }`}
        >
          {outlineCollapsed ? (
            <button
              onClick={() => setOutlineCollapsed(false)}
              className="absolute inset-0 flex items-start justify-center pt-4 text-[10px] tracking-[0.2em] text-muted-foreground uppercase transition-colors hover:bg-accent/50 hover:text-foreground"
              title="Expand outline"
            >
              <span className="rotate-180 [writing-mode:vertical-rl]">
                « outline & history
              </span>
            </button>
          ) : (
            <div className="h-full w-full overflow-y-auto">
              <OutlinePane
                pieceId={pieceId}
                blocks={blocks}
                activeUid={activeUid}
                onJump={scrollTo}
                onRestore={(snapshot) => handleBlocksUpdated(snapshot)}
                onCollapse={() => setOutlineCollapsed(true)}
              />
            </div>
          )}
        </aside>

        {/* Canvas & Overlay Wrapper */}
        <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
          <CanvasArea
            title={title}
            setTitle={setTitle}
            coverImageUrl={coverImageUrl}
            setCoverImageUrl={(url) => {
              setCoverImageUrl(url)
              metaDirty.current = true
            }}
            summary={summary}
            readerPreview={readerPreview}
            previewMode={previewMode}
            heatmapEnabled={heatmapEnabled}
            diffingUid={diffingUid}
            diffingMode={diffingMode}
            blocks={blocks}
            activeUid={activeUid}
            setActiveUid={setActiveUid}
            presences={presences}
            generateVariant={generateVariant}
            acceptDiff={acceptDiff}
            discardDiff={discardDiff}
            updateBlock={updateBlock}
            updateBlockContent={updateBlockContent}
            insertBlock={insertBlock}
            moveBlock={moveBlock}
            removeBlock={removeBlock}
            reorderTo={reorderTo}
            handleSlashTrigger={handleSlashTrigger}
            repostFooter={
              q.data?.originalPiece && q.data?.originalBlocks ? (
                <div className="rounded-xl border border-border/50 bg-muted/20 shadow-sm">
                  <EmbeddedRepost
                    piece={q.data.originalPiece}
                    author={q.data.originalAuthor ?? null}
                    blocks={q.data.originalBlocks}
                  />
                </div>
              ) : undefined
            }
          />
        </div>

        {/* Inspector */}
        <aside 
          className={`z-20 transition-all duration-300 ease-in-out bg-background hairline-l shrink-0 overflow-hidden ${
            inspectorCollapsed 
              ? "w-8 relative" 
              : "absolute inset-y-0 right-0 w-[320px] shadow-2xl lg:shadow-none lg:static"
          }`}
        >
          {inspectorCollapsed ? (
            <button
              onClick={() => setInspectorCollapsed(false)}
              className="absolute inset-0 flex items-start justify-center pt-4 text-[10px] tracking-[0.2em] text-muted-foreground uppercase transition-colors hover:bg-accent/50 hover:text-foreground"
              title="Expand inspector"
            >
              <span className="rotate-180 [writing-mode:vertical-rl]">
                « inspector & archive
              </span>
            </button>
          ) : (
            <div className="h-full w-full overflow-y-auto">
              <InspectorAside
              pieceId={pieceId}
              inspectorTab={inspectorTab}
              setInspectorTab={setInspectorTab}
              setInspectorCollapsed={setInspectorCollapsed}
              active={active}
              updateBlock={updateBlock}
              generateVariant={generateVariant}
              aiBlockBusy={aiBlockBusy}
              reviewVariant={reviewVariant}
              insertReadyBlock={insertReadyBlock}
            />
          </div>
          )}
        </aside>
      </div>

      {/* Slash menu */}
      {slash && (
        <SlashMenu
          anchor={slash.anchor}
          query={slash.query}
          onSelect={handleSlashSelect}
          onClose={() => setSlash(null)}
        />
      )}

      {/* Meta dialog */}
      <MetaDialog
        pieceId={pieceId}
        open={showMeta}
        onOpenChange={setShowMeta}
        summary={summary}
        setSummary={setSummary}
        thesis={thesis}
        setThesis={setThesis}
        tags={tags}
        setTags={setTags}
        tipsEnabled={tipsEnabled}
        setTipsEnabled={setTipsEnabled}
        sponsorshipEnabled={sponsorshipEnabled}
        setSponsorshipEnabled={setSponsorshipEnabled}
        repostCreditsRequired={repostCreditsRequired}
        setRepostCreditsRequired={setRepostCreditsRequired}
        isNsfw={isNsfw}
        setIsNsfw={setIsNsfw}
        onSuggestMeta={suggestMeta}
        aiMetaBusy={aiMetaBusy}
      />

      {/* Schedule dialog */}
      <ScheduleDialog
        open={showSchedule}
        onOpenChange={setShowSchedule}
        status={status}
        scheduledFor={q.data.piece.scheduled_for}
        onSchedule={handleScheduleSubmit}
        onClear={handleScheduleClear}
      />
    </div>
  )
}
