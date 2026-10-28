/* eslint-disable @typescript-eslint/no-explicit-any */
"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import {
  Headphones,
  Bookmark,
  BookmarkCheck,
  Repeat2,
  Share2,
  Square,
  MessageCircle,
  BrainCircuit,
} from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Slider } from "@/components/ui/slider"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  savePiece,
  unsavePiece,
  listMyCollections,
  ensurePersonalCollection,
  repostPiece,
} from "@/actions/content"
import { Input } from "@/components/ui/input"
import { createCollection, consumeListeningCredit } from "@/actions/monetization"
import { canUseAISummary } from "@/actions/accessibility"
import { generateModeVariant } from "@/actions/ai"
import { ReportButton } from "./report-button"
import { CommentsSheet } from "./comments-sheet"

type ListenBlock = {
  type?: string
  semantic_role?: string | null
  content?: Record<string, unknown>
}

type Props = {
  pieceId: string
  authed: boolean
  articleRef: React.RefObject<HTMLElement | null>
  repostCreditsRequired: boolean
  onShare: () => void
  /** Optional structured blocks — enables tone-aware reading per semantic role. */
  blocks?: ListenBlock[]
  initialSaved: boolean
  viewerId?: string | null
  pieceAuthorId?: string | null
}

const BTN =
  "text-xs px-1.5 py-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent/60 inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"

// Per-role voice "tone" — rate (pace), pitch (intonation), trailing pause (ms)
const TONE: Record<string, { rate: number; pitch: number; pause: number }> = {
  heading: { rate: 0.92, pitch: 1.1, pause: 500 },
  thesis: { rate: 0.85, pitch: 1.0, pause: 600 },
  evidence: { rate: 1.0, pitch: 0.95, pause: 250 },
  counter: { rate: 0.96, pitch: 1.05, pause: 350 },
  question: { rate: 0.92, pitch: 1.15, pause: 400 },
  quote: { rate: 0.88, pitch: 0.92, pause: 450 },
  callout: { rate: 0.96, pitch: 1.05, pause: 350 },
  footnote: { rate: 1.1, pitch: 0.9, pause: 200 },
  citation: { rate: 1.05, pitch: 0.92, pause: 250 },
  exercise: { rate: 0.94, pitch: 1.05, pause: 400 },
  paragraph: { rate: 1.0, pitch: 1.0, pause: 250 },
}

// ... TONE and textOf ...
function textOf(c: Record<string, unknown> | undefined): string {
  if (!c) return ""
  if (typeof c.text === "string") return c.text
  if (typeof c.html === "string")
    return c.html
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  return ""
}

export function ReaderActions({
  pieceId,
  authed,
  articleRef,
  repostCreditsRequired,
  onShare,
  blocks,
  viewerId,
  pieceAuthorId,
  initialSaved,
}: Props) {
  const router = useRouter()
  const saveFn = savePiece
  const unsaveFn = unsavePiece
  const listCol = listMyCollections
  const ensurePersonal = ensurePersonalCollection
  const repostFn = repostPiece

  const [savedState, setSavedState] = useState(initialSaved)
  const saved = authed ? savedState : false
  const [saveOpen, setSaveOpen] = useState(false)
  const [collections, setCollections] = useState<
    Array<{ id: string; title: string; is_personal: boolean }>
  >([])
  const [pickColl, setPickColl] = useState<string>("personal")
  const [newCollectionName, setNewCollectionName] = useState("")

  const [repostOpen, setRepostOpen] = useState(false)
  const [addCredits, setAddCredits] = useState(true)
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)

  // ELI5 Summary
  const [eli5Open, setEli5Open] = useState(false)
  const [eli5Loading, setEli5Loading] = useState(false)
  const [eli5Result, setEli5Result] = useState("")

  // TTS
  const [speaking, setSpeaking] = useState(false)
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [selectedVoiceURI, setSelectedVoiceURI] = useState<string>("")
  const [playbackSpeed, setPlaybackSpeed] = useState([1])

  useEffect(() => {
    const loadVoices = () => {
      const v = window.speechSynthesis.getVoices()
      setVoices(v)
      if (v.length > 0 && !selectedVoiceURI) {
        // Prefer a good English voice if available
        const defaultVoice = v.find(voice => voice.lang.includes('en-') && voice.name.includes('Google')) || v[0]
        setSelectedVoiceURI(defaultVoice.voiceURI)
      }
    }
    if (typeof window !== "undefined" && window.speechSynthesis) {
      loadVoices()
      window.speechSynthesis.onvoiceschanged = loadVoices
    }
    return () => {
      if (typeof window !== "undefined" && window.speechSynthesis) {
        window.speechSynthesis.onvoiceschanged = null
      }
    }
  }, [selectedVoiceURI])

  // Comments
  const [commentsOpen, setCommentsOpen] = useState(false)

  useEffect(() => {
    // setSavedState(initialSaved)
  }, [initialSaved])

  useEffect(
    () => () => {
      if (typeof window !== "undefined" && window.speechSynthesis) {
        window.speechSynthesis.cancel()
      }
    },
    []
  )

  const requireAuth = () => {
    if (!authed) {
      router.push("/login")
      return false
    }
    return true
  }

  const toggleListen = async () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      toast.error("Listen isn't supported in this browser")
      return
    }
    if (speaking) {
      window.speechSynthesis.cancel()
      setSpeaking(false)
      return
    }

    if (viewerId !== pieceAuthorId) {
      setBusy(true)
      try {
        const res = await consumeListeningCredit()
        if (!res.success) {
          toast.error("Insufficient credits to listen. You need 1 credit.")
          setBusy(false)
          return
        }
        toast.success(`Used 1 listening credit. (${res.remainingCredits} remaining)`)
      } catch {
        toast.error("Failed to verify listening credits.")
        setBusy(false)
        return
      }
      setBusy(false)
    }

    // Build a queue of (text, tone, uid) segments. Prefer structured blocks (tone-aware);
    // fall back to flat DOM text if no blocks are provided.
    type Seg = {
      text: string
      tone: { rate: number; pitch: number; pause: number }
      uid?: string
    }
    const queue: Seg[] = []
    if (blocks && blocks.length) {
      for (const b of blocks) {
        const role = (b.semantic_role || b.type || "paragraph").toString()
        const tone = TONE[role] ?? TONE.paragraph
        const t = textOf(b.content).trim()
        if (t) queue.push({ text: t, tone, uid: (b as any).uid || (b as any).id })
      }
    }
    
    if (!queue.length) {
      const el = articleRef.current
      if (el) {
        const t = el.innerText.slice(0, 30000).trim()
        if (t) queue.push({ text: t, tone: TONE.paragraph })
      }
    }

    if (!queue.length) {
      toast.error("No readable text found on this page")
      return
    }
    setSpeaking(true)
    window.speechSynthesis.cancel()

    // clear any previous highlights
    document.querySelectorAll('.tts-highlight').forEach(el => el.classList.remove('tts-highlight', 'ring-2', 'ring-primary', 'bg-primary/5'))

    setTimeout(() => {
      let i = 0
      const next = () => {
        // clear previous block highlight
        document.querySelectorAll('.tts-highlight').forEach(el => el.classList.remove('tts-highlight', 'ring-2', 'ring-primary', 'bg-primary/5'))

        if (i >= queue.length) {
          setSpeaking(false)
          return
        }
        const seg = queue[i++]
        const u = new SpeechSynthesisUtterance(seg.text)
        
        u.rate = seg.tone.rate * playbackSpeed[0]
        u.pitch = seg.tone.pitch
        
        const voice = voices.find(v => v.voiceURI === selectedVoiceURI)
        if (voice) {
          u.voice = voice
        }

        if (seg.uid) {
          const el = document.getElementById(`block-${seg.uid}`)
          if (el) {
            el.classList.add('tts-highlight', 'ring-2', 'ring-primary', 'bg-primary/5')
            el.scrollIntoView({ behavior: 'smooth', block: 'center' })
          }
        }

        // Advanced Highlights: using onboundary to track word by word if possible.
        // It's hard to highlight specific text without wrapping spans, but we can at least
        // smoothly scroll and keep the block highlighted.
        u.onboundary = () => {
          // if (e.name === 'word') {
          //    In a more complex implementation, we'd wrap text in spans and use e.charIndex.
          //    For now, the block highlight is sufficient for MVP.
          // }
        }

        u.onend = () => window.setTimeout(next, seg.tone.pause)
        u.onerror = () => {
           document.querySelectorAll('.tts-highlight').forEach(el => el.classList.remove('tts-highlight', 'ring-2', 'ring-primary', 'bg-primary/5'))
           setSpeaking(false)
        }
        window.speechSynthesis.speak(u)
      }
      next()
    }, 50)
  }

  const openSave = async () => {
    if (!requireAuth()) return
    if (saved) {
      await unsaveFn({ data: { content_object_id: pieceId } })
      setSavedState(false)
      toast.success("Removed from saved")
      return
    }
    try {
      const cols = await listCol()
      setCollections(cols)
      setPickColl("personal")
      setSaveOpen(true)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  const doSave = async () => {
    setBusy(true)
    try {
      let collection_id: string | null = null
      if (pickColl !== "personal") collection_id = pickColl
      else {
        const { id } = await ensurePersonal()
        collection_id = id
      }
      await saveFn({ data: { content_object_id: pieceId, collection_id } })
      setSavedState(true)
      setSaveOpen(false)
      toast.success("Saved", {
        action: { label: "View list", onClick: () => router.push(`/collections/${collection_id}`) },
      })
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const createCollectionAndSave = async () => {
    setBusy(true)
    try {
      const { id: collection_id } = await createCollection({
        data: { title: newCollectionName.trim() || "Untitled Collection" },
      })
      await saveFn({ data: { content_object_id: pieceId, collection_id } })
      setSavedState(true)
      setSaveOpen(false)
      toast.success("Saved to new collection!", {
        action: { label: "View", onClick: () => router.push(`/collections/${collection_id}`) },
      })
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const openRepost = () => {
    if (!requireAuth()) return
    setAddCredits(true)
    setNote("")
    setRepostOpen(true)
  }

  const doRepost = async () => {
    setBusy(true)
    try {
      const r = await repostFn({
        data: {
          original_piece_id: pieceId,
          add_credits: repostCreditsRequired ? true : addCredits,
          note: note.trim() || undefined,
        },
      })
      setRepostOpen(false)
      toast.success(r.credited ? "Reposted with credit" : "Reposted")
      router.push(`/studio/drafts/${r.id}`)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const doEli5 = async () => {
    if (!requireAuth()) return
    setEli5Open(true)
    if (eli5Result) return // already generated

    setEli5Loading(true)
    try {
      const allowed = await canUseAISummary()
      if (!allowed) {
        toast.error("AI summaries need a Studio plan or accessibility access.")
        setEli5Open(false)
        return
      }

      let fullText = ""
      if (blocks && blocks.length) {
        fullText = blocks.map(b => textOf(b.content)).join(" ").trim()
      } else if (articleRef.current) {
        fullText = articleRef.current.innerText
      }

      if (!fullText) {
        toast.error("No content found to summarize.")
        setEli5Open(false)
        return
      }

      // Limit text length to prevent massive token usage
      const sourceText = fullText.slice(0, 15000)

      const res = await generateModeVariant({
        data: {
          mode: "eli5",
          source: sourceText
        }
      })
      setEli5Result(res.text)
    } catch (e) {
      toast.error((e as Error).message)
      setEli5Open(false)
    } finally {
      setEli5Loading(false)
    }
  }

  return (
    <>
      <div className="flex items-center">
        <button
          onClick={toggleListen}
          aria-label={speaking ? "Stop listening" : "Listen to this piece"}
          title={speaking ? "Stop listening" : "Listen to this piece"}
          className={BTN + " rounded-r-none pr-1.5"}
        >
          {speaking ? (
            <Square className="size-3.5" />
          ) : (
            <Headphones className="size-3.5" />
          )}
          {speaking ? "Stop" : "Listen"}
        </button>
        <Popover>
          <PopoverTrigger asChild>
            <button className={BTN + " rounded-l-none pl-1.5 border-l border-border/50"} title="Listen Settings">
              <span className="text-[10px] opacity-70">▼</span>
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-64 p-4 space-y-4" side="top" align="start">
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground uppercase tracking-wider">Voice</Label>
              <Select value={selectedVoiceURI} onValueChange={setSelectedVoiceURI}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Select voice" />
                </SelectTrigger>
                <SelectContent>
                  {voices.map(v => (
                    <SelectItem key={v.voiceURI} value={v.voiceURI} className="text-xs">
                      {v.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <Label className="text-xs text-muted-foreground uppercase tracking-wider">Speed</Label>
                <span className="text-xs font-mono">{playbackSpeed[0]}x</span>
              </div>
              <Slider 
                min={0.5} 
                max={4.5} 
                step={0.25} 
                value={playbackSpeed} 
                onValueChange={setPlaybackSpeed} 
                className="pt-2"
              />
            </div>
          </PopoverContent>
        </Popover>
      </div>
      <button
        onClick={openSave}
        aria-label={saved ? "Remove from saved" : "Save"}
        title={saved ? "Remove from saved" : "Save to reading list"}
        className={BTN}
      >
        {saved ? (
          <BookmarkCheck className="size-3.5 text-primary" />
        ) : (
          <Bookmark className="size-3.5" />
        )}
        {saved ? "Saved" : "Save"}
      </button>
      <button
        onClick={() => setCommentsOpen(true)}
        aria-label="Responses"
        title="View responses"
        className={BTN}
      >
        <MessageCircle className="size-3.5" /> Responses
      </button>
      <button onClick={doEli5} aria-label="Explain Like I'm 5" title="Generate simple summary" className={BTN}>
        <BrainCircuit className="size-3.5" /> ELI5
      </button>
      <button onClick={openRepost} aria-label="Repost" title="Repost this piece to your profile" className={BTN}>
        <Repeat2 className="size-3.5" /> Repost
      </button>
      <button onClick={onShare} aria-label="Share this piece" title="Copy link to share" className={BTN}>
        <Share2 className="size-3.5" /> Share
      </button>
      <ReportButton pieceId={pieceId} authed={authed} className="hidden sm:inline-flex" />

      {/* Save-to-collection dialog */}
      <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Save to reading list</DialogTitle>
            <DialogDescription>
              Pick where this piece should land.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Label>Collection</Label>
            <Select value={pickColl} onValueChange={setPickColl}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="personal">My Saved (private)</SelectItem>
                {collections
                  .filter((c) => !c.is_personal)
                  .map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.title}
                    </SelectItem>
                  ))}
                <SelectItem value="new">+ Create New Collection</SelectItem>
              </SelectContent>
            </Select>
            {pickColl === "new" && (
              <div>
                <Label htmlFor="newCollection">Collection Name</Label>
                <Input
                  id="newCollection"
                  value={newCollectionName}
                  onChange={(e) => setNewCollectionName(e.target.value)}
                  placeholder="e.g. Favorite Pieces"
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setSaveOpen(false)}>
              Cancel
            </Button>
            {pickColl !== "new" ? (
              <Button onClick={doSave} disabled={busy}>
                {busy ? "Saving…" : "Save"}
              </Button>
            ) : (
              <Button onClick={createCollectionAndSave} disabled={busy}>
                {busy ? "Creating and saving…" : "Create and save"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Repost dialog */}
      <Dialog open={repostOpen} onOpenChange={setRepostOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Repost this piece</DialogTitle>
            <DialogDescription>
              {repostCreditsRequired
                ? "The author requires credit on reposts — a credit block will be added automatically."
                : "Add an optional note. You decide whether to credit the original author."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {!repostCreditsRequired && (
              <div className="flex items-center justify-between">
                <Label htmlFor="credits">Credit the original author</Label>
                <Switch
                  id="credits"
                  checked={addCredits}
                  onCheckedChange={setAddCredits}
                />
              </div>
            )}
            <div>
              <Label htmlFor="note">Your note (optional)</Label>
              <Textarea
                id="note"
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Why are you sharing this?"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRepostOpen(false)}>
              Cancel
            </Button>
            <Button onClick={doRepost} disabled={busy}>
              {busy ? "Reposting…" : "Repost as draft"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ELI5 Dialog */}
      <Dialog open={eli5Open} onOpenChange={setEli5Open}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Explain Like I&apos;m 5</DialogTitle>
            <DialogDescription>
              A simple, jargon-free summary of this piece.
            </DialogDescription>
          </DialogHeader>
          <div className="p-4 bg-muted/30 rounded-md border text-sm leading-relaxed">
            {eli5Loading ? (
              <span className="animate-pulse">Synthesizing...</span>
            ) : (
              eli5Result || "No summary available."
            )}
          </div>
          <DialogFooter>
            <Button onClick={() => setEli5Open(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <CommentsSheet
        pieceId={pieceId}
        open={commentsOpen}
        onOpenChange={setCommentsOpen}
        authed={authed}
        viewerId={viewerId}
        pieceAuthorId={pieceAuthorId}
      />
    </>
  )
}
