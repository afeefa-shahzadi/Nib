import { test, expect, type Page } from "@playwright/test"
import { AUTHOR, loginAs } from "./auth"
import { AUTHOR_ROUTES, PUBLIC_ROUTES } from "./routes"

test.setTimeout(240_000)

const consent = () =>
  localStorage.setItem("cookie_preferences", JSON.stringify({ essential: true, analytics: false, marketing: false }))

async function noOverflow(page: Page, route: string) {
  await page.goto(route)
  await page.waitForLoadState("networkidle")
  const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
  expect(sw, `${route} overflows (${sw} > ${iw})`).toBeLessThanOrEqual(iw + 1)
}

async function hasNav(page: Page, route: string) {
  const nav = page
    .locator('nav:visible, header a:visible, header button:visible, button[aria-label*="menu" i]:visible')
    .first()
  await expect(nav, `${route} has no visible nav`).toBeVisible()
}

test("public routes fit the viewport", async ({ page }) => {
  await page.addInitScript(consent)
  for (const r of PUBLIC_ROUTES) {
    await noOverflow(page, r)
    await hasNav(page, r)
  }
})

test("pricing waitlist field does not overflow", async ({ page }) => {
  await page.addInitScript(consent)
  await page.goto("/pricing")
  await page.waitForLoadState("networkidle")
  await page.getByRole("button", { name: /waitlist|notify/i }).first().click()
  await expect(page.locator('input[type="email"]:visible').first()).toBeVisible()
  await noOverflow(page, "/pricing")
})

test("author routes fit the viewport", async ({ page }) => {
  await loginAs(page, AUTHOR.email, AUTHOR.password)
  for (const r of AUTHOR_ROUTES) {
    await noOverflow(page, r)
    await hasNav(page, r)
  }
})
