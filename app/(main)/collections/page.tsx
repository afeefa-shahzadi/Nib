"use client"

import { useEffect, useState } from "react"
import { listPublicCollections } from "@/actions/monetization"
import { Library } from "lucide-react"
import Image from "next/image"
import Link from "next/link"
import { CollectionRow } from "@/lib/types/content"

export default function CollectionsPage() {
  const fn = listPublicCollections
  const [rows, setRows] = useState<CollectionRow[]>([])
  useEffect(() => {
    fn()
      .then((res) => setRows(res as CollectionRow[]))
      .catch(() => {})
  }, [fn])

  return (
    <main className="mx-auto max-w-5xl px-6 py-16">
      <header className="mb-10">
        <p className="inline-flex items-center gap-2 text-xs tracking-[0.25em] text-muted-foreground uppercase">
          <Library className="size-3.5" /> Curated reading
        </p>
        <h1 className="mt-3 font-display text-4xl md:text-5xl">Collections</h1>
        <p className="mt-2 max-w-xl text-muted-foreground">
          Hand-picked reading paths by curators across Mycelium.
        </p>
      </header>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No collections yet. Be the first — head to Studio.
        </p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {rows.map((c) => (
            <li key={c.id}>
              <Link
                href={`/collections/${c.id}`}
                className="surface block border-transparent p-4 transition-colors hover:border-border/60"
              >
                {c.cover_url && (
                  <Image
                    src={c.cover_url}
                    alt=""
                    width={800}
                    height={128}
                    className="mb-3 h-32 w-full rounded object-cover"
                  />
                )}
                <h2 className="font-display text-xl">{c.title}</h2>
                {c.description && (
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                    {c.description}
                  </p>
                )}
                <p className="mt-3 text-xs text-muted-foreground">
                  by {c.curator?.display_name ?? "anon"}
                  {c.price_paise > 0 && (
                    <span className="ml-2 text-primary">
                      · ₹{c.price_paise / 100}
                    </span>
                  )}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
