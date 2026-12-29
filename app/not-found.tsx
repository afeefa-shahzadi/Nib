import type { Metadata } from "next"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

export const metadata: Metadata = { title: "Page not found — Nib" }

// Root not-found: renders for any notFound() call and for any URL that matches
// no route in the app. Unknown /u/ profile and piece URLs are rewritten here
// by proxy.ts so they get a real 404 status.
export default function NotFound() {
  return (
    <main className="flex min-h-[80vh] items-center justify-center px-6 py-16">
      <div className="w-full max-w-md space-y-6 text-center">
        <div className="space-y-2">
          <p className="font-display text-6xl leading-none text-primary">404</p>
          <h1 className="font-display text-2xl font-semibold text-foreground">
            We couldn’t find that page
          </h1>
          <p className="text-sm text-muted-foreground">
            The link may be broken, or the page may have moved or been unpublished.
            Try searching for it.
          </p>
        </div>
        <form action="/search" className="flex gap-2" role="search">
          <Input name="q" placeholder="Search pieces and writers" aria-label="Search" className="min-h-11" />
          <Button type="submit" className="min-h-11">Search</Button>
        </form>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button asChild className="min-h-11">
            <Link href="/">Back home</Link>
          </Button>
          <Button asChild variant="outline" className="min-h-11">
            <Link href="/feed">Explore the feed</Link>
          </Button>
        </div>
      </div>
    </main>
  )
}
