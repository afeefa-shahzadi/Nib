import { getReaderState, type ReaderState } from "@/actions/reader-state"

// Buttons that mount together ask within this window and share one request.
const WAIT = 50

let open: { authorIds: Set<string>; pieceIds: Set<string>; result: Promise<ReaderState> } | null = null

function ask(kind: "authorIds" | "pieceIds", id: string) {
  if (!open) {
    const batch = { authorIds: new Set<string>(), pieceIds: new Set<string>() }
    const result = new Promise((r) => setTimeout(r, WAIT)).then(() => {
      open = null
      return getReaderState({ authorIds: [...batch.authorIds], pieceIds: [...batch.pieceIds] })
    })
    open = { ...batch, result }
  }
  open[kind].add(id)
  return open.result
}

const found = <T,>(v: T | undefined): T => {
  if (!v) throw new Error("No state for this id")
  return v
}

export const readFollow = (authorId: string) => ask("authorIds", authorId).then((s) => found(s.follows[authorId]))
export const readClaps = (pieceId: string) => ask("pieceIds", pieceId).then((s) => found(s.claps[pieceId]))
