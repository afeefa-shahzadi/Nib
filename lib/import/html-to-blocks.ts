import * as cheerio from "cheerio"

// Convert an article's HTML (a Medium/Substack export file, or a fetched page's
// main content) into Mycelium block rows. Output shape matches what the blocks
// table / reader expect: { type, content:{ text, html?, lang?, url?, ... } }.
// Reader sanitizes block HTML on render (DOMPurify), so this keeps the inline
// markup and relies on that as the safety net; we only strip scripts/styles.

export type ImportedBlock = { type: string; content: Record<string, unknown> }

// cheerio bundles domhandler but doesn't re-export its node types in a way TS
// can resolve at this import site, so describe the two fields we read. `El` is
// what cheerio's own accepted-element param resolves to (names AnyNode for us).
type DomNode = { type: string; tagName?: string }
type El = Parameters<cheerio.CheerioAPI>[0]

const CONTAINER_TAGS = new Set([
  "div", "section", "main", "article", "header", "footer", "body", "html",
])

export function htmlToBlocks(html: string): ImportedBlock[] {
  const $ = cheerio.load(html)
  $("script, style, noscript, nav, aside").remove()

  // Walk from the document root; the walker recurses through html/body/article
  // containers. Page chrome (nav/aside) is already stripped above.
  const rows: ImportedBlock[] = []
  $.root()
    .contents()
    .each((_, el) => walk($, el as unknown as DomNode, rows))

  if (rows.length === 0) {
    const t = $("body").text().replace(/\s+/g, " ").trim()
    if (t) rows.push({ type: "paragraph", content: { text: t, html: "" } })
  }
  return rows
}

function walk($: cheerio.CheerioAPI, el: DomNode, rows: ImportedBlock[]) {
  if (el.type !== "tag") return
  const tag = el.tagName?.toLowerCase()
  if (!tag) return
  const node = $(el as unknown as El)

  const pushRich = (type: string, outer = false) => {
    const text = node.text().replace(/ /g, " ").trim()
    const inner = outer ? $.html(node) : node.html() ?? ""
    const htmlStr = inner.trim()
    if (!text && !htmlStr) return
    rows.push({ type, content: { text, html: htmlStr } })
  }

  switch (tag) {
    case "h1":
    case "h2":
      rows.push({ type: "heading", content: { text: node.text().trim(), level: 2 } })
      return
    case "h3":
    case "h4":
    case "h5":
    case "h6":
      rows.push({ type: "heading", content: { text: node.text().trim(), level: 3 } })
      return
    case "blockquote":
      pushRich("quote")
      return
    case "pre": {
      const code = node.find("code").first()
      const text = (code.length ? code.text() : node.text()).replace(/\n$/, "")
      const cls = code.attr("class") || node.attr("class") || ""
      const m = /language-([\w+#.-]+)/.exec(cls)
      if (text.trim())
        rows.push({ type: "code", content: { text, lang: m ? m[1].toLowerCase() : "text" } })
      return
    }
    case "ul":
    case "ol":
      // No list block type — keep the list markup as rich paragraph HTML so the
      // reader's prose renderer shows it as a list.
      pushRich("paragraph", true)
      return
    case "p":
      pushRich("paragraph")
      return
    case "figure": {
      const img = node.find("img").first()
      const src = img.attr("src") || img.attr("data-src")
      if (src) {
        const caption = node.find("figcaption").first().text().trim()
        rows.push({
          type: "image",
          content: { url: src, alt: img.attr("alt") || caption || "", caption: caption || undefined },
        })
      }
      return
    }
    case "img": {
      const src = node.attr("src") || node.attr("data-src")
      if (src) rows.push({ type: "image", content: { url: src, alt: node.attr("alt") || "" } })
      return
    }
    case "hr":
      return
    default:
      if (CONTAINER_TAGS.has(tag)) {
        node.contents().each((_, c) => walk($, c as unknown as DomNode, rows))
      }
      // inline/unknown leaf tags are ignored (their text surfaces via a parent
      // block or a container recursion)
      return
  }
}

// Best-effort title: an explicit microformat/OG title, else the first heading.
export function extractTitle(html: string): string | null {
  const $ = cheerio.load(html)
  const candidates = [
    $("h1.p-name").first().text(),
    $('meta[property="og:title"]').attr("content") || "",
    $("title").first().text(),
    $("h1").first().text(),
    $("h2").first().text(),
  ]
  for (const c of candidates) {
    const t = c?.replace(/\s+/g, " ").trim()
    if (t) return t
  }
  return null
}
