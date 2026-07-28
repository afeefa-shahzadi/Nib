 
import {
  BookOpen,
  Layers,
  Eye,
  GitBranch,
  Package,
  MessagesSquare,
  Workflow,
  Sparkles,
  CreditCard,
  Shield,
  ChevronRight,
} from "lucide-react"
import type { ModeId, DemoBlock } from "@/lib/types/marketing"

export const MODES: { id: ModeId; name: string; hint: string }[] = [
  { id: "skim", name: "Skim", hint: "Spine only — ~10% of the piece." },
  { id: "standard", name: "Standard", hint: "Default reading flow." },
  { id: "expert", name: "Expert", hint: "Evidence + citations inline." },
  { id: "teach", name: "Teach", hint: "Scaffolded for learners." },
  { id: "debate", name: "Debate", hint: "Contested claims surfaced." },
]

export const DEMO_PIECE: DemoBlock[] = [
  {
    id: "1",
    kind: "thesis",
    text: "The article is a 19th-century artifact. Adaptive blocks replace it.",
    modes: ["skim", "standard", "expert", "teach", "debate"],
  },
  {
    id: "2",
    kind: "para",
    text: "For two centuries, publishing meant pouring an idea into a fixed shape. The internet multiplied the shapes but kept the model.",
    modes: ["standard", "expert", "teach"],
  },
  {
    id: "3",
    kind: "evidence",
    text: "Empirically, the same essay re-cut for a skimmer retains 3.4× longer than the original (n=412 sessions, internal pilot 2026).",
    modes: ["expert"],
  },
  {
    id: "4",
    kind: "citation",
    text: "See Anderson (2019) on archive retrieval cost and Sengupta (2022) on audience segmentation.",
    modes: ["expert"],
  },
  {
    id: "5",
    kind: "callout",
    text: "💡 Try it yourself: open any past essay and ask — which sentences would a skimmer keep?",
    modes: ["teach"],
  },
  {
    id: "6",
    kind: "counter",
    text: "Critics argue mode-switching fragments authorial voice. We think the opposite — voice survives, format adapts.",
    modes: ["debate", "expert"],
  },
  {
    id: "7",
    kind: "para",
    text: "Mycelium operationalizes this with typed blocks, per-mode visibility, and a composer that treats structure as first-class.",
    modes: ["skim", "standard", "expert", "teach", "debate"],
  },
]

export const KIND_BADGE: Record<
  DemoBlock["kind"],
  { label: string; tone: string }
> = {
  thesis: { label: "Thesis", tone: "bg-primary/15 text-primary" },
  para: { label: "Paragraph", tone: "bg-muted text-muted-foreground" },
  evidence: { label: "Evidence", tone: "bg-amber-500/15 text-amber-300" },
  counter: { label: "Counter", tone: "bg-rose-500/15 text-rose-300" },
  citation: { label: "Citation", tone: "bg-blue-500/15 text-blue-300" },
  callout: { label: "Callout", tone: "bg-emerald-500/15 text-emerald-300" },
}

export const SECTIONS = [
  {
    id: "intro",
    label: "Introduction",
    icon: BookOpen,
    keywords: "quickstart start getting started overview welcome",
  },
  {
    id: "concepts",
    label: "Core concepts",
    icon: Layers,
    keywords: "piece block branch bundle vocabulary nouns model",
  },
  {
    id: "composer",
    label: "The composer",
    icon: Workflow,
    keywords: "editor write slash menu tiptap shortcuts block builder",
  },
  {
    id: "modes",
    label: "Reading modes",
    icon: Eye,
    keywords: "skim standard expert teach debate adaptive visibility mode demo",
  },
  {
    id: "branches",
    label: "Branches",
    icon: GitBranch,
    keywords: "translation audio response expansion sibling",
  },
  {
    id: "bundles",
    label: "Bundles",
    icon: Package,
    keywords: "course dossier playbook product collection",
  },
  {
    id: "debates",
    label: "Debates",
    icon: MessagesSquare,
    keywords: "argument counter discussion thread claim response",
  },
  {
    id: "ai",
    label: "AI & BYOK",
    icon: Sparkles,
    keywords:
      "ai generation rewrite variant draft skim teach reframe byok bring your own key openai anthropic mistral ollama",
  },
  {
    id: "monetization",
    label: "Monetization",
    icon: CreditCard,
    keywords: "money revenue tip jar gated payment razorpay tier subscription",
  },
  {
    id: "privacy",
    label: "Privacy & sovereignty",
    icon: Shield,
    keywords: "export data ownership audience email subscribers delete",
  },
  {
    id: "faq",
    label: "FAQ",
    icon: ChevronRight,
    keywords: "questions answers import substack medium wordpress offline seo",
  },
]

export const INTRO_STATS = [
  { t: "5 min", s: "Quickstart" },
  { t: "12", s: "Block types" },
  { t: "5", s: "Reading modes" },
]

export const CONCEPTS = [
  {
    k: "Piece",
    v: "The canonical unit. A self-contained argument, essay, or explainer. Has an author, a slug, a status.",
  },
  {
    k: "Block",
    v: "A typed unit of content inside a piece. Every paragraph is one. So is a citation, a thesis, a gated section.",
  },
  {
    k: "Branch",
    v: "A sibling of a piece — a counter-argument, a translation, an audio version, an expansion. Lives next to the canonical.",
  },
  {
    k: "Bundle",
    v: "A curated collection of pieces and branches. Sold or gifted as one product.",
  },
]

export const BUNDLE_TYPES = [
  {
    t: "Course",
    s: "Ordered, with progress tracking. Best for teaching.",
  },
  {
    t: "Dossier",
    s: "Open library. Best for reference collections.",
  },
  {
    t: "Playbook",
    s: "Mixed — some pieces free, premium gated.",
  },
]

export const PRIVACY_POINTS = [
  "Your follower list (handle, display name, follow date) is exportable as CSV. Email addresses are not shared — your readers' inbox belongs to them.",
  "Custom domain on Studio plan — your URL, your brand.",
  "Full data export: Markdown for content, JSON for metadata, CSV for subscribers.",
  "No third-party trackers. No retargeting pixels. No sold audience data.",
  "Account deletion is real deletion — content, subscribers, payments history, all gone.",
]

export const FAQ_ITEMS = [
  {
    q: "Do I have to use all five reading modes?",
    a: "No. Default to Standard. Turn on Skim or Expert per piece when the structure benefits. Teach and Debate are situational.",
  },
  {
    q: "Can I import from Substack / Medium / WordPress?",
    a: "Markdown import works today. Native importers for Substack and WordPress are in the roadmap; contact us for early access.",
  },
  {
    q: "Does Mycelium send the emails?",
    a: "Yes — every published piece can be emailed to subscribers. You also keep the list and can export anytime.",
  },
  {
    q: "Do you support collaborators?",
    a: "Multi-author pieces and per-block attribution are on the roadmap. Today, one piece has one author of record.",
  },
  {
    q: "Is the editor offline-capable?",
    a: "Autosave runs a few seconds after you stop typing when online, with a version snapshot committed periodically. Offline drafts persist locally and sync on reconnect.",
  },
  {
    q: "Can I run Mycelium on my own server?",
    a: "Not today. The platform is hosted. Export ensures you can leave; self-hosting is a 2027 question.",
  },
  {
    q: "How does AI generation respect my voice?",
    a: "Variant prompts include up to 5 of your past blocks as style anchors. You always preview before accepting — generation never auto-applies.",
  },
  {
    q: "What about SEO?",
    a: "Every piece gets a clean URL, per-route metadata, JSON-LD, OG tags, and a sitemap entry. Modes don't fragment SEO — canonical URL points to Standard.",
  },
  {
    q: "What are Insight Points for?",
    a: "Insight Points are non-cashable status points earned from quests and streak milestones. They drive your rank, level, and perks — they are not currency and don't convert to cash. Your withdrawable balance comes only from real earnings (tips, sponsorships, pool shares).",
  },
  {
    q: "What's the payout threshold?",
    a: "₹400 minimum per payout. This floor keeps Razorpay processing fees proportional; balances roll over until you cross it.",
  },
  {
    q: "Can I see prices in my currency?",
    a: "Yes. Use the currency dropdown in the header — we auto-detect on first visit and remember your choice. Display only; billing always runs in INR via Razorpay.",
  },
]

export const DEBATE_INITIAL_RESPONSES = [
  {
    id: 1,
    author: "Mira K.",
    text: "Mode-switching does fragment voice if the author defaults to AI variants. Discipline matters.",
  },
  {
    id: 2,
    author: "Arjun D.",
    text: "Disagree — voice is in claim selection and tone, not paragraph count. The skimmer still hears the author.",
  },
]

export const BLOCK_BUILDER_KINDS = [
  "paragraph",
  "thesis",
  "evidence",
  "counter",
  "citation",
  "callout",
  "gated",
  "code",
  "question",
  "footnote",
  "image",
  "embed",
] as const

export const BLOCK_BUILDER_DEFAULTS = {
  kind: "paragraph" as (typeof BLOCK_BUILDER_KINDS)[number],
  text: "AI is rewriting publishing — adaptive blocks are the new primitive.",
  modes: {
    skim: true,
    standard: true,
    expert: true,
    teach: false,
    debate: false,
  },
}
