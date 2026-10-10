"use client"

import { useMemo } from "react"

export type PreviewFile = { name: string; content: string; lang?: string }

const langOf = (f: PreviewFile) => (f.lang || f.name || "").toLowerCase()

// A code block is previewable when it's web content (html/css/js) — those don't
// run through Piston; they render in a sandboxed iframe instead.
export function isWebBlock(files: PreviewFile[]): boolean {
  return files.some((f) => /(^|\.)(html|css|javascript|js|jsx)$|^(html|css|javascript|js|jsx)$/.test(langOf(f)))
}

function buildSrcDoc(files: PreviewFile[]): string {
  const htmlFile = files.find((f) => /html/.test(langOf(f)))
  const css = files.filter((f) => /css/.test(langOf(f))).map((f) => f.content).join("\n")
  // Escape the closing tag so JS content can't break out of the <script> block.
  const js = files
    .filter((f) => /(^|\.)(javascript|js|jsx)$|^(javascript|js|jsx)$/.test(langOf(f)))
    .map((f) => f.content)
    .join("\n")
    .replace(/<\/script>/gi, "<\\/script>")

  const html = htmlFile?.content ?? ""
  const isFullDoc = /<html|<body|<!doctype/i.test(html)

  if (isFullDoc) {
    // Inject separate css/js files into an already-complete document.
    let doc = html
    if (css) doc = doc.replace(/<\/head>/i, `<style>${css}</style></head>`)
    if (js) doc = doc.replace(/<\/body>/i, `<script>${js}</script></body>`)
    return doc
  }

  return `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:system-ui,sans-serif;margin:12px}${css}</style></head><body>${html}<script>${js}</script></body></html>`
}

// Renders user HTML/CSS/JS in a null-origin sandboxed iframe. `allow-scripts`
// WITHOUT `allow-same-origin` means the code can run but cannot read the parent
// page, its cookies, or storage — safe for untrusted author/reader code.
export function CodePreview({ files }: { files: PreviewFile[] }) {
  const srcDoc = useMemo(() => buildSrcDoc(files), [files])
  return (
    <iframe
      sandbox="allow-scripts allow-modals"
      srcDoc={srcDoc}
      className="h-80 w-full rounded-b-md border-0 bg-white"
      title="Preview"
    />
  )
}
