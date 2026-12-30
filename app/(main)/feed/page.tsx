import { createClient } from "@/lib/supabase/server"
import { getFollowingFeed, getMyDiscoverFeed } from "@/actions/social"
import { getReaderPreferences } from "@/actions/preferences"
import { cachedDiscoverFeed } from "@/lib/public-cache"
import { FeedClient } from "./feed-client"
import { ComponentProps } from "react"

export default async function FeedPage({ searchParams }: { searchParams: Promise<{ tag?: string; topics?: string }> }) {
  const params = await searchParams
  const tag = params.tag?.slice(0, 50) || undefined
  const supabase = await createClient()
  const {
    data: { session },
  } = await supabase.auth.getSession()

  const signedIn = !!session

  // Fetch initial data in parallel
  const [followingRes, discoverRes, prefs] = await Promise.all([
    signedIn ? getFollowingFeed() : Promise.resolve(null),
    // Signed in, it leaves out people the reader muted or blocked.
    signedIn ? getMyDiscoverFeed() : cachedDiscoverFeed(),
    signedIn ? getReaderPreferences() : null,
  ])
  const myTopics = prefs?.topics ?? []
  const mineRes = myTopics.length ? await getMyDiscoverFeed({ data: { mine: true } }) : null

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <main className="container-wide flex-1 pt-16 pb-12 md:pt-24">
        <header className="mb-8">
          <h1 className="font-display text-4xl leading-[1.05] sm:text-5xl">What&apos;s new on Nib</h1>
          <p className="mt-4 max-w-[38rem] text-lg leading-relaxed text-muted-foreground">
            {signedIn
              ? "New pieces from writers you follow, and from everyone else."
              : "New pieces from writers on Nib. Sign in to follow the ones you like."}
          </p>
        </header>

        {/* key: a topic link to /feed?tag=x from a card remounts with the new tag. */}
        <FeedClient
          key={tag ?? ""}
          signedIn={signedIn}
          initialTag={tag}
          myTopics={myTopics}
          editTopics={signedIn && params.topics === "edit"}
          initialMine={mineRes as ComponentProps<typeof FeedClient>["initialMine"]}
          initialFollowing={
            followingRes as ComponentProps<
              typeof FeedClient
            >["initialFollowing"]
          }
          initialDiscover={
            discoverRes as ComponentProps<typeof FeedClient>["initialDiscover"]
          }
        />
      </main>
    </div>
  )
}
