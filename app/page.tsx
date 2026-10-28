import { SiteHeader, SiteFooter } from "@/components/site-chrome"
import { Button } from "@/components/ui/button"
import { ArrowRight, Sparkles, BookOpen, Zap } from "lucide-react"
import Link from "next/link"

import { ModeDemo } from "@/components/mode-demo"
import {
  FEATURE_BLOCKS,
  FAQ,
  QUOTES,
  STATS,
  STEPS,
} from "@/lib/content/landing/data"

export default function Landing() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />

      <main className="flex-1">
        {/* HERO */}
        <section className="relative overflow-hidden">
          <div className="absolute inset-0 -z-10 opacity-40 [background:radial-gradient(60%_50%_at_50%_0%,var(--color-primary)_0%,transparent_60%)]" />
          <div className="container-wide pt-16 md:pt-24 pb-20 md:pb-24">
            <p className="mb-6 flex items-center gap-2 text-xs tracking-[0.22em] text-primary uppercase">
              <Sparkles className="size-3" /> Post-native publishing
            </p>
            <h1 className="max-w-4xl font-display text-5xl leading-[1.02] tracking-tight md:text-7xl lg:text-[5.5rem]">
              Write once.
              <br />
              <span className="text-muted-foreground">
                Publish in many forms.
              </span>
            </h1>
            <p className="mt-8 max-w-2xl text-lg leading-relaxed text-ink-soft">
              Nib is a creator operating system for knowledge publishing.
              Each piece you publish is a structured object — readable as
              article, summary, lesson, debate, or bundle. Your archive becomes
              intelligence. Your audience becomes a practice.
            </p>
            <div className="mt-10 flex flex-wrap items-center gap-3">
              <Button asChild size="lg">
                <Link href="/signup">
                  Start your studio <ArrowRight className="ml-2 size-4" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="ghost">
                <Link href="/docs">Read the docs</Link>
              </Button>
            </div>

            <dl className="mt-20 grid max-w-3xl grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-4">
              {STATS.map((s) => (
                <div key={s.label}>
                  <dt className="font-display text-3xl text-foreground md:text-4xl">
                    {s.v}
                  </dt>
                  <dd className="mt-1 text-xs tracking-[0.18em] text-muted-foreground uppercase">
                    {s.label}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* LIVE MODE DEMO */}
        <section className="hairline-t">
          <div className="container-wide py-24">
            <div className="grid items-start gap-10 md:grid-cols-12">
              <div className="md:col-span-4">
                <p className="mb-3 text-xs tracking-[0.22em] text-primary uppercase">
                  Demo
                </p>
                <h2 className="font-display text-4xl leading-tight md:text-5xl">
                  Switch the mode.
                  <br />
                  Watch the piece change.
                </h2>
                <p className="mt-5 leading-relaxed text-muted-foreground">
                  This isn&apos;t a CSS toggle. Each block in the piece declares
                  which reading modes it belongs to. Switching modes literally
                  re-renders different content from the same source.
                </p>
                <Button asChild variant="link" className="mt-4 px-0">
                  <Link href="/docs">See how blocks work →</Link>
                </Button>
              </div>
              <div className="md:col-span-8">
                <ModeDemo />
              </div>
            </div>
          </div>
        </section>

        {/* CAPABILITIES GRID */}
        <section className="hairline-t">
          <div className="container-wide py-24">
            <div className="mb-12 flex flex-wrap items-end justify-between gap-6">
              <div>
                <p className="mb-3 text-xs tracking-[0.22em] text-primary uppercase">
                  Capabilities
                </p>
                <h2 className="max-w-2xl font-display text-4xl leading-tight md:text-5xl">
                  A creator OS, not a CMS.
                </h2>
              </div>
              <p className="max-w-md text-muted-foreground">
                Every layer is shaped like the work — typed blocks, branches,
                bundles, debates, and a thinking archive.
              </p>
            </div>
            <div className="grid gap-px overflow-hidden rounded-xl border border-border/60 bg-border/60 md:grid-cols-2 lg:grid-cols-3">
              {FEATURE_BLOCKS.map((f) => {
                const Icon = f.icon
                return (
                  <div key={f.label} className="surface flex flex-col p-7">
                    <Icon className="mb-5 size-5 text-primary" />
                    <p className="text-xs tracking-[0.18em] text-muted-foreground uppercase">
                      {f.label}
                    </p>
                    <h3 className="mt-2 font-display text-xl">{f.title}</h3>
                    <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                      {f.body}
                    </p>
                  </div>
                )
              })}
            </div>
          </div>
        </section>

        {/* WORKFLOW */}
        <section className="hairline-t">
          <div className="container-wide py-24">
            <p className="mb-3 text-xs tracking-[0.22em] text-primary uppercase">
              Workflow
            </p>
            <h2 className="max-w-3xl font-display text-4xl leading-tight md:text-5xl">
              Five steps from blank canvas to bundled product.
            </h2>
            <ol className="mt-14 space-y-px">
              {STEPS.map((s) => (
                <li
                  key={s.n}
                  className="hairline-t last:hairline-b grid gap-6 py-8 md:grid-cols-12"
                >
                  <div className="font-mono text-sm text-primary md:col-span-2">
                    {s.n}
                  </div>
                  <h3 className="font-display text-2xl leading-tight md:col-span-4">
                    {s.title}
                  </h3>
                  <p className="leading-relaxed text-muted-foreground md:col-span-6">
                    {s.body}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* QUOTES */}
        <section className="hairline-t">
          <div className="container-wide py-24">
            <p className="mb-3 text-xs tracking-[0.22em] text-primary uppercase">
              Field notes
            </p>
            <h2 className="mb-12 font-display text-4xl md:text-5xl">
              What early creators say.
            </h2>
            <div className="grid gap-6 md:grid-cols-3">
              {QUOTES.map((q) => (
                <figure
                  key={q.a}
                  className="surface flex flex-col rounded-lg border border-border/60 p-7"
                >
                  <blockquote className="flex-1 font-display text-xl leading-snug">
                    &ldquo;{q.q}&rdquo;
                  </blockquote>
                  <figcaption className="mt-6 text-xs tracking-[0.18em] text-muted-foreground uppercase">
                    — {q.a}
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ TEASER */}
        <section className="hairline-t">
          <div className="container-wide grid gap-10 py-24 md:grid-cols-12">
            <div className="md:col-span-4">
              <p className="mb-3 text-xs tracking-[0.22em] text-primary uppercase">
                FAQ
              </p>
              <h2 className="font-display text-4xl leading-tight">
                Common questions, short answers.
              </h2>
              <Button asChild variant="link" className="mt-4 px-0">
                <Link href="/docs">Full documentation →</Link>
              </Button>
            </div>
            <dl className="space-y-px md:col-span-8">
              {FAQ.map((f) => (
                <div key={f.q} className="hairline-t last:hairline-b py-6">
                  <dt className="mb-2 font-display text-xl">{f.q}</dt>
                  <dd className="leading-relaxed text-muted-foreground">
                    {f.a}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* FINAL CTA */}
        <section className="hairline-t">
          <div className="container-wide py-28 text-center">
            <Zap className="mx-auto mb-6 size-6 text-primary" />
            <h2 className="mx-auto max-w-3xl font-display text-4xl leading-[1.05] md:text-6xl">
              The publishing surface for what you actually know.
            </h2>
            <p className="mx-auto mt-6 max-w-xl text-lg text-muted-foreground">
              Free to write. Paid when you sell. Sovereign by default.
            </p>
            <div className="mt-10 flex flex-wrap justify-center gap-3">
              <Button asChild size="lg">
                <Link href="/signup">Open a studio</Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/pricing">See pricing</Link>
              </Button>
              <Button asChild size="lg" variant="ghost">
                <Link href="/docs">
                  <BookOpen className="mr-2 size-4" /> Read the docs
                </Link>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
