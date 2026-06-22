"use client"
import { useState } from "react"

const MODES = [
  {
    id: "skim",
    name: "Skim",
    desc: "Headline claims only.",
    body: [
      "AI is rewriting publishing.",
      "Adaptive content is the new primitive.",
      "Mycelium operationalizes both.",
    ],
  },
  {
    id: "standard",
    name: "Standard",
    desc: "Reading-first flow.",
    body: [
      "A blog post is no longer a flat page. It's an idea container that should be readable in many forms.",
      "We built Mycelium around that thesis — each piece is a structured object with mode-aware blocks.",
      "Skimmers, experts, and students each get the version of the work they need.",
    ],
  },
  {
    id: "expert",
    name: "Expert",
    desc: "Evidence + citations inline.",
    body: [
      "The argument follows from three constraints: archive retrieval cost (Anderson, 2019), audience segmentation (Sengupta, 2022), and monetization fragmentation.",
      "Each constraint maps to a layer in the data model — see §2 on Block.semantic_role.",
      "Footnote¹: empirical work in §A confirms a 3.4× retention lift under mode-adaptive rendering.",
    ],
  },
  {
    id: "teach",
    name: "Teach",
    desc: "Scaffolded for learners.",
    body: [
      "📚 Lesson 1 — What is adaptive publishing?",
      "Adaptive publishing means the same source piece is rendered differently for different readers.",
      "✏️ Try it: Switch this card to Skim mode and notice what disappears.",
      "💡 Key idea: blocks carry per-mode visibility — not just CSS.",
    ],
  },
]

export function ModeDemo() {
  const [mode, setMode] = useState("standard")
  const current = MODES.find((m) => m.id === mode)!
  return (
    <div className="surface-elevated overflow-hidden rounded-xl border border-border/60">
      <div className="hairline-b flex items-center justify-between px-5 py-3">
        <p className="text-xs tracking-[0.18em] text-muted-foreground uppercase">
          Same draft · live preview
        </p>
        <div className="flex gap-1">
          {MODES.map((m) => (
            <button
              key={m.id}
              onClick={() => setMode(m.id)}
              className={`rounded-md px-3 py-1.5 text-xs transition-colors ${
                mode === m.id
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
            >
              {m.name}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-70 p-8 md:p-12">
        <p className="mb-2 text-xs tracking-[0.18em] text-primary uppercase">
          {current.name} mode
        </p>
        <p className="mb-6 text-sm text-muted-foreground">{current.desc}</p>
        <div className="max-w-prose space-y-4">
          {current.body.map((p, i) => (
            <p
              key={i}
              className="text-[1.02rem] leading-relaxed text-foreground/90"
            >
              {p}
            </p>
          ))}
        </div>
      </div>
    </div>
  )
}
