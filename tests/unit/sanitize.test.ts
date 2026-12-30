// Reader-written HTML keeps text styling but can't position itself over the page.
import { test } from "node:test"
import assert from "node:assert/strict"
import { sanitize } from "@/components/block-renderer"

test("overlay classes are dropped", () => {
  const out = sanitize('<a class="fixed inset-0 z-50 md:absolute w-screen h-[100vh] bg-background text-primary" href="https://x.test">x</a>')
  assert.match(out, /class="bg-background text-primary"/)
})

test("mentions, links and highlights keep their look", () => {
  const cls = "bg-primary/20 text-primary font-medium rounded-sm px-1 cursor-pointer hover:bg-primary/30 transition-colors"
  assert.ok(sanitize(`<span class="${cls}">@ann</span>`).includes(`class="${cls}"`))
  assert.ok(sanitize('<a class="underline decoration-primary" href="/x">x</a>').includes("underline decoration-primary"))
  assert.ok(sanitize('<mark class="bg-warning/30 text-foreground rounded-sm px-0.5 highlight-marker">x</mark>').includes("px-0.5 highlight-marker"))
})
