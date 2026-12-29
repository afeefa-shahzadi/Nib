import Link from "next/link"
import { BookOpen } from "lucide-react"
import type { ContinueItem } from "@/lib/reading-history.server"

export function ContinueReading({ items }: { items: ContinueItem[] }) {
  if (!items.length) return null
  return (
    <section className="mb-10" aria-labelledby="continue-reading">
      <h2 id="continue-reading" className="mb-3 font-display text-xl text-foreground">
        Continue reading
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {items.map((p) => (
          <li key={p.id}>
            <Link
              href={p.href}
              className="surface flex min-h-11 items-start gap-2 rounded-lg p-4 text-sm text-foreground hover:bg-accent/40"
            >
              <BookOpen className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="line-clamp-2">{p.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
