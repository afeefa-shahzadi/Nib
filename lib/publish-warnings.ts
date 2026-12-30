import type { BlockDraft } from "@/lib/types/composer"

const TEXT_KINDS = new Set(["paragraph", "heading", "quote", "callout", "question", "thesis", "evidence", "counter", "footnote", "gated", "citation"])

const words = (b: BlockDraft) => {
  const c = b.content as Record<string, unknown>
  return [c.text, String(c.html ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " "), c.quote, c.source]
    .map((v) => String(v ?? "").trim())
    .join("")
}

/** Things a writer would want to know before readers see the piece. Never blocks publishing. */
export function publishWarnings(blocks: BlockDraft[]): string[] {
  const images = blocks.filter((b) => b.kind === "image")
  const noFile = images.filter((b) => !b.content.imageUrl).length
  const noAlt = images.filter((b) => b.content.imageUrl && !b.content.alt?.trim()).length
  const empty = blocks.every((b) => (TEXT_KINDS.has(b.kind) ? !words(b) : b.kind === "image" && !b.content.imageUrl))
  const n = (count: number, one: string, many: string) => (count === 1 ? one : `${count} ${many}`)
  return [
    ...(empty ? ["This piece is empty. Readers will only see the title."] : []),
    ...(noFile ? [n(noFile, "One image block has no picture, so readers won't see it.", "image blocks have no picture, so readers won't see them.")] : []),
    ...(noAlt ? [n(noAlt, "One picture has no description for people who can't see it.", "pictures have no description for people who can't see them.")] : []),
  ]
}
