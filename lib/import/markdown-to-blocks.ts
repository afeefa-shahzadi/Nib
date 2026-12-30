import { marked } from "marked"
import { htmlToBlocks, type ImportedBlock } from "./html-to-blocks"

/** Markdown to Nib blocks, through the same HTML importer that Substack, Medium and URL imports use. */
export function markdownToBlocks(markdown: string): ImportedBlock[] {
  const body = markdown
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    // Front matter from Jekyll, Hugo or Obsidian: settings, not writing.
    .replace(/^---\n(?=[\w-]+:)[\s\S]*?\n---(\n|$)/, "")
  const html = marked
    .parse(body, { async: false, gfm: true })
    // The editor has no tick-box lists.
    .replace(/<input([^>]*)>\s*/g, (tag, attrs: string) => (/checkbox/.test(attrs) ? (/\bchecked/.test(attrs) ? "☑ " : "☐ ") : tag))
  return htmlToBlocks(html).map((b) => {
    const src = b.type === "image" ? String(b.content.imageUrl) : ""
    if (!src || /^https?:/i.test(src)) return b
    // A path on the writer's own computer: leave a note where the picture goes.
    return { type: "paragraph", content: { text: `[Add image: ${[b.content.alt, `(${src})`].filter(Boolean).join(" ")}]` } }
  })
}
