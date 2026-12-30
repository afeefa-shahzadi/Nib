"use server"
import { createAdminClient, createClient } from "@/lib/supabase/server"
import { getPieceClapStats } from "@/actions/claps"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ids = (v: unknown, max: number) =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && UUID.test(x)))].slice(0, max) : []

export type ReaderState = {
  follows: Record<string, { followers: number; following: boolean }>
  claps: Record<string, { total: number; mine: number }>
}

// Everything the follow and clap buttons on a page need, in one request: Next sends server actions one
// after another, so a request per button made them queue. Use it through lib/reader-state.
export async function getReaderState(input: { authorIds: string[]; pieceIds: string[] }): Promise<ReaderState> {
  const authorIds = ids(input?.authorIds, 100)
  const pieceIds = ids(input?.pieceIds, 10)
  const db = await createAdminClient()
  const { data: auth } = await (await createClient()).auth.getUser()
  const me = auth?.user?.id

  const [mine, counts, myClaps, totals] = await Promise.all([
    me && authorIds.length ? db.from("follows").select("author_id").eq("follower_id", me).in("author_id", authorIds) : null,
    Promise.all(authorIds.map((id) => db.from("follows").select("*", { count: "exact", head: true }).eq("author_id", id))),
    me && pieceIds.length ? db.from("piece_claps").select("piece_id, count").eq("user_id", me).in("piece_id", pieceIds) : null,
    Promise.all(pieceIds.map((id) => getPieceClapStats({ data: { piece_id: id } }))),
  ])
  // A failed read must not look like "not following" or "no claps": the next save would act on it.
  const error = mine?.error ?? myClaps?.error
  if (error) {
    console.error("[reader-state]", error)
    throw new Error("Couldn't read follow and clap state") // internal: stays masked in production
  }
  const followed = new Set(mine?.data?.map((r) => r.author_id))
  const clapped = new Map(myClaps?.data?.map((r) => [r.piece_id, r.count]))
  return {
    follows: Object.fromEntries(authorIds.map((id, i) => [id, { followers: counts[i].count ?? 0, following: followed.has(id) }])),
    claps: Object.fromEntries(pieceIds.map((id, i) => [id, { total: totals[i].total, mine: clapped.get(id) ?? 0 }])),
  }
}
