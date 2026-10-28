import {
  Eye,
  GitBranch,
  Layers,
  Library,
  MessagesSquare,
  Package,
  Shield,
  Workflow,
  Cpu,
} from "lucide-react"
import { TIP_PLATFORM_FEE_PCT } from "@/lib/content/pricing/data"

export const FEATURE_BLOCKS = [
  {
    icon: Layers,
    label: "Block model",
    title: "Every paragraph is a unit.",
    body: "Paragraphs, evidence, counter-arguments, citations, gates — each is a typed block with its own role, visibility, and monetization rules. Edit once. Render anywhere.",
  },
  {
    icon: Eye,
    label: "Reading modes",
    title: "Five views of one piece.",
    body: "Skim, Standard, Expert, Teach, Debate. Each block declares which modes it appears in. Readers switch on demand — no extra writing.",
  },
  {
    icon: GitBranch,
    label: "Branches",
    title: "Counter-arguments without dilution.",
    body: "Branches are first-class siblings of the canonical piece. Translation, audio, expansion, response — all live next to the original without polluting it.",
  },
  {
    icon: Package,
    label: "Bundles",
    title: "Outcome-shaped products.",
    body: "Group pieces and branches into courses, dossiers, or playbooks. Sell, gift, or gate them. Bundles are nouns in the system, not folder names.",
  },
  {
    icon: MessagesSquare,
    label: "Debates",
    title: "Structured disagreement.",
    body: "Turn a contested claim into a thread. Invite responses. Surface the strongest counter — not the loudest one. Reputation flows from rigor.",
  },
  {
    icon: Library,
    label: "Archive",
    title: "Old ideas, alive.",
    body: "Every block is addressable, taggable, citable. The composer surfaces related past work as you write. Your archive becomes intelligence, not storage.",
  },
  {
    icon: Workflow,
    label: "Composer",
    title: "A bespoke editor.",
    body: "Slash menu summons typed blocks. Inspector shows mode visibility, semantic role, monetization eligibility. AI variants generate alongside, never overwriting.",
  },
  {
    icon: Shield,
    label: "Sovereignty",
    title: "Your audience is yours.",
    body: "Direct payments. No algorithm between you and the readers you earned.",
  },
  {
    icon: Cpu,
    label: "BYOK AI",
    title: "Bring Your Own Key.",
    body: "Plug in your API keys for OpenAI, Anthropic, Google, Mistral, OpenRouter, Ollama, or NVIDIA. Bypass platform limits, pay only for what you generate, and retain total control.",
  },
]

export const STEPS = [
  {
    n: "01",
    title: "Draft once in the composer.",
    body: "Type prose, drop in evidence, mark a paragraph as a thesis or a gated block. Every keystroke autosaves.",
  },
  {
    n: "02",
    title: "Set per-block visibility.",
    body: "Decide which blocks appear in Skim, which in Expert, which in Teach. The inspector makes it a checkbox, not a chore.",
  },
  {
    n: "03",
    title: "Generate or write variants.",
    body: "Use the AI variant tray to draft a 60-word summary or a teaching reframe — stored as siblings, applied on approval.",
  },
  {
    n: "04",
    title: "Publish + branch.",
    body: "Open it to readers. Add branches (audio version, response, deep-dive) as the conversation evolves.",
  },
  {
    n: "05",
    title: "Bundle + monetize.",
    body: "Group pieces into a paid bundle, attach a membership tier, or open a tip jar. Get paid directly.",
  },
]

export const STATS = [
  { v: "5", label: "Reading modes per piece" },
  { v: "12", label: "Typed block primitives" },
  { v: `${TIP_PLATFORM_FEE_PCT}%`, label: "Platform fee on Free-tier tips" },
]

export const QUOTES = [
  {
    q: "I stopped writing three versions of every essay. The same draft now answers the skimmer and the seminar.",
    a: "Essayist, public-policy",
  },
  {
    q: "Branches replaced my drafts folder. Counter-arguments live next to the piece, not in my head.",
    a: "Independent researcher",
  },
  {
    q: "The first editor that respects that an article has a structure, not just paragraphs.",
    a: "Technical writer",
  },
]

export const FAQ = [
  {
    q: "Is this a Substack alternative?",
    a: "It overlaps — email, payments, audience — but Mycelium treats a piece as a structured object, not a newsletter issue. If you publish ideas (not just dispatches), the model fits.",
  },
  {
    q: "Do I need to learn a new format?",
    a: "No. The composer reads like a normal editor. Mode visibility and semantic roles are optional layers — turn them on per block when you want them.",
  },
  {
    q: "Can readers really tell the difference?",
    a: "Yes. Switching modes changes which blocks render. A Skim view of a 4,000-word essay is genuinely 400 words — not collapsed, deleted.",
  },
  {
    q: "How does monetization work?",
    a: "Bundles, membership tiers, gated blocks, and a tip jar. Direct payments. Platform fee on paid features only — free to write.",
  },
]
