import { useEffect, useState } from "react"
import * as Y from "yjs"
import * as awarenessProtocol from "y-protocols/awareness"
import { supabase } from "@/lib/supabase/client"

export function useYjsSupabase(pieceId: string, yDoc: Y.Doc | null) {
  const [awareness, setAwareness] = useState<awarenessProtocol.Awareness | null>(null)
  const [connected, setConnected] = useState(false)

  useEffect(() => {
    if (!pieceId || !yDoc) return

    const awarenessInst = new awarenessProtocol.Awareness(yDoc)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAwareness(awarenessInst)

    const channel = supabase.channel(`yjs-${pieceId}`, {
      config: {
        broadcast: { ack: false },
      },
    })

    const onUpdate = (update: Uint8Array, origin: unknown) => {
      if (origin !== "supabase") {
        channel.send({
          type: "broadcast",
          event: "yjs-update",
          payload: {
            update: Array.from(update),
          },
        })
      }
    }

    const onAwarenessUpdate = (
      {
        added,
        updated,
        removed,
      }: { added: number[]; updated: number[]; removed: number[] },
      origin: unknown
    ) => {
      if (origin !== "supabase") {
        const changedClients = added.concat(updated, removed)
        const update = awarenessProtocol.encodeAwarenessUpdate(awarenessInst, changedClients)
        channel.send({
          type: "broadcast",
          event: "yjs-awareness",
          payload: {
            update: Array.from(update),
          },
        })
      }
    }

    yDoc.on("update", onUpdate)
    awarenessInst.on("update", onAwarenessUpdate)

    channel
      .on("broadcast", { event: "yjs-update" }, ({ payload }) => {
        try {
          const update = new Uint8Array(payload.update)
          Y.applyUpdate(yDoc, update, "supabase")
        } catch (e) {
          console.error("Failed to apply yjs update", e)
        }
      })
      .on("broadcast", { event: "yjs-awareness" }, ({ payload }) => {
        try {
          const update = new Uint8Array(payload.update)
          awarenessProtocol.applyAwarenessUpdate(awarenessInst, update, "supabase")
        } catch (e) {
          console.error("Failed to apply yjs awareness", e)
        }
      })
      .on("broadcast", { event: "yjs-sync-request" }, () => {
        // Someone joined and wants full state
        const stateVector = Y.encodeStateAsUpdate(yDoc)
        channel.send({
          type: "broadcast",
          event: "yjs-update",
          payload: {
            update: Array.from(stateVector),
          },
        })
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setConnected(true)
          // Request initial sync
          channel.send({
            type: "broadcast",
            event: "yjs-sync-request",
            payload: {},
          })
        } else {
          setConnected(false)
        }
      })

    return () => {
      yDoc.off("update", onUpdate)
      awarenessInst.off("update", onAwarenessUpdate)
      awarenessInst.destroy()
      channel.unsubscribe()
    }
  }, [pieceId, yDoc])

  return { awareness, connected }
}
