"use client"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { FollowButton } from "@/components/follow-button"
import { completeOnboarding } from "@/actions/onboarding"
import { setReaderPreferences } from "@/actions/preferences"
import { TopicPicker } from "@/components/topic-picker"
import { errorText } from "@/lib/user-error"

type Writer = { id: string; handle: string; display_name: string | null; bio: string | null; avatar_url: string | null }

export function WelcomeClient({ writers, tags, next }: { writers: Writer[]; tags: string[]; next: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [topics, setTopics] = useState<string[]>([])

  const finish = async (keep: boolean) => {
    setBusy(true)
    try {
      if (keep && topics.length) await setReaderPreferences({ topics })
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
        Pick what you like to read and follow a few writers. We use it to choose what your feed shows first, and you can change it any time.
      </p>

      {tags.length > 0 && (
        <section className="mt-8" aria-labelledby="welcome-topics">
          <h2 id="welcome-topics" className="mb-3 font-display text-xl">Topics you like</h2>
          <TopicPicker options={tags} value={topics} onChange={setTopics} />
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
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-8 flex flex-wrap justify-end gap-3">
        <Button variant="ghost" className="min-h-11" onClick={() => finish(false)} disabled={busy}>
          Skip
        </Button>
        <Button className="min-h-11" onClick={() => finish(true)} disabled={busy}>
          Continue
        </Button>
      </div>
    </main>
  )
}
