import { useEffect } from "react"
import { supabase } from "@/lib/supabase/client"

export function usePieceSync(
  pieceId: string,
  onBlocksUpdated: (blocks: Record<string, unknown>[]) => void
) {
  useEffect(() => {
    if (!pieceId) return

    // Listen to changes on the blocks table for this piece
    const channel = supabase
      .channel(`piece-sync:${pieceId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "blocks",
          filter: `content_object_id=eq.${pieceId}`,
        },
        async () => {
          // A block was inserted, updated, or deleted by a co-author.
          // To ensure correct ordering, we'll just fetch the whole list of blocks again.
          const { data } = await supabase
            .from("blocks")
            .select("*")
            .eq("content_object_id", pieceId)
            .order("position", { ascending: true })

          if (data) {
            onBlocksUpdated(data)
          }
        }
      )
      .subscribe()

    return () => {
      channel.unsubscribe()
    }
  }, [pieceId, onBlocksUpdated])
}
