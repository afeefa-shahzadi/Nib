type BlockLike = { type: string; content: unknown }

const TEXT_TYPES = new Set(["paragraph", "heading", "quote", "callout"])

function hasText(content: unknown): boolean {
  if (!content || typeof content !== "object") return false
  const c = content as { text?: unknown; html?: unknown }
  const raw = typeof c.text === "string" && c.text.trim() ? c.text : typeof c.html === "string" ? c.html : ""
  return raw.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim().length > 0
}

/** Why a piece can't be published yet, or null if it can. */
export function publishProblem(title: string | null | undefined, blocks: BlockLike[]): string | null {
  const t = (title ?? "").trim()
  if (!t || t.toLowerCase() === "untitled piece") return "Give your piece a title before publishing."
  const filled = blocks.some((b) => (TEXT_TYPES.has(b.type) ? hasText(b.content) : true))
  if (!filled) return "Write something before publishing - the piece is empty."
  return null
}

/** True only for a draft nobody has touched: default/empty title and no block with content. */
export function isUntouchedDraft(title: string | null | undefined, blocks: BlockLike[]): boolean {
  const t = (title ?? "").trim().toLowerCase()
  if (t && t !== "untitled piece") return false
  return !blocks.some((b) => (TEXT_TYPES.has(b.type) ? hasText(b.content) : true))
}
