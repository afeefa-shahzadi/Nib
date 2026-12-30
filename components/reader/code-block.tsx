/* eslint-disable @typescript-eslint/no-explicit-any */
"use client"

import { useId, useRef, useState } from "react"
import { Highlight, themes } from "prism-react-renderer"
import { Block, getText, getStr } from "../block-renderer"
import { useCodeRun } from "@/lib/run-code"
import { CODE_GUIDE_URL, isRunnableLang, prismLang } from "@/lib/code-languages"
import { CodePreview, isWebBlock } from "@/components/code-preview"
import { Play, Loader2, FileCode2, X, Copy, Check, Eye, RotateCcw, Info } from "lucide-react"
import Editor from "react-simple-code-editor"
import { useAuth } from "@/hooks/use-auth"
import { errorText } from "@/lib/user-error"

export function CodeBlock({ block, isPreview }: { block: Block; isPreview?: boolean }) {
  const fallbackText = getText(block.content)
  const fallbackLang = getStr(block.content, "lang") || "text"
  const files = Array.isArray(block.content.files) && block.content.files.length > 0
    ? block.content.files
    : [{ name: "main", content: fallbackText, lang: fallbackLang }]
  
  const editorId = useId()
  const [activeTab, setActiveTab] = useState(0)
  const activeFile = files[activeTab] || files[0]

  const [output, setOutput] = useState<{ stdout: string; stderr: string; code?: number | null; signal?: string | null } | null>(null)
  const [outputTab, setOutputTab] = useState<"output" | "console">("output")
  const [copied, setCopied] = useState(false)
  const [showPreview, setShowPreview] = useState(false)
  const web = isWebBlock(files)
  const executionLang = files.find(f => f.name.startsWith("main"))?.lang || files[0]?.lang || fallbackLang
  const isRunnable = isRunnableLang(executionLang)
  const rootRef = useRef<HTMLDivElement>(null)
  // Signed-in readers can edit their own copy to experiment. Edits live only in
  // this component and are never saved, even for the piece's author.
  const { user } = useAuth()
  const editable = !isPreview && !!user
  const [drafts, setDrafts] = useState<Record<number, string>>({})
  const contentOf = (i: number): string => drafts[i] ?? files[i]?.content ?? ""
  const edited = Object.keys(drafts).length > 0
  const runFiles = files.map((f, i) => ({ name: f.name, content: contentOf(i) }))
  const { run, running: isRunning, loadedMb } = useCodeRun(rootRef, executionLang, runFiles, !isPreview && isRunnable && !web)

  const handleCopy = () => {
    const textToCopy = contentOf(activeTab)
    navigator.clipboard.writeText(textToCopy)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleRun = async () => {
    setOutput(null)
    try {
      const res = await run()
      if (res.success) {
        setOutput({ stdout: res.output || "", stderr: res.error || "", code: res.code, signal: res.signal })
        if (!res.output && res.error) {
          setOutputTab("console")
        } else {
          setOutputTab("output")
        }
      } else {
        setOutput({ stdout: "", stderr: res.error || "Failed to execute." })
        setOutputTab("console")
      }
    } catch (e: any) {
      setOutput({ stdout: "", stderr: errorText(e, "Execution error") })
      setOutputTab("console")
    }
  }

  return (
    <div ref={rootRef} className="group relative my-5 flex flex-col gap-0 rounded-md border border-border shadow-sm max-h-125 overflow-y-auto">
      {/* Tab Header */}
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-[#1e1e1e]/95 backdrop-blur-md px-2 py-1.5 text-[#d4d4d4]">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {files.map((f, i) => (
            <button
              type="button"
              key={i}
              aria-pressed={activeTab === i}
              onClick={() => setActiveTab(i)}
              className={`flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm px-3 text-xs transition-colors ${
                activeTab === i
                  ? "bg-[#2d2d2d] text-white shadow-sm"
                  : "text-[#858585] hover:bg-[#2d2d2d] hover:text-[#d4d4d4]"
              }`}
            >
              <FileCode2 className="size-3" />
              <span>{f.name || "unnamed"}</span>
            </button>
          ))}
        </div>
        
        <div className="flex shrink-0 items-center gap-1 pr-1">
          <p className="font-mono text-xs tracking-wider text-[#858585] uppercase mr-1">
            {activeFile.lang || "text"}
          </p>
          {edited && (
            <button
              onClick={() => setDrafts({})}
              className="flex size-11 cursor-pointer items-center justify-center rounded-sm text-[#858585] transition-colors hover:bg-[#333] hover:text-white"
              title="Reset to the author's code"
              aria-label="Reset to the author's code"
            >
              <RotateCcw className="size-3" />
            </button>
          )}
          {!isPreview && (
            <a
              href={CODE_GUIDE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex size-11 items-center justify-center rounded-sm text-[#858585] transition-colors hover:bg-[#333] hover:text-white"
              title="How code blocks work (opens in a new tab)"
              aria-label="How code blocks work (opens in a new tab)"
            >
              <Info className="size-3" />
            </a>
          )}
          {!isPreview && (
            <button
              onClick={handleCopy}
              className="group flex size-11 cursor-pointer items-center justify-center rounded-sm text-[#858585] transition-colors hover:bg-[#333] hover:text-white"
              title="Copy"
              aria-label={copied ? "Copied" : "Copy code"}
            >
              {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
            </button>
          )}

          {!isPreview && isRunnable && !web && (
            <button
              onClick={handleRun}
              disabled={isRunning || !contentOf(activeTab).trim()}
              className="flex h-11 items-center gap-1.5 rounded bg-[#4fc1ff]/10 px-3 text-xs font-medium text-[#4fc1ff] transition-colors hover:bg-[#4fc1ff]/20 disabled:opacity-50"
            >
              {isRunning ? <Loader2 className="size-3 animate-spin" /> : <Play className="size-3" />}
              {isRunning ? (loadedMb ? `Loading ${loadedMb.toFixed(1)} MB` : "Running") : "Run"}
            </button>
          )}
          {!isPreview && web && (
            <button
              onClick={() => setShowPreview((v) => !v)}
              className="flex h-11 items-center gap-1.5 rounded bg-[#4fc1ff]/10 px-3 text-xs font-medium text-[#4fc1ff] transition-colors hover:bg-[#4fc1ff]/20"
            >
              <Eye className="size-3" />
              {showPreview ? "Hide" : "Preview"}
            </button>
          )}
        </div>
      </div>

      {!isPreview && web && showPreview && <CodePreview files={files} />}

      {/* Code Editor Area */}
      <div className="relative bg-[#1e1e1e] min-h-25">
        {editable && (
          <label htmlFor={editorId} className="sr-only">
            Edit {activeFile.name || "code"}. Changes are not saved. Press Escape, then Tab, to leave.
          </label>
        )}
        {editable ? (
          <Editor
            textareaId={editorId}
            value={contentOf(activeTab)}
            onValueChange={(code) => setDrafts((d) => ({ ...d, [activeTab]: code }))}
            highlight={(code) => (
              <Highlight
                theme={themes.vsDark}
                code={code}
                language={prismLang(activeFile.lang) as import("prism-react-renderer").Language}
              >
                {({ tokens, getLineProps, getTokenProps }) => (
                  <>
                    {tokens.map((line, i) => (
                      <div key={i} {...getLineProps({ line })}>
                        {line.map((token, key) => (
                          <span key={key} {...getTokenProps({ token })} />
                        ))}
                      </div>
                    ))}
                  </>
                )}
              </Highlight>
            )}
            padding={16}
            textareaClassName="focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#4fc1ff]"
            className="font-mono text-[13px] leading-relaxed text-[#d4d4d4]"
          />
        ) : (
          <Highlight
            theme={themes.vsDark}
            code={activeFile.content || ""}
            language={prismLang(activeFile.lang) as import("prism-react-renderer").Language}
          >
            {({ className, style, tokens, getLineProps, getTokenProps }) => (
              <pre
                className={`${className} overflow-x-auto p-4 font-mono text-[13px] leading-relaxed`}
                style={{ ...style, backgroundColor: "transparent" }}
              >
                {tokens.map((line, i) => (
                  <div key={i} {...getLineProps({ line })}>
                    {line.map((token, key) => (
                      <span key={key} {...getTokenProps({ token })} />
                    ))}
                  </div>
                ))}
              </pre>
            )}
          </Highlight>
        )}
      </div>
      
      {/* Output Panel */}
      {output && (
        <div className="border-t border-[#333] bg-[#1e1e1e] flex flex-col text-sm text-[#d4d4d4]">
          <div className="flex items-center justify-between border-b border-[#333] bg-[#2d2d2d]/30 px-3 pt-1">
            <div className="flex items-center gap-4">
              <button
                onClick={() => setOutputTab("output")}
                className={`min-h-11 py-1.5 text-xs font-semibold tracking-wider uppercase border-b-2 transition-colors ${outputTab === "output" ? "border-[#4fc1ff] text-white" : "border-transparent text-[#858585] hover:text-[#cccccc]"}`}
              >
                Output
              </button>
              <button
                onClick={() => setOutputTab("console")}
                className={`min-h-11 py-1.5 text-xs font-semibold tracking-wider uppercase border-b-2 transition-colors ${outputTab === "console" ? "border-[#4fc1ff] text-white" : "border-transparent text-[#858585] hover:text-[#cccccc]"}`}
              >
                Console
              </button>
            </div>
            <button onClick={() => setOutput(null)} aria-label="Close output" className="-mr-3 flex size-11 items-center justify-center text-[#858585] hover:text-white transition-colors">
              <X className="size-3" />
            </button>
          </div>
          <div className="p-3">
            {outputTab === "output" && (
              <>
                {output.stdout && (
                  <pre className="whitespace-pre-wrap font-mono text-[12px]">{output.stdout}</pre>
                )}
                {!output.stdout && (
                  <span className="text-xs italic text-[#858585]">Executed with no output.</span>
                )}
              </>
            )}
            {outputTab === "console" && (
              <>
                {output.stderr && (
                  <pre className="whitespace-pre-wrap font-mono text-[12px] text-destructive mb-2">{output.stderr}</pre>
                )}
                {output.code !== undefined && (
                  <div className="text-xs text-[#858585] mt-1">
                    Process exited with code {output.code} {output.signal ? `(signal: ${output.signal})` : ""}
                  </div>
                )}
                {!output.stderr && output.code === undefined && (
                  <span className="text-xs italic text-[#858585]">No console events.</span>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
