// Screenshot every accessible page per user type across 4 breakpoints.
// Auth via real login form -> reused storageState (cookie session, @supabase/ssr).
// Output: screenshots/<type>/<size>/<route-slug>.png
import { chromium } from "@playwright/test"
import { mkdir } from "node:fs/promises"

const BASE = process.env.BASE_URL || "http://localhost:3000"
const OUT = "screenshots"
const PASSWORD = "Passw0rd!demo"

// Tailwind breakpoints. Height generous; fullPage captures the rest.
const SIZES = { sm: 640, md: 768, lg: 1024, xl: 1280 }

// Seeded dynamic slugs (from scripts/seed-users.mjs).
const HANDLE = "creator_demo"
const PIECE = "the-shape-of-attention"
const ORG = "demo-studio"
const COLLECTION = "eeeeeeee-0000-0000-0000-000000000001"
const DRAFT = "dddddddd-0000-0000-0000-000000000002"

const MARKETING = ["/about", "/contact", "/docs", "/pricing", "/privacy", "/product", "/terms"]
const AUTH_PAGES = ["/login", "/signup", "/forgot-password", "/reset-password"]
const PUBLIC_READER = [
  "/feed", "/search", "/leaderboard", "/collections", "/earn",
  `/u/${HANDLE}`, `/u/${HANDLE}/${PIECE}`, `/collections/${COLLECTION}`, `/org/${ORG}`,
]
const READER_ONLY = ["/notifications", "/me/earnings"]
const STUDIO = [
  "/studio", "/studio/analytics", "/studio/branches", "/studio/bundles",
  "/studio/collections", "/studio/debates", "/studio/drafts", `/studio/drafts/${DRAFT}`,
  "/studio/earnings", "/studio/graph", "/studio/leaderboard", "/studio/memberships",
  "/studio/network", "/studio/notifications", "/studio/org", "/studio/quests",
  "/studio/settings", "/studio/tiers",
]
const ADMIN = ["/admin/moderation", "/admin/payouts"]

// Route set per user type. Anon sees only what needs no session.
const PLAN = {
  anon: { email: null, role: null, routes: [...MARKETING, ...AUTH_PAGES, ...PUBLIC_READER] },
  reader: { email: "reader@demo.test", role: "reader", routes: [...MARKETING, ...PUBLIC_READER, ...READER_ONLY] },
  creator: { email: "creator@demo.test", role: "creator", routes: [...PUBLIC_READER, ...READER_ONLY, ...STUDIO] },
  admin: { email: "admin@demo.test", role: "creator", routes: [...PUBLIC_READER, ...READER_ONLY, ...STUDIO, ...ADMIN] },
}

const slug = (r) => (r === "/" ? "home" : r.replace(/^\//, "").replace(/\//g, "_").replace(/[^\w-]/g, "-"))

// Pre-dismiss the cookie banner (essential-only, most privacy-preserving) so it
// doesn't overlay every screenshot.
const CONSENT = { essential: true, analytics: false, marketing: false }
async function dismissBanner(ctx) {
  await ctx.addInitScript((c) => {
    try { localStorage.setItem("cookie_preferences", JSON.stringify(c)) } catch {}
  }, CONSENT)
}

async function login(browser, email, role) {
  const ctx = await browser.newContext()
  await dismissBanner(ctx)
  const page = await ctx.newPage()
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" })
  // Login shows a role picker first; click the matching card to reveal the form.
  const label = role === "reader" ? "I'm a reader" : "I'm an author"
  await page.getByText(label).click({ timeout: 5000 })
  await page.fill("#email", email)
  await page.fill("#password", PASSWORD)
  await page.click('button[type="submit"]')
  // Wait for the session cookie to land (redirect off /login).
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 }).catch(() => {})
  await page.waitForTimeout(1500)
  const state = await ctx.storageState()
  await ctx.close()
  return state
}

async function shoot(browser, type, routes, storageState) {
  const results = []
  for (const [size, width] of Object.entries(SIZES)) {
    const ctx = await browser.newContext({
      storageState,
      viewport: { width, height: 900 },
      deviceScaleFactor: 1,
    })
    await dismissBanner(ctx)
    const page = await ctx.newPage()
    const dir = `${OUT}/${type}/${size}`
    await mkdir(dir, { recursive: true })
    for (const route of routes) {
      const file = `${dir}/${slug(route)}.png`
      try {
        const resp = await page.goto(`${BASE}${route}`, { waitUntil: "networkidle", timeout: 30000 })
        await page.waitForTimeout(800)
        await page.screenshot({ path: file, fullPage: true })
        const landed = new URL(page.url()).pathname
        const redirected = landed !== route && !route.startsWith(landed)
        results.push({ type, size, route, status: resp?.status() ?? 0, landed, redirected })
      } catch (e) {
        results.push({ type, size, route, error: String(e).split("\n")[0] })
      }
    }
    await ctx.close()
  }
  return results
}

async function main() {
  const browser = await chromium.launch()
  const all = []
  for (const [type, cfg] of Object.entries(PLAN)) {
    const state = cfg.email ? await login(browser, cfg.email, cfg.role) : undefined
    console.log(`[${type}] auth=${cfg.email ?? "anon"} routes=${cfg.routes.length}`)
    const res = await shoot(browser, type, cfg.routes, state)
    all.push(...res)
    const red = res.filter((r) => r.redirected).length
    const err = res.filter((r) => r.error).length
    console.log(`[${type}] done. shots=${res.length} redirected=${red} errors=${err}`)
  }
  await browser.close()
  // Redirected/errored routes are worth eyeballing (gating or missing data).
  const flagged = all.filter((r) => r.redirected || r.error)
  if (flagged.length) {
    console.log("\nFLAGGED (redirected or errored):")
    for (const f of flagged) console.log(`  ${f.type}/${f.size} ${f.route} -> ${f.landed ?? f.error}`)
  }
  console.log(`\nTotal screenshots: ${all.filter((r) => !r.error).length}`)
}

main().catch((e) => { console.error(e); process.exit(1) })
