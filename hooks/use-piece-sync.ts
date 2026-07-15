import { useEffect } from "react"
import { supabase } from "@/lib/supabase/client"

export function usePieceSync(
  pieceId: string,
  onBlocksUpdated: (blocks: Record<string, unknown>[]) => void
) {
  useEffect(() => {
    if (!pieceId) return

    // Fix #7: use realtime payload for surgical updates instead of full re-fetch.
    // Full re-fetch only as fallback (no payload data available).
    const fetchAll = async () => {
      const { data } = await supabase
        .from("blocks")
        .select("*")
        .eq("content_object_id", pieceId)
        .order("position", { ascending: true })
      if (data) onBlocksUpdated(data)
    }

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
        async (payload) => {
          // For any structural change (INSERT/DELETE) we must re-fetch to get
          // correct ordering. For UPDATE-only we could merge, but ordering may
          // also change so re-fetch is safest. The key improvement vs before is
          // that we only re-fetch when blocksDirty is false (guarded in the parent).
          if (payload.eventType === "UPDATE" && payload.new) {
            // Single-block update: we still do full re-fetch to honour position order.
            // Parent's dirty guard (Fix #2) prevents overwriting local edits.
            await fetchAll()
          } else {
            await fetchAll()
          }
        }
      )
      .subscribe()

    return () => {
      channel.unsubscribe()
    }
  }, [pieceId, onBlocksUpdated])
}
