import { MetadataRoute } from "next"
import { createAdminClient } from "@/lib/supabase/server"
import { excludeNsfw } from "@/lib/nsfw"

export const dynamic = "force-dynamic"

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const supabase = await createAdminClient()

  // Get all published pieces
  const { data: pieces } = await excludeNsfw(
    supabase
      .from("content_objects")
      .select("slug, published_at, profiles!inner(handle)")
      .eq("status", "published")
      .eq("visibility", "public")
  )

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"

  const pieceEntries = (pieces || []).map((piece: { slug: string, published_at: string | null, profiles: { handle: string }[] }) => ({
    url: `${baseUrl}/u/${piece.profiles[0]?.handle}/${piece.slug}`,
    lastModified: piece.published_at
      ? new Date(piece.published_at)
      : new Date(),
    changeFrequency: "weekly" as const,
    priority: 0.8,
  }))

  return [
    {
      url: baseUrl,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${baseUrl}/about`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/contact`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    ...pieceEntries,
  ]
}
