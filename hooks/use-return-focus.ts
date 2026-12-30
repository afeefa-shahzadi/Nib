import { useRef } from "react"

type Handler = ((e: Event) => void) | undefined

/**
 * Radix only returns focus to a dialog's own Trigger. Dialogs opened from code have none, so closing
 * them dropped keyboard and screen reader users at the top of the page. Remember what opened it.
 */
export function useReturnFocus(props: { onOpenAutoFocus?: Handler; onCloseAutoFocus?: Handler }) {
  const opener = useRef<HTMLElement | null>(null)
  return {
    onOpenAutoFocus: (e: Event) => {
      const from = document.activeElement as HTMLElement | null
      // A menu item is gone by the time the dialog closes; go back to the button that opened the menu.
      const menu = from?.closest("[role=menu]")?.getAttribute("aria-labelledby")
      opener.current = menu ? document.getElementById(menu) : from
      props.onOpenAutoFocus?.(e)
    },
    onCloseAutoFocus: (e: Event) => {
      props.onCloseAutoFocus?.(e)
      const el = opener.current
      if (e.defaultPrevented || !el?.isConnected || el === document.body) return
      e.preventDefault()
      el.focus()
    },
  }
}
