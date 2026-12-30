import { test } from "node:test"
import assert from "node:assert/strict"
import { markdownToBlocks } from "@/lib/import/markdown-to-blocks"

const md = (s: string) => markdownToBlocks(s)
const html = (s: string) => String(md(s)[0].content.html)

test("lists stay lists, nested and ticked ones too", () => {
  assert.match(html("- one\n- two\n  - inner"), /<ul>[\s\S]*<li>one<\/li>[\s\S]*<ul>[\s\S]*inner/)
  assert.match(html("3. three\n4. four"), /<ol start="3">/)
  assert.equal(String(md("- [x] done\n- [ ] todo")[0].content.text).replace(/\s+/g, " "), "☑ done ☐ todo")
})

test("images become image blocks, wherever they sit", () => {
  assert.deepEqual(md("![A cat](https://x.test/cat.png)"), [{ type: "image", content: { imageUrl: "https://x.test/cat.png", alt: "A cat" } }])
  const mixed = md("Before ![A cat](https://x.test/cat.png) after")
  assert.deepEqual(mixed.map((b) => b.type), ["paragraph", "image"])
  assert.doesNotMatch(String(mixed[0].content.html), /<img/)
  assert.deepEqual(md("- point\n\n  ![A cat](https://x.test/cat.png)").map((b) => b.type), ["paragraph", "image"])
})

test("an image that lives on the writer's computer leaves a note instead of a broken picture", () => {
  assert.deepEqual(md("![Chart](./img/chart.png)"), [{ type: "paragraph", content: { text: "[Add image: Chart (./img/chart.png)]" } }])
})

test("a table keeps every cell, one line per row", () => {
  const [b] = md("| Name | Price | Note |\n|---|---|---|\n| **Pen** | 10 | blue |\n| Ink | 20 | |")
  assert.equal(b.type, "paragraph")
  assert.equal(b.content.html, "<ul><li><strong>Pen</strong> · Price: 10 · Note: blue</li><li>Ink · Price: 20</li></ul>")
  assert.equal(b.content.text, "Pen · Price: 10 · Note: blue\nInk · Price: 20")
})

test("headings, quotes, code, breaks and front matter", () => {
  const rows = md("---\ntitle: Old post\ntags: a\n---\n# Top\n\n#### Deep\n\n> said\n> so\n\n---\n\n```ts\nlet a = 1 < 2\n```\n\n**bold** and [link](https://x.test)")
  assert.deepEqual(rows.map((b) => b.type), ["heading", "heading", "quote", "paragraph", "code", "paragraph"])
  assert.deepEqual([rows[0].content.level, rows[1].content.level], [2, 3])
  assert.equal(rows[3].content.text, "* * *")
  assert.deepEqual(rows[4].content, { text: "let a = 1 < 2", lang: "ts" })
  assert.match(String(rows[5].content.html), /<strong>bold<\/strong> and <a href="https:\/\/x.test">link<\/a>/)
})

test("a file with nothing in it still opens as an empty draft", () => assert.deepEqual(md("  \n"), []))
