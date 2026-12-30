/* eslint-disable @typescript-eslint/no-explicit-any */
"use server"
import { createAdminClient, createClient } from "@/lib/supabase/server"
import { excludeNsfw } from "@/lib/nsfw"
import { searchTerms, titlePattern, profileQuery } from "@/lib/search-query"
import { hiddenPeople } from "@/lib/blocks.server"
import { embed } from "ai"
import { createMistral } from "@ai-sdk/mistral"

const PIECE_COLUMNS = "id, title, slug, summary, author_id, published_at, tags, cover_image_url"

async function viewerId() {
  const { data } = await (await createClient()).auth.getUser()
  return data?.user?.id ?? null
}

// Looks in titles, summaries, topics and article text (search_pieces in the
// database skips anything members-only, paid or mature), then tops up with
// partial title matches and typo tolerance.
export async function searchPieces(args: { data?: any } = {}) {
  const supabaseAdmin = await createAdminClient()

  const __handler = async ({ data }: { data: { q: string } }) => {
    const q = data.q.trim().slice(0, 200)
    if (!q) return []

    let rows: Array<{
      id: string
      title: string
      slug: string
      summary: string | null
      author_id: string
      published_at: string | null
    }> = []

    // Adds pieces found by the database, in its order.
    const addByIds = async (ids: string[] | null) => {
      const seen = new Set(rows.map((r) => r.id))
      const fresh = (ids ?? []).filter((id) => !seen.has(id))
      if (!fresh.length) return
      const { data: found } = await excludeNsfw(
        supabaseAdmin.from("content_objects").select(PIECE_COLUMNS).in("id", fresh)
      )
      const byId = new Map((found ?? []).map((r) => [r.id as string, r]))
      for (const id of fresh) if (byId.has(id)) rows.push(byId.get(id) as (typeof rows)[number])
    }

    const terms = searchTerms(q)
    if (terms.length) {
      const { data: ids, error } = await supabaseAdmin.rpc("search_pieces", { terms, lim: 30 })
      if (error) console.error("[search]", error)
      await addByIds(ids as string[] | null)
    }

    // Fallback / supplement with ilike on title
    if (rows.length < 10) {
      const { data: ilikeData } = await excludeNsfw(
        supabaseAdmin
          .from("content_objects")
          .select(PIECE_COLUMNS)
          .eq("status", "published")
          .eq("visibility", "public")
      )
        .ilike("title", titlePattern(q))
        .order("published_at", { ascending: false })
        .limit(30)
      const seen = new Set(rows.map((r: { id: string }) => r.id))
      for (const r of ilikeData ?? []) if (!seen.has(r.id)) rows.push(r)
    }

    // Typo tolerance (pg_trgm).
    if (rows.length < 5) {
      const { data: ids } = await supabaseAdmin.rpc("search_pieces_fuzzy", { q, lim: 20 })
      await addByIds(ids as string[] | null)
    }

    const hidden = await hiddenPeople(supabaseAdmin, await viewerId())
    rows = rows.filter((r) => !hidden.has(r.author_id))

    const authorIds = Array.from(
      new Set(rows.map((r: { author_id: string }) => r.author_id))
    )
    const { data: authors } = authorIds.length
      ? await supabaseAdmin
          .from("profiles")
          .select("id, handle, display_name, avatar_url")
          .in("id", authorIds)
      : { data: [] as { id: string; handle: string; display_name: string; avatar_url: string | null }[] }
    const amap = new Map(
      (authors ?? []).map(
        (a: { id: string; handle: string | null; display_name: string; avatar_url: string | null }) => [
          a.id,
          a,
        ]
      )
    )

    return rows.map(
      (r: {
        id: string
        title: string
        slug: string
        summary: string | null
        author_id: string
        published_at: string | null
      }) => ({
        ...r,
        author: amap.get(r.author_id) ?? null,
      })
    )
  }
  return await __handler({ data: args?.data as { q: string } })
}

// Semantic search across all blocks using Mistral embeddings and pgvector
export async function semanticSearchBlocks(args: { data?: any } = {}) {
  const supabaseAdmin = await createAdminClient()

  const __handler = async ({ data }: { data: { q: string } }) => {
    const q = data.q.trim()
    if (!q) return []

    const key = process.env.MISTRAL_API_KEY
    if (!key) throw new Error("AI is not configured. Add MISTRAL_API_KEY.") // internal: stays masked in production

    const mistral = createMistral({ apiKey: key })

    // Generate embedding for the search query
    const { embedding } = await embed({
      model: mistral.embedding("mistral-embed"),
      value: q,
    })

    // Perform vector search via RPC
    const { data: blocks, error } = await supabaseAdmin.rpc("match_blocks", {
      query_embedding: embedding,
      match_threshold: 0.7,
      match_count: 15,
    })

    if (error || !blocks) {
      console.error("[search] Vector search failed:", error)
      return []
    }

    // Fetch the parent pieces for context
    const pieceIds = Array.from(
      new Set(
        blocks.map((b: { content_object_id: string }) => b.content_object_id)
      )
    )
    const { data: pieces } = pieceIds.length
      ? await excludeNsfw(
          supabaseAdmin
            .from("content_objects")
            .select("id, title, slug, author_id")
            .in("id", pieceIds)
            .eq("status", "published")
            .eq("visibility", "public")
        )
      : { data: [] }

    const pmap = new Map((pieces ?? []).map((p: { id: string }) => [p.id, p]))

    return blocks
      .map((b: { content_object_id: string; [key: string]: any }) => ({
        ...b,
        piece: pmap.get(b.content_object_id) ?? null,
      }))
      .filter((b: { piece: any }) => b.piece !== null)
  }
  return await __handler({ data: args?.data as { q: string } })
}

// Search for creator profiles (used for Network endorsements)
export async function searchProfiles(args: { data?: any } = {}) {
  const supabaseAdmin = await createAdminClient()

  const __handler = async ({ data }: { data: { q: string } }) => {
    const q = profileQuery(data.q)
    if (!q) return []

    const { data: profiles } = await supabaseAdmin
      .from("profiles")
      .select(
        "id, handle, display_name, avatar_url, bio, content_objects!content_objects_author_id_profiles_id_fk!inner(id)"
      )
      // Profiles link to pieces twice (author, pinned piece); name the author link.
      .eq("content_objects.status", "published")
      .or(`handle.ilike.%${q}%,display_name.ilike.%${q}%`)
      .limit(10)

    // Exact handle first ("nib" -> @nib), then the rest as returned.
    const lower = q.toLowerCase()
    profiles?.sort((a, b) => Number(b.handle?.toLowerCase() === lower) - Number(a.handle?.toLowerCase() === lower))

    // Strip out the content_objects field from the response
    const hidden = await hiddenPeople(supabaseAdmin, await viewerId())
    return (profiles || []).filter((p) => !hidden.has(p.id)).map((p) => ({
      id: p.id,
      handle: p.handle,
      display_name: p.display_name,
      avatar_url: p.avatar_url,
      bio: p.bio,
    }))
  }
  return await __handler({ data: args?.data as { q: string } })
}
