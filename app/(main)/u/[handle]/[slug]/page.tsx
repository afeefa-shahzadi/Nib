import { Suspense } from "react"
import { notFound } from "next/navigation"
import { getPieceBySlug } from "@/actions/content"
import { listRoomsForPiece } from "@/actions/debate"
import { getRelatedPieces, isSaved } from "@/actions/content"
import { listActiveBoosts } from "@/actions/monetization/payments"
import { getMyAccess } from "@/actions/payments"
import { tryGetViewerId } from "@/actions/content/helpers"
import { getMyProfile } from "@/actions/content"
import { ReaderClient } from "./reader-client"

export default async function ReaderPage({
  params,
}: {
  params: Promise<{ slug: string; handle: string }>
}) {
  const { slug } = await params
  const res = await getPieceBySlug({ data: { slug } })

  if (!res || !res.piece) {
    notFound()
  }

  const viewerId = await tryGetViewerId()

  const isFree = !res.blocks.some((b: Record<string, unknown>) => b.monetization_eligible === true)
  const shouldFetchBoosts = isFree && !res.piece.sponsorship_enabled

  const [rooms, related, boosts, accessData, savedData, profileData] = await Promise.all([
    listRoomsForPiece({ data: { content_object_id: res.piece.id } }).catch(
      () => []
    ),
    getRelatedPieces({ data: { piece_id: res.piece.id } }).catch(() => []),
    shouldFetchBoosts
      ? listActiveBoosts().catch(() => [])
      : Promise.resolve([]),
    viewerId
      ? getMyAccess().catch(() => ({ purchases: [], subscriptions: [] }))
      : Promise.resolve({ purchases: [], subscriptions: [] }),
    viewerId
      ? isSaved({ data: { content_object_id: res.piece.id } }).catch(() => ({
          saved: false,
        }))
      : Promise.resolve({ saved: false }),
    viewerId
      ? getMyProfile().catch(() => null)
      : Promise.resolve(null),
  ])

  let isAdult = false
  let hasDob = false
  if (profileData?.date_of_birth) {
    hasDob = true
    const dob = new Date(profileData.date_of_birth as string)
    const age = new Date().getFullYear() - dob.getFullYear()
    isAdult = age >= 18
  }

  let hasAccess = res.viewerHasAccess
  if (viewerId && accessData) {
    const ownsViaSub = (accessData.subscriptions as Record<string, unknown>[]).some(
      (s) => s.author_id === res.piece.author_id
    )
    const ownsViaPurchase = (accessData.purchases as Record<string, unknown>[]).some(
      (p) =>
        p.author_id === res.piece.author_id &&
        (p.content_object_id === res.piece.id || p.kind === "bundle")
    )
    hasAccess = hasAccess || ownsViaSub || ownsViaPurchase
  }

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: res.piece.title,
    description: res.piece.summary || "",
    author: {
      "@type": "Person",
      name: res.author?.display_name || "Author",
      url: `https://mycelium.com/u/${res.author?.handle}`,
    },
    datePublished: res.piece.published_at || res.piece.created_at,
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <Suspense>
        <ReaderClient
          piece={res.piece}
          blocks={res.blocks}
          branches={res.branches}
          author={res.author}
          prev={res.prev}
          next={res.next}
          viewerHasAccess={hasAccess}
          isAdult={isAdult}
          hasDob={hasDob}
          initialRooms={rooms as unknown as Parameters<typeof ReaderClient>[0]["initialRooms"]}
          initialRelated={related as unknown as Parameters<typeof ReaderClient>[0]["initialRelated"]}
          initialBoosts={boosts as Record<string, unknown>[]}
          initialSaved={savedData.saved}
          originalPiece={res.originalPiece}
          originalAuthor={res.originalAuthor}
          originalBlocks={res.originalBlocks}
          commentSources={res.commentSources}
        />
      </Suspense>
    </>
  )
}
