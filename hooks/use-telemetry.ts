"use client"

import { useCallback, useEffect, useRef } from "react"
import { recordTelemetry } from "@/actions/telemetry"
import { isFullRead, readPercent } from "@/lib/read-progress"

/** Stable session id for grouping a reader's events on this device. */
function getSessionId(): string {
  if (typeof window === "undefined") return "ssr"
  const KEY = "mycelium:tsid"
  let v = window.localStorage.getItem(KEY)
  if (!v) {
    v = `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
    try {
      window.localStorage.setItem(KEY, v)
    } catch {
      /* private mode */
    }
  }
  return v
}

interface UseReaderTelemetryOpts {
  pieceId: string
  mode: string
  articleRef: React.RefObject<HTMLElement | null>
}

/**
 * Records reader telemetry for a published piece:
 *  - one `view` per session-per-piece-per-mount
 *  - `mode_switch` whenever `mode` changes
 *  - `read_depth` at 25/50/75/100% scroll milestones, each fired once.
 *  - `full_read` once the end was reached and enough time has passed, in either order.
 * The server works out who the reader is from their session.
 */
export function useReaderTelemetry({
  pieceId,
  mode,
  articleRef,
}: UseReaderTelemetryOpts) {
  const recordFn = recordTelemetry
  const sessionRef = useRef<string>(
    typeof window === "undefined" ? "ssr" : getSessionId()
  )
  const sentDepthRef = useRef<Set<number>>(new Set())
  const lastModeRef = useRef<string | null>(null)
  const sentViewRef = useRef(false)

  type TMode = "skim" | "standard" | "expert" | "teach" | "debate"
  const asMode = useCallback((m: string | null | undefined): TMode | null => {
    return m === "skim" ||
      m === "standard" ||
      m === "expert" ||
      m === "teach" ||
      m === "debate"
      ? m
      : null
  }, [])

  const fire = useCallback(
    (
      event: "view" | "mode_switch" | "read_depth" | "share" | "full_read",
      extra: { mode?: string | null; depth?: number | null; timeSpentSeconds?: number } = {}
    ) => {
      try {
        void recordFn({
          data: {
            piece_id: pieceId,
            event,
            mode: asMode(extra.mode),
            depth: extra.depth ?? null,
            session: sessionRef.current,
            payload: extra.timeSpentSeconds !== undefined ? { timeSpentSeconds: extra.timeSpentSeconds } : null,
          },
        }).catch(() => {
          /* swallow */
        })
      } catch {
        /* never throw from telemetry */
      }
    },
    [recordFn, pieceId, asMode]
  )

  // view (once per mount)
  useEffect(() => {
    if (sentViewRef.current) return
    sentViewRef.current = true
    fire("view", { mode })
  }, [pieceId, fire, mode])

  // mode switch
  useEffect(() => {
    if (lastModeRef.current === null) {
      lastModeRef.current = mode
      return
    }
    if (lastModeRef.current !== mode) {
      lastModeRef.current = mode
      fire("mode_switch", { mode })
    }
  }, [mode, fire])

  // read depth — reset milestones per mode (different content layout)
  useEffect(() => {
    sentDepthRef.current = new Set()
  }, [mode, pieceId])

  useEffect(() => {
    let activeTimeMs = 0
    let lastTick = Date.now()
    let fullReadSent = false

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        activeTimeMs += (Date.now() - lastTick)
      }
      lastTick = Date.now()
      check() // someone who reached the end early is still reading
    }, 1000)

    const check = () => {
      const el = articleRef.current
      if (!el) return
      const pct = readPercent({
        height: el.scrollHeight,
        top: el.getBoundingClientRect().top,
        viewport: window.innerHeight,
      })
      const timeSpentSeconds = Math.round(activeTimeMs / 1000)

      for (const milestone of [25, 50, 75, 100]) {
        if (pct >= milestone && !sentDepthRef.current.has(milestone)) {
          sentDepthRef.current.add(milestone)
          fire("read_depth", { depth: milestone, mode, timeSpentSeconds } as Record<string, unknown>)
        }
      }
      if (
        !fullReadSent &&
        sentDepthRef.current.has(100) &&
        isFullRead({ words: el.innerText.split(/\s+/).length, seconds: timeSpentSeconds })
      ) {
        fullReadSent = true
        fire("full_read", { mode, timeSpentSeconds })
      }
    }
    check()
    window.addEventListener("scroll", check, { passive: true })
    return () => {
      window.removeEventListener("scroll", check)
      clearInterval(interval)
    }
  }, [articleRef, pieceId, fire, mode])

  return {
    recordShare: () => fire("share", { mode }),
  }
}
