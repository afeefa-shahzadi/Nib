 
import { useEffect, useRef } from "react"
import { driver } from "driver.js"
import "driver.js/dist/driver.css"

export function useComposerTour(autoStart = true) {
  const driverRef = useRef<ReturnType<typeof driver> | null>(null)

  useEffect(() => {
    // Initialize the driver instance
    driverRef.current = driver({
      showProgress: true,
      animate: true,
      smoothScroll: true,
      allowClose: true,
      popoverClass: "theme-driver-popover",
      showButtons: ["next", "previous", "close"],
      doneBtnText: "Done",
      nextBtnText: "Next",
      prevBtnText: "Back",
      steps: [
        {
          popover: {
            title: "Welcome to Mycelium Composer! 🍄",
            description: "Let's take a quick tour of your new infinite canvas. This is where your ideas grow.",
          }
        },
        {
          element: "#tour-canvas",
          popover: {
            title: "The Canvas",
            description: "This is your main writing area. It's an infinite canvas where you can place text, images, and embeds anywhere.",
            side: "top",
            align: "center"
          }
        },
        {
          element: "#tour-block-create",
          popover: {
            title: "Creating Content",
            description: `Type '/' in an empty block to open the Slash Menu, or just start typing. Each paragraph or item is its own block.
<br/><br/>
<strong class="text-foreground">Available Block Types:</strong>
<ul class="mt-2 space-y-1 list-disc pl-4 text-xs text-muted-foreground">
  <li><b>Paragraph & Heading:</b> Standard text and structure.</li>
  <li><b>Image & Audio:</b> Insert rich media.</li>
  <li><b>Code:</b> Syntax-highlighted snippets.</li>
  <li><b>Quote & Callout:</b> Highlight important text.</li>
  <li><b>Mermaid & Flowchart:</b> Render diagrams natively.</li>
  <li><b>Thesis & Evidence:</b> Structure arguments.</li>
</ul>`,
            side: "right",
            align: "start"
          }
        },
        {
          element: "#tour-outline",
          popover: {
            title: "Outline & History",
            description: `Use the <b>Outline</b> tab to quickly navigate, reorder sections, and structure your thoughts.<br/><br/>Switch to the <b>History</b> tab to view past commits and restore previous versions of your piece.`,
            side: "right",
            align: "start"
          }
        },
        {
          element: "#tour-inspector",
          popover: {
            title: "Inspector & Archive",
            description: `Select any block to use the <b>Inspector</b> to tweak settings, change formats, see version history, or use AI to generate mode variants.<br/><br/>Switch to the <b>Archive</b> tab to search and reuse content from your past writing.`,
            side: "left",
            align: "start"
          }
        },
        {
          element: "#tour-meta",
          popover: {
            title: "Metadata & Publishing",
            description: "When you're ready, click here to add SEO tags, a cover image, and set up your monetization rules before hitting Publish.",
            side: "bottom",
            align: "end"
          }
        }
      ],
      onDestroyed: () => {
        // Mark as seen when the user closes or finishes the tour
        if (typeof window !== "undefined") {
          localStorage.setItem("mycelium:composer_tour_seen", "true")
        }
      }
    })

    // Auto-start if they haven't seen it — but only once the piece has loaded,
    // so the tour never fires over an error/"Piece not found" screen where its
    // target elements (#tour-canvas, etc.) don't exist.
    let timer: ReturnType<typeof setTimeout> | undefined
    if (autoStart && typeof window !== "undefined") {
      const hasSeenTour = localStorage.getItem("mycelium:composer_tour_seen")
      if (!hasSeenTour) {
        // Slight delay to allow DOM to render and stabilize
        timer = setTimeout(() => {
          driverRef.current?.drive()
        }, 500)
      }
    }

    return () => {
      if (timer) clearTimeout(timer)
      driverRef.current?.destroy()
    }
  }, [autoStart])

  const startTour = () => {
    if (driverRef.current) {
      driverRef.current.drive(0)
    }
  }

  return { startTour }
}
