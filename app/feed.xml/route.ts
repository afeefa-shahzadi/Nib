import { createAdminClient } from "@/lib/supabase/server"
import { excludeNsfw } from "@/lib/nsfw"

export const dynamic = "force-dynamic"

export async function GET() {
  const supabase = await createAdminClient()

  const { data: pieces } = await excludeNsfw(
    supabase
      .from("content_objects")
      .select(
        "title, summary, slug, published_at, profiles!inner(handle, display_name)"
      )
      .eq("status", "published")
      .eq("visibility", "public")
      .order("published_at", { ascending: false })
      .limit(50)
  )

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"

  const items = (pieces || [])
    .map(
      (piece: { title: string, slug: string, published_at: string | null, summary: string | null, profiles: { handle: string, display_name: string }[] }) => `
    <item>
      <title><![CDATA[${piece.title}]]></title>
      <link>${baseUrl}/u/${piece.profiles[0]?.handle}/${piece.slug}</link>
      <guid>${baseUrl}/u/${piece.profiles[0]?.handle}/${piece.slug}</guid>
      <pubDate>${piece.published_at ? new Date(piece.published_at).toUTCString() : new Date().toUTCString()}</pubDate>
      <description><![CDATA[${piece.summary || ""}]]></description>
      <author>${piece.profiles[0]?.display_name}</author>
    </item>
  `
    )
    .join("")

  const rss = `<?xml version="1.0" encoding="UTF-8" ?>
  <rss version="2.0">
    <channel>
      <title>Mycelium Feed</title>
      <link>${baseUrl}</link>
      <description>Latest pieces from Mycelium</description>
      ${items}
    </channel>
  </rss>`

  return new Response(rss, {
    headers: {
      "Content-Type": "text/xml",
      "Cache-Control": "s-maxage=3600, stale-while-revalidate=86400",
    },
  })
}
