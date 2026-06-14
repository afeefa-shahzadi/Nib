import { Button } from "@/components/ui/button"
import Link from "next/link"
import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Contact — Mycelium",
  description: "Get in touch with the Mycelium team.",
}

export default function Contact() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <main className="flex-1">
        <section className="container-wide max-w-3xl pt-24 pb-16">
          <p className="text-xs tracking-[0.2em] text-primary uppercase">
            Contact
          </p>
          <h1 className="mt-4 font-display text-5xl leading-[1.03] md:text-7xl">
            We&apos;d love to hear from you.
          </h1>
          <div className="mt-10 space-y-6 text-lg leading-relaxed text-foreground/85">
            <p>
              Whether you have a question about our pricing, need help setting
              up your studio, or just want to chat about the future of
              publishing, we&apos;re here for it.
            </p>
            <p>
              Reach out to us via email and we&apos;ll get back to you as soon as
              possible.
            </p>
            <div className="mt-8">
              <Button asChild size="lg">
                <Link href="mailto:hello@mycelium.app">Email Us</Link>
              </Button>
            </div>

            <h2 className="mt-16 mb-4 font-display text-3xl">
              Follow our journey
            </h2>
            <p>
              We&apos;re building in public. Follow us on social media to see behind
              the scenes and get the latest updates.
            </p>
            <ul className="mt-4 list-disc space-y-2 pl-5">
              <li>
                <Link
                  href="https://twitter.com/mycelium"
                  className="text-primary hover:underline"
                >
                  Twitter / X
                </Link>
              </li>
              <li>
                <Link
                  href="https://github.com/mycelium"
                  className="text-primary hover:underline"
                >
                  GitHub
                </Link>
              </li>
              <li>
                <Link
                  href="https://linkedin.com/company/mycelium"
                  className="text-primary hover:underline"
                >
                  LinkedIn
                </Link>
              </li>
            </ul>
          </div>
        </section>
      </main>
    </div>
  )
}
