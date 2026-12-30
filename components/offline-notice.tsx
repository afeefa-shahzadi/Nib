"use client"

import { useEffect } from "react"
import { toast } from "sonner"

const ID = "offline"

/**
 * Says so when the connection drops, and keeps the page open: a link followed offline makes Next fall
 * back to a full page load, which swaps the article for the browser's error page.
 */
export function OfflineNotice() {
  useEffect(() => {
    let allowed = false // "Open anyway", for browsers that wrongly report being offline
    const show = (href?: string) =>
      toast.warning("You're offline", {
        id: ID,
        duration: Infinity,
        description: href
          ? "We kept this page open so you don't lose it. Try the link again once you're back online."
          : "You can keep reading. Follows, claps and saves need a connection.",
        action: href
          ? {
              label: "Open anyway",
              onClick: () => {
                allowed = true
                window.location.assign(href)
              },
            }
          : undefined,
      })
    const offline = () => show()
    const online = () => toast.dismiss(ID)

    const onClick = (e: MouseEvent) => {
      if (navigator.onLine || allowed || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>("a[href]")
      if (!a || !/^https?:$/.test(a.protocol) || a.hasAttribute("download") || (a.target && a.target !== "_self")) return
      if (a.hash && a.href.split("#")[0] === window.location.href.split("#")[0]) return // a jump within the page
      e.preventDefault() // next/link leaves a prevented click alone
      show(a.href)
    }
    // Moves made from code, such as changing reading mode, end in the same full load. Where the browser
    // has the Navigation API, stop that load.
    const nav = (window as unknown as { navigation?: EventTarget }).navigation
    const onNavigate = (e: Event) => {
      const { destination, downloadRequest } = e as Event & { destination: { url: string; sameDocument: boolean }; downloadRequest: string | null }
      if (navigator.onLine || allowed || destination.sameDocument || downloadRequest !== null || !e.cancelable) return
      if (!/^https?:/.test(destination.url)) return
      e.preventDefault()
      show(destination.url)
    }

    if (!navigator.onLine) offline()
    window.addEventListener("offline", offline)
    window.addEventListener("online", online)
    window.addEventListener("click", onClick, true)
    nav?.addEventListener("navigate", onNavigate)
    return () => {
      window.removeEventListener("offline", offline)
      window.removeEventListener("online", online)
      window.removeEventListener("click", onClick, true)
      nav?.removeEventListener("navigate", onNavigate)
    }
  }, [])
  return null
}
