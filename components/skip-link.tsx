"use client"

export function SkipLink() {
  return (
    <a
      href="#main"
      onClick={(e) => {
        const main = document.querySelector<HTMLElement>("main") ?? document.querySelector<HTMLElement>("h1")
        if (!main) return
        e.preventDefault()
        main.tabIndex = -1
        main.style.outline = "none"
        main.focus()
      }}
      className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-200 focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-md focus:bg-primary focus:px-4 focus:text-sm focus:font-medium focus:text-primary-foreground"
    >
      Skip to content
    </a>
  )
}
