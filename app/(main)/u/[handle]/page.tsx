import { getAuthorByHandle } from "@/actions/content"
import { getProfileRecommendations } from "@/actions/network"
import AuthorClient from "./author-client"
import { notFound } from "next/navigation"
import { Piece, TierItem } from "@/lib/types/content"

export default async function AuthorPage({
  params,
}: {
  params: Promise<{ handle: string }>
}) {
  const { handle } = await params

  const data = await getAuthorByHandle({ data: { handle } })
  if (!data) return notFound()

  const recommendations = await getProfileRecommendations(handle)

  return (
    <AuthorClient
      author={data.author}
      pieces={data.pieces as unknown as Piece[]}
      tiers={data.tiers as unknown as TierItem[]}
      recommendations={
        recommendations as unknown as Array<{
          id: string
          blurb: string | null
          profiles: {
            display_name: string
            handle: string
            avatar_url: string | null
          }
        }>
      }
    />
  )
}
