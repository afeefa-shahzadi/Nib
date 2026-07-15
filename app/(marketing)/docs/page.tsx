 
"use client"

import { useMemo, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Package, Sparkles, Check, ArrowRight, Search, X } from "lucide-react"
import Link from "next/link"
import {
  SECTIONS,
  INTRO_STATS,
  CONCEPTS,
  BUNDLE_TYPES,
  PRIVACY_POINTS,
  FAQ_ITEMS,
} from "@/lib/content/docs/data"
import { SectionHeader } from "./components/section-header"
import { ModeDemo } from "./components/mode-demo"
import { BlockBuilderDemo } from "./components/block-builder-demo"
import { GatedDemo } from "./components/gated-demo"
import { TipJarDemo } from "./components/tip-jar-demo"
import { DebateDemo } from "./components/debate-demo"
import { ByokDemo } from "./components/byok-demo"

// =================== CONTENT ===================

export default function DocsPage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: "Mycelium docs — concepts, composer, modes, branches, bundles",
    description:
      "Everything about Mycelium with live interactive demos and worked examples.",
    author: { "@type": "Organization", name: "Mycelium" },
    publisher: { "@type": "Organization", name: "Mycelium" },
  }

  const [query, setQuery] = useState("")
  const q = query.trim().toLowerCase()

  const filtered = useMemo(() => {
    if (!q) return SECTIONS
    return SECTIONS.filter(
      (s) =>
        s.label.toLowerCase().includes(q) ||
        s.keywords.includes(q) ||
        s.keywords.split(/\s+/).some((k) => k.startsWith(q))
    )
  }, [q])

  const visible = new Set(filtered.map((s) => s.id))
  const show = (id: string) => !q || visible.has(id)

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <main className="flex-1">
        <section className="container-wide max-w-4xl pt-20 pb-10">
          <p className="text-xs tracking-[0.22em] text-primary uppercase">
            Documentation
          </p>
          <h1 className="mt-4 font-display text-5xl leading-[1.05] md:text-6xl">
            Learn Mycelium by doing.
          </h1>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground">
            Every concept is explained with a working demo. Click, toggle, type
            — the docs are the playground.
          </p>

          <div className="relative mt-8 max-w-xl">
            <Search
              className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <label htmlFor="docs-search" className="sr-only">
              Search docs
            </label>
            <Input
              id="docs-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search sections, concepts, demos…"
              className="h-11 pr-9 pl-9"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute top-1/2 right-2 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
              >
                <X className="size-3.5" />
              </button>
            )}
            {q && (
              <p
                className="mt-2 text-xs text-muted-foreground"
                aria-live="polite"
              >
                {filtered.length}{" "}
                {filtered.length === 1 ? "section" : "sections"} match &quot;
                {query}
                &quot;.
              </p>
            )}
          </div>
        </section>

        <div className="container-wide grid gap-10 pb-24 md:grid-cols-12">
          {/* TOC */}
          <aside className="md:col-span-3">
            <div className="sticky top-20">
              <p className="mb-3 text-xs tracking-[0.18em] text-muted-foreground uppercase">
                On this page
              </p>
              <nav aria-label="Documentation sections" className="space-y-1">
                {(q ? filtered : SECTIONS).map((s) => {
                  const Icon = s.icon
                  return (
                    <Link
                      key={s.id}
                      href={`#${s.id}`}
                      className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      <Icon className="size-3.5" aria-hidden />
                      {s.label}
                    </Link>
                  )
                })}
                {q && filtered.length === 0 && (
                  <p className="px-2 py-1.5 text-sm text-muted-foreground italic">
                    No matches.
                  </p>
                )}
              </nav>
            </div>
          </aside>

          {/* CONTENT */}
          <article className="prose-invert max-w-none space-y-24 md:col-span-9">
            {show("intro") && (
              <section id="intro" className="scroll-mt-20">
                <SectionHeader id="intro" title="Introduction" />
                <p className="mt-4 text-lg leading-relaxed text-foreground/85">
                  Mycelium is a publishing platform for ideas with structure.
                  Instead of a flat page, each piece you publish is a typed
                  object made of blocks. Each block declares what it is
                  (paragraph, thesis, evidence, citation, gated), which reading
                  modes it appears in, and whether it&apos;s monetizable.
                </p>
                <p className="mt-4 leading-relaxed text-muted-foreground">
                  If you&apos;re used to a markdown editor and a
                  &quot;publish&quot; button, that workflow still exists — drop
                  in paragraphs, hit publish. Mycelium layers structure on top,
                  opt-in per block.
                </p>
                <div className="mt-8 grid gap-3 sm:grid-cols-3">
                  {INTRO_STATS.map((x) => (
                    <div
                      key={x.s}
                      className="surface rounded-lg border border-border/60 p-4"
                    >
                      <p className="font-display text-2xl">{x.t}</p>
                      <p className="mt-1 text-xs tracking-wider text-muted-foreground uppercase">
                        {x.s}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {show("concepts") && (
              <section id="concepts" className="scroll-mt-20">
                <SectionHeader
                  id="concepts"
                  eyebrow="Concepts"
                  title="Pieces, blocks, branches, bundles."
                />
                <p className="mt-4 leading-relaxed text-foreground/85">
                  Four nouns. Everything else is a property.
                </p>
                <ul className="mt-6 space-y-4">
                  {CONCEPTS.map((x) => (
                    <li
                      key={x.k}
                      className="hairline-t last:hairline-b grid grid-cols-12 gap-4 py-4"
                    >
                      <p className="col-span-3 font-display text-xl">{x.k}</p>
                      <p className="col-span-9 leading-relaxed text-muted-foreground">
                        {x.v}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {show("composer") && (
              <section id="composer" className="scroll-mt-20">
                <SectionHeader
                  id="composer"
                  eyebrow="Composer"
                  title="Build a block. Watch the modes update."
                />
                <p className="mt-4 mb-6 leading-relaxed text-muted-foreground">
                  Pick a block type, write its content, and toggle which reading
                  modes it appears in. The preview is live.
                </p>
                <BlockBuilderDemo />
                <div className="mt-8 grid gap-3 sm:grid-cols-2">
                  <div className="surface rounded-lg border border-border/60 p-4 text-sm">
                    <p className="mb-1 font-mono text-xs text-primary">
                      Shortcut
                    </p>
                    <p>
                      <kbd className="rounded bg-muted px-1.5 py-0.5 text-xs">
                        /
                      </kbd>{" "}
                      opens the slash menu — every block type is one keystroke
                      away.
                    </p>
                  </div>
                  <div className="surface rounded-lg border border-border/60 p-4 text-sm">
                    <p className="mb-1 font-mono text-xs text-primary">
                      Shortcut
                    </p>
                    <p>
                      <kbd className="rounded bg-muted px-1.5 py-0.5 text-xs">
                        [[
                      </kbd>{" "}
                      links to a past piece or block.{" "}
                      <kbd className="rounded bg-muted px-1.5 py-0.5 text-xs">
                        @
                      </kbd>{" "}
                      inserts a citation.
                    </p>
                  </div>
                </div>
              </section>
            )}

            {show("modes") && (
              <section id="modes" className="scroll-mt-20">
                <SectionHeader
                  id="modes"
                  eyebrow="Reading modes"
                  title="Same draft. Five readers. One toggle."
                />
                <p className="mt-4 mb-6 leading-relaxed text-muted-foreground">
                  Below is a real piece with 7 blocks. Switch modes and watch
                  the visible blocks change. Turn on &quot;show hidden&quot; to
                  see what&apos;s filtered out.
                </p>
                <ModeDemo />
              </section>
            )}

            {show("branches") && (
              <section id="branches" className="scroll-mt-20">
                <SectionHeader
                  id="branches"
                  eyebrow="Branches"
                  title="Counter-arguments without dilution."
                />
                <p className="mt-4 leading-relaxed text-foreground/85">
                  A branch is a first-class sibling of a piece. It can be an
                  audio reading, a translation, a response from a guest, or an
                  expanded methodology section. Branches keep the canonical
                  piece clean while preserving the conversation around it.
                </p>
                <div className="surface mt-6 rounded-xl border border-border/60 p-6 font-mono text-sm">
                  <div className="flex items-center gap-2">
                    <ArrowRight className="size-3 text-primary" aria-hidden />{" "}
                    piece: &quot;Why publishing is broken&quot;
                  </div>
                  <div className="mt-2 ml-5 space-y-1 text-muted-foreground">
                    <div>├─ branch: audio · narrated by author</div>
                    <div>
                      ├─ branch: response · &quot;A defense of the article&quot;
                      by guest
                    </div>
                    <div>
                      ├─ branch: expansion · &quot;The data behind the 3.4×
                      retention claim&quot;
                    </div>
                    <div>└─ branch: translation · हिंदी</div>
                  </div>
                </div>
              </section>
            )}

            {show("bundles") && (
              <section id="bundles" className="scroll-mt-20">
                <SectionHeader
                  id="bundles"
                  eyebrow="Bundles"
                  title="Outcome-shaped products."
                />
                <p className="mt-4 mb-6 leading-relaxed text-foreground/85">
                  Group pieces into a course, a dossier, or a starter kit. Sell
                  as one-time purchases, attach to membership tiers, or hand
                  free to students.
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  {BUNDLE_TYPES.map((x) => (
                    <div
                      key={x.t}
                      className="surface rounded-lg border border-border/60 p-5"
                    >
                      <Package
                        className="mb-3 size-5 text-primary"
                        aria-hidden
                      />
                      <p className="font-display text-lg">{x.t}</p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {x.s}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {show("debates") && (
              <section id="debates" className="scroll-mt-20">
                <SectionHeader
                  id="debates"
                  eyebrow="Debates"
                  title="Structured disagreement, not comment threads."
                />
                <p className="mt-4 mb-6 leading-relaxed text-muted-foreground">
                  Turn any claim block into a debate. Responses are tagged to
                  the specific claim, ranked by argument quality. Try adding
                  your own below.
                </p>
                <DebateDemo />
              </section>
            )}

            {show("ai") && (
              <section id="ai" className="scroll-mt-20">
                <SectionHeader
                  id="ai"
                  eyebrow="AI & BYOK"
                  title="Generation alongside, never overwriting."
                />
                <p className="mt-4 leading-relaxed text-foreground/85">
                  For any block, the inspector offers an AI tray: &quot;draft a
                  Skim variant&quot;, &quot;draft a teaching reframe&quot;,
                  &quot;draft a counter-argument&quot;. Variants are stored as
                  siblings. You preview, compare, and accept — your original is
                  untouched until you say so.
                </p>
                <div className="surface mt-6 rounded-xl border border-border/60 p-6">
                  <div className="grid gap-4 md:grid-cols-2">
                    <div>
                      <p className="mb-2 text-xs tracking-wider text-muted-foreground uppercase">
                        Original (Standard)
                      </p>
                      <p className="text-sm leading-relaxed text-foreground/90">
                        For two centuries, publishing meant pouring an idea into
                        a fixed shape. The internet multiplied the shapes but
                        kept the model intact.
                      </p>
                    </div>
                    <div>
                      <p className="mb-2 flex items-center gap-1 text-xs tracking-wider text-primary uppercase">
                        <Sparkles className="size-3" aria-hidden /> AI variant
                        (Skim)
                      </p>
                      <p className="text-sm leading-relaxed text-foreground/90">
                        Publishing has been static for 200 years. The internet
                        didn&apos;t change the model.
                      </p>
                      <div className="mt-3 flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            toast.success("Variant accepted (demo)")
                          }
                        >
                          <Check className="mr-1 size-3" /> Accept
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => toast("Regenerating… (demo)")}
                        >
                          Regenerate
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-8">
                  <h3 className="mb-4 font-display text-2xl">
                    Bring Your Own Key (BYOK)
                  </h3>
                  <p className="mb-6 leading-relaxed text-foreground/85">
                    Don&apos;t let platform limits hold back your productivity.
                    Plug in your own API key for Mistral, OpenAI, Anthropic,
                    Google, or even local models via Ollama to enjoy unlimited
                    generation with zero middleman fees.
                  </p>
                  <ByokDemo />
                </div>
              </section>
            )}

            {show("monetization") && (
              <section id="monetization" className="scroll-mt-20">
                <SectionHeader
                  id="monetization"
                  eyebrow="Monetization"
                  title="Three paths to revenue."
                />
                <p className="mt-4 mb-6 leading-relaxed text-foreground/85">
                  Gated blocks for premium-within-a-free-piece. Bundles for
                  one-time purchases. Membership tiers for recurring support.
                  Tips for gratitude.
                </p>
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <p className="mb-2 text-xs tracking-wider text-muted-foreground uppercase">
                      Gated block demo
                    </p>
                    <GatedDemo />
                  </div>
                  <div>
                    <p className="mb-2 text-xs tracking-wider text-muted-foreground uppercase">
                      Tip jar demo
                    </p>
                    <TipJarDemo />
                  </div>
                </div>
                <p className="mt-6 text-sm text-muted-foreground">
                  Payments flow through Razorpay in INR, directly to your bank
                  account. See{" "}
                  <Link
                    href="/pricing"
                    className="text-primary underline-offset-4 hover:underline"
                  >
                    pricing
                  </Link>{" "}
                  for fees.
                </p>
              </section>
            )}

            {show("privacy") && (
              <section id="privacy" className="scroll-mt-20">
                <SectionHeader
                  id="privacy"
                  eyebrow="Privacy & sovereignty"
                  title="Your audience is yours."
                />
                <ul className="mt-6 space-y-3">
                  {PRIVACY_POINTS.map((x) => (
                    <li key={x} className="flex items-start gap-3">
                      <Check
                        className="mt-1 size-4 shrink-0 text-primary"
                        aria-hidden
                      />
                      <span className="text-foreground/90">{x}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {show("faq") && (
              <section id="faq" className="scroll-mt-20">
                <SectionHeader
                  id="faq"
                  eyebrow="FAQ"
                  title="Everything else."
                />
                <dl className="mt-6 space-y-px">
                  {FAQ_ITEMS.map((f) => (
                    <div key={f.q} className="hairline-t last:hairline-b py-5">
                      <dt className="mb-2 font-display text-xl">{f.q}</dt>
                      <dd className="leading-relaxed text-muted-foreground">
                        {f.a}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

            {q && filtered.length === 0 && (
              <div className="surface rounded-xl border border-border/60 p-10 text-center">
                <p className="mb-2 font-display text-2xl">
                  No matches for &quot;{query}&quot;.
                </p>
                <p className="mb-4 text-sm text-muted-foreground">
                  Try a different keyword, or clear the search.
                </p>
                <Button variant="outline" onClick={() => setQuery("")}>
                  Clear search
                </Button>
              </div>
            )}

            {!q && (
              <section className="hairline-t pt-12">
                <h2 className="mb-4 font-display text-3xl">Ready to try it?</h2>
                <div className="flex flex-wrap gap-3">
                  <Button asChild size="lg">
                    <Link href="/signup">Open your studio</Link>
                  </Button>
                  <Button asChild size="lg" variant="outline">
                    <Link href="/product">See the product</Link>
                  </Button>
                </div>
              </section>
            )}
          </article>
        </div>
      </main>
    </div>
  )
}
