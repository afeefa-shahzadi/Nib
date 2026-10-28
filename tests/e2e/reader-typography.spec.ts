import { test, expect, type Page } from "@playwright/test"

// Task 16: long-form reader typography.
const PIECE = "/u/creator_demo/the-shape-of-attention"
const SHOTS = ".superpowers/sdd/2026-10-28-free-launch/shots/task-16"

async function open(page: Page, w: number, h: number) {
  await page.setViewportSize({ width: w, height: h })
  await page.addInitScript(() => {
    try { sessionStorage.setItem("subscribe_modal_shown", "1") } catch {}
  })
  await page.goto(PIECE)
  await page.getByRole("button", { name: "Essential only" }).click({ timeout: 3000 }).catch(() => {})
  const p = page.locator("article .prose", { hasText: "Attention is not a spotlight" }).first()
  await expect(p).toBeVisible()
  return p
}

for (const [w, h, size] of [[1280, 800, "20px"], [375, 812, "18px"]] as const) {
  test(`body typography at ${w}`, async ({ page }) => {
    const p = await open(page, w, h)
    const s = await p.evaluate((el) => {
      const c = getComputedStyle(el)
      const probe = document.createElement("span")
      probe.style.color = "var(--foreground)"
      document.body.appendChild(probe)
      const fg = getComputedStyle(probe).color
      probe.remove()
      return { ff: c.fontFamily, fs: c.fontSize, lh: parseFloat(c.lineHeight), color: c.color, fg, width: el.getBoundingClientRect().width }
    })
    expect(s.ff).toContain("Source Serif")
    expect(s.fs).toBe(size)
    expect(s.lh / parseFloat(s.fs)).toBeCloseTo(1.6, 1)
    expect(s.color).toBe(s.fg)
    if (w >= 1280) expect(s.width).toBeLessThanOrEqual(720)
    await page.screenshot({ path: `${SHOTS}/typography-${w}-dark.png` })
  })
}

test("aside is not beside the body below 1280; no H2 equals title", async ({ page }) => {
  for (const [w, h] of [[768, 1024], [1024, 768]]) {
    await open(page, w, h)
    const art = await page.locator("article").boundingBox()
    const aside = page.locator("main > div.sticky")
    expect(await aside.isVisible()).toBe(false)
    expect(art!.width).toBeGreaterThan(w * 0.6)
    await page.screenshot({ path: `${SHOTS}/layout-${w}-dark.png` })
  }
  await open(page, 1280, 800)
  expect(await page.locator("main > div.sticky").isVisible()).toBe(true)
  const title = (await page.locator("h1").first().innerText()).trim()
  const h2s = await page.locator("article h2").allInnerTexts()
  expect(h2s.map((t) => t.trim())).not.toContain(title)
  await page.screenshot({ path: `${SHOTS}/layout-1280-dark.png` })
})
