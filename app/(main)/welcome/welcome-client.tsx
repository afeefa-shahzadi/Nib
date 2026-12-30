"use client"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { FollowButton } from "@/components/follow-button"
import { completeOnboarding } from "@/actions/onboarding"
import { errorText } from "@/lib/user-error"

type Writer = { id: string; handle: string; display_name: string | null; bio: string | null; avatar_url: string | null }

export function WelcomeClient({ writers, tags, next }: { writers: Writer[]; tags: string[]; next: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [followed, setFollowed] = useState(0)

  const finish = async () => {
    setBusy(true)
    try {
      await completeOnboarding()
      router.replace(next)
    } catch (e) {
      toast.error(errorText(e))
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="font-display text-3xl text-foreground">Welcome to Nib</h1>
      <p className="mt-2 text-muted-foreground">
        Follow a few writers so your Following feed has something in it. You can change this any time.
      </p>

      {tags.length > 0 && (
        <section className="mt-8" aria-labelledby="welcome-topics">
          <h2 id="welcome-topics" className="mb-3 font-display text-xl">Popular topics</h2>
          <ul className="flex flex-wrap gap-2">
            {tags.map((t) => (
              <li key={t}>
                <Link
                  href={`/feed?tag=${encodeURIComponent(t)}`}
                  className="inline-flex min-h-11 items-center rounded-full border px-4 text-sm hover:bg-accent/40"
                >
                  {t}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-8" aria-labelledby="welcome-writers">
        <h2 id="welcome-writers" className="mb-3 font-display text-xl">Writers to follow</h2>
        {writers.length === 0 ? (
          <p className="text-sm text-muted-foreground">No writers to suggest yet.</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border">
            {writers.map((w) => (
              <li key={w.id} className="flex items-center gap-3 p-4">
                <Avatar className="size-10">
                  {w.avatar_url && <AvatarImage src={w.avatar_url} alt="" />}
                  <AvatarFallback>{(w.display_name ?? w.handle).slice(0, 1).toUpperCase()}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <Link href={`/u/${w.handle}`} className="font-medium hover:underline">
                    {w.display_name ?? w.handle}
                  </Link>
                  {w.bio && <p className="line-clamp-1 text-sm text-muted-foreground">{w.bio}</p>}
                </div>
                <FollowButton
                  authorId={w.id}
                  authorHandle={w.handle}
                  className="min-h-11 w-fit"
                  onFollowChange={(f) => setFollowed((n) => Math.max(0, n + (f ? 1 : -1)))}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-8 flex flex-wrap justify-end gap-3">
        <Button variant="ghost" className="min-h-11" onClick={finish} disabled={busy}>
          Skip
        </Button>
        <Button className="min-h-11" onClick={finish} disabled={busy}>
          {followed ? `Continue (${followed} followed)` : "Continue"}
        </Button>
      </div>
    </main>
  )
}
