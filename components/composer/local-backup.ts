// A copy of unsaved work kept in this browser, for the moments a server save
// can't be waited for: closing the tab, a phone killing the page, being offline.
// Written only while something is unsent and removed once the server has it.
import { decodeBlock, encodeBlock, type BlockDraft } from "@/lib/types/composer"
import { piecePriceProblem } from "@/lib/piece-price"

export interface PieceMeta {
  title: string
  summary: string
  thesis: string
  tags: string
  tipsEnabled: boolean
  sponsorshipEnabled: boolean
  repostCreditsRequired: boolean
  isNsfw: boolean
  isAiGenerated: boolean
  proseOnly: boolean
  curatorShare: boolean
  /** Rupees as typed; "" = not for sale. */
  price: string
  allowInlineComments: boolean
  /** Whole piece readable only by the author's members. */
  membersOnly: boolean
  coverImageUrl: string | null
}

export const DEFAULT_META: PieceMeta = {
  title: "",
  summary: "",
  thesis: "",
  tags: "",
  tipsEnabled: true,
  sponsorshipEnabled: false,
  repostCreditsRequired: true,
  isNsfw: false,
  isAiGenerated: false,
  proseOnly: false,
  curatorShare: false,
  price: "",
  allowInlineComments: true,
  membersOnly: false,
  coverImageUrl: null,
}

/** The columns updatePiece takes. A price that can't be saved is left out, so
 *  it never blocks everything else; the field says what is wrong with it. */
export function metaToUpdate(m: PieceMeta) {
  return {
    title: m.title.trim() || "Untitled",
    summary: m.summary || null,
    canonical_thesis: m.thesis || null,
    tags: m.tags.split(",").map((t) => t.trim()).filter(Boolean),
    tips_enabled: m.tipsEnabled,
    sponsorship_enabled: m.sponsorshipEnabled,
    repost_credits_required: m.repostCreditsRequired,
    is_nsfw: m.isNsfw,
    is_ai_generated: m.isAiGenerated,
    prose_only: m.proseOnly,
    curator_share_enabled: m.curatorShare,
    ...(piecePriceProblem(m.price)
      ? {}
      : { price_paise: Math.round(Number(m.price) * 100) || null }),
    allow_inline_comments: m.allowInlineComments,
    cover_image_url: m.coverImageUrl,
  }
}

type PieceRow = {
  title: string
  summary?: string | null
  canonical_thesis?: string | null
  tags?: string[] | null
  tips_enabled?: boolean | null
  sponsorship_enabled?: boolean | null
  repost_credits_required?: boolean | null
  is_nsfw?: boolean | null
  is_ai_generated?: boolean | null
  prose_only?: boolean | null
  curator_share_enabled?: boolean | null
  price_paise?: number | null
  allow_inline_comments?: boolean | null
  visibility?: string | null
  cover_image_url?: string | null
}

export function metaFromPiece(p: PieceRow): PieceMeta {
  return {
    title: p.title,
    summary: p.summary ?? "",
    thesis: p.canonical_thesis ?? "",
    tags: (p.tags ?? []).join(", "),
    tipsEnabled: p.tips_enabled ?? true,
    sponsorshipEnabled: p.sponsorship_enabled ?? false,
    repostCreditsRequired: p.repost_credits_required ?? true,
    isNsfw: p.is_nsfw ?? false,
    isAiGenerated: p.is_ai_generated ?? false,
    proseOnly: p.prose_only ?? false,
    curatorShare: p.curator_share_enabled ?? false,
    price: p.price_paise ? String(p.price_paise / 100) : "",
    allowInlineComments: p.allow_inline_comments ?? true,
    membersOnly: p.visibility === "members_only",
    coverImageUrl: p.cover_image_url ?? null,
  }
}

const sortKeys = (_k: string, v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
    : v

/** Same key = same writing. Ignores block ids and JSON key order: saving
 *  changes both without changing a word. */
export function snapshotKey(blocks: BlockDraft[], meta: PieceMeta): string {
  const plain = blocks.map((b) => {
    const enc = encodeBlock(b)
    return encodeBlock({ ...decodeBlock({ ...enc, id: "" } as Parameters<typeof decodeBlock>[0]), id: undefined })
  })
  return JSON.stringify([plain, metaToUpdate(meta), meta.membersOnly], sortKeys)
}

export interface LocalBackup {
  at: number
  /** snapshotKey of what the server held when this copy was made. */
  base: string
  blocks: BlockDraft[]
  meta: PieceMeta
}

/** What to do with a leftover copy, given what the server loaded. */
export function recoveryFor(
  backup: LocalBackup | null,
  blocks: BlockDraft[],
  meta: PieceMeta
): "none" | "apply" | "ask" {
  if (!backup) return "none"
  const server = snapshotKey(blocks, meta)
  if (snapshotKey(backup.blocks, backup.meta) === server) return "none"
  return backup.base === server ? "apply" : "ask"
}

const key = (pieceId: string) => `composer:unsaved:${pieceId}`

// Storage can be full, blocked or hold junk; losing the copy must never break the editor.
export function readBackup(pieceId: string): LocalBackup | null {
  try {
    const b = JSON.parse(window.localStorage.getItem(key(pieceId)) ?? "null")
    return b && Array.isArray(b.blocks) && b.meta && typeof b.base === "string"
      ? { ...b, meta: { ...DEFAULT_META, ...b.meta } }
      : null
  } catch {
    return null
  }
}
export function writeBackup(pieceId: string, b: LocalBackup) {
  try {
    window.localStorage.setItem(key(pieceId), JSON.stringify(b))
  } catch {}
}
export function clearBackup(pieceId: string) {
  try {
    window.localStorage.removeItem(key(pieceId))
  } catch {}
}
