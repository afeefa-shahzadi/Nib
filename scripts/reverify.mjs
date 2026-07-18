// Re-capture only the routes touched by the C1/M1/M2/C3 fixes -> screenshots/_after/.
// Before set stays in screenshots/<type>/<size>/. Same slug() so files line up 1:1.
import { chromium } from "@playwright/test"
import { mkdir } from "node:fs/promises"

const BASE = "http://localhost:3000"
const OUT = "screenshots/_after"
const PASSWORD = "Passw0rd!demo"
const SIZES = { md: 768, lg: 1024, xl: 1280 }
const HANDLE = "creator_demo"
const PIECE = "the-shape-of-attention"

// C1 sidebar overlap + M1 md squeeze: the studio routes the reviews flagged.
const STUDIO = [
  "/studio", "/studio/earnings", "/studio/network", "/studio/quests",
  "/studio/leaderboard", "/studio/settings", "/studio/notifications",
]
const PIECE_ROUTE = `/u/${HANDLE}/${PIECE}`

const PLAN = {
  // anon: M2 docs rate + C3 modal must still pop for guests (sanity).
  anon: { email: null, role: null, routes: ["/docs", PIECE_ROUTE] },
  // reader: C3 modal must NOT pop for logged-in reader.
  reader: { email: "reader@demo.test", role: "reader", routes: [PIECE_ROUTE] },
  // creator/admin: C1+M1 studio layout, M2 earnings rate.
  creator: { email: "creator@demo.test", role: "creator", routes: STUDIO },
  admin: { email: "admin@demo.test", role: "creator", routes: STUDIO },
}

const slug = (r) => r.replace(/^\//, "").replace(/\//g, "_").replace(/[^\w-]/g, "-")
const CONSENT = { essential: true, analytics: false, marketing: false }
async function dismissBanner(ctx) {
  await ctx.addInitScript((c) => { try { localStorage.setItem("cookie_preferences", JSON.stringify(c)) } catch {} }, CONSENT)
}

async function login(browser, email, role) {
  const ctx = await browser.newContext()
  await dismissBanner(ctx)
  const page = await ctx.newPage()
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" })
  await page.getByText(role === "reader" ? "I'm a reader" : "I'm an author").click({ timeout: 5000 })
  await page.fill("#email", email)
  await page.fill("#password", PASSWORD)
  await page.click('button[type="submit"]')
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 }).catch(() => {})
  await page.waitForTimeout(1500)
  const state = await ctx.storageState()
  await ctx.close()
  return state
}

async function shoot(browser, type, routes, storageState) {
  for (const [size, width] of Object.entries(SIZES)) {
    const ctx = await browser.newContext({ storageState, viewport: { width, height: 900 }, deviceScaleFactor: 1 })
    await dismissBanner(ctx)
    const page = await ctx.newPage()
    const dir = `${OUT}/${type}/${size}`
    await mkdir(dir, { recursive: true })
    for (const route of routes) {
      const file = `${dir}/${slug(route)}.png`
      try {
        await page.goto(`${BASE}${route}`, { waitUntil: "networkidle", timeout: 30000 })
        // Let the 500ms subscribe-modal timer + any auto-popups settle so the
        // capture reflects steady state (modal present-or-not is the thing under test).
        await page.waitForTimeout(1800)
        await page.screenshot({ path: file, fullPage: true })
        console.log(`  ${type}/${size} ${route}`)
      } catch (e) {
        console.log(`  ERR ${type}/${size} ${route} -> ${String(e).split("\n")[0]}`)
      }
    }
    await ctx.close()
  }
}

async function main() {
  const browser = await chromium.launch()
  for (const [type, cfg] of Object.entries(PLAN)) {
    const state = cfg.email ? await login(browser, cfg.email, cfg.role) : undefined
    console.log(`[${type}] auth=${cfg.email ?? "anon"}`)
    await shoot(browser, type, cfg.routes, state)
  }
  await browser.close()
  console.log("done")
}
main().catch((e) => { console.error(e); process.exit(1) })
