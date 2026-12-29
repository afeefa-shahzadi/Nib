"use client"

import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { getMyAuthorGraph } from "@/actions/debate"
import { getMyProfile } from "@/actions/content"
import { RelationshipGraph } from "@/components/relationship-graph"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"

export default function GraphPage() {
  const profileQ = useQuery({
    queryKey: ["my-profile"],
    queryFn: () => getMyProfile(),
  })

  const graphQ = useQuery({
    queryKey: ["my-graph"],
    queryFn: () => getMyAuthorGraph(),
  })

  // The profile only labels nodes (with a fallback); it must not block the graph.
  const handle = profileQ.data?.handle ?? "creator"

  return (
    <div className="mx-auto w-full max-w-350 p-6 md:p-8">
      <div className="mb-6">
        <h1 className="font-display text-3xl text-foreground">Content graph</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          How your pieces connect: links between pieces, branches and reposts. Members-only and private work
          shows here too, marked, but not on your public profile.
        </p>
      </div>

      {graphQ.isLoading ? (
        <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading your graph">
          <Skeleton className="h-5 w-56" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-[min(600px,70vh)] w-full" />
        </div>
      ) : graphQ.isError || !graphQ.data ? (
        <div className="surface flex flex-col items-center gap-4 rounded-md p-8 text-center">
          <p className="text-sm text-muted-foreground">We couldn&apos;t load your graph.</p>
          <Button variant="outline" className="min-h-11 lg:h-11" onClick={() => graphQ.refetch()}>
            Try again
          </Button>
        </div>
      ) : (
        <RelationshipGraph
          handle={handle}
          pieces={graphQ.data.pieces}
          branches={graphQ.data.branches}
          relationships={graphQ.data.relationships}
          emptyState={
            <div className="surface flex flex-col items-center gap-4 rounded-md p-8 text-center">
              <div>
                <h2 className="font-display text-xl text-foreground">Publish a piece to see your graph</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Each published piece becomes a point here, joined to its branches, reposts and links.
                </p>
              </div>
              <Button asChild className="min-h-11 lg:h-11">
                <Link href="/studio/drafts">Go to pieces</Link>
              </Button>
            </div>
          }
          noConnectionsHint={
            <div className="surface flex flex-col gap-3 rounded-md p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-medium text-foreground">Connect your pieces</p>
                <p className="text-sm text-muted-foreground">
                  Add a branch to a piece to see how your ideas fork.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline" className="min-h-11 lg:h-11">
                  <Link href="/studio/branches">Branches</Link>
                </Button>
                <Button asChild variant="outline" className="min-h-11 lg:h-11">
                  <Link href="/studio/drafts">Pieces</Link>
                </Button>
              </div>
            </div>
          }
        />
      )}
    </div>
  )
}
