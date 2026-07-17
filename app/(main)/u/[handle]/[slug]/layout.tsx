import { Metadata } from "next"
import { getPieceBySlug } from "@/actions/content"

type Props = {
  params: Promise<{ handle: string; slug: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle, slug } = await params
  try {
    const data = await getPieceBySlug({ data: { slug } })
    if (!data) return { title: "Mycelium" }
    // Don't leak NSFW title/summary into OG tags scraped by embeds/crawlers.
    if (data.piece.is_nsfw)
      return { title: "Mycelium", robots: { index: false } }
    return {
      title: `${data.piece.title} — Mycelium`,
      description: data.piece.summary ?? undefined,
      openGraph: {
        title: data.piece.title,
        description: data.piece.summary ?? undefined,
        type: "article",
        url: `/u/${handle}/${slug}`,
      },
      alternates: {
        canonical: `/u/${handle}/${slug}`,
      },
    }
  } catch {
    return { title: "Mycelium" }
  }
}

export default async function Layout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ handle: string; slug: string }>
}) {
  const { handle, slug } = await params
  let jsonLd = null
  try {
    const data = await getPieceBySlug({ data: { slug } })
    if (data && !data.piece.is_nsfw) {
      jsonLd = {
        "@context": "https://schema.org",
        "@type": "Article",
        headline: data.piece.title,
        description: data.piece.summary ?? undefined,
        datePublished: data.piece.published_at ?? undefined,
        author: data.author
          ? { "@type": "Person", name: data.author.display_name }
          : undefined,
        url: `https://mycelium.app/u/${handle}/${slug}`,
      }
    }
  } catch {}

  return (
    <>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      )}
      {children}
    </>
  )
}
