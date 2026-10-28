import { test, expect, type Browser, type Page } from "@playwright/test"
import { admin } from "./helpers"
import { AUTHOR, createRoleUser, loginAs } from "./auth"
import { ADMIN_ROUTES, AUTHOR_ROUTES, PUBLIC_ROUTES, READER_ROUTES } from "./routes"

const PW = "TestPassword123!"
const stamp = Date.now()
const READER = { email: `e2e_reader_${stamp}@example.com`, password: PW }
const ADMINU = { email: `e2e_admin_${stamp}@example.com`, password: PW }
const ids: string[] = []
let draftRoute = ""

test.describe.configure({ mode: "serial" })
test.setTimeout(180_000)

function watch(page: Page) {
  const bad: string[] = []
  page.on("console", (m) => m.type() === "error" && bad.push(`console: ${m.text()}`))
  page.on("pageerror", (e) => bad.push(`pageerror: ${e.message}`))
  page.on("response", (r) => {
    if (r.status() >= 500 && new URL(r.url()).origin === "http://localhost:3000") bad.push(`${r.status()} ${r.url()}`)
  })
  return bad
}

async function check(page: Page, route: string) {
  const bad = watch(page)
  const res = await page.goto(route)
  await page.waitForLoadState("networkidle")
  expect(res!.status(), route).toBeLessThan(400)
  await expect(page.locator("[data-nextjs-dialog], :text(\"Application error\")"), route).toHaveCount(0)
  expect(bad, route).toEqual([])
}

async function authed(browser: Browser, u: { email: string; password: string }) {
  const page = await (await browser.newContext()).newPage()
  await loginAs(page, u.email, u.password)
  return page
}

test.beforeAll(async () => {
  ids.push(await createRoleUser(READER.email, READER.password, ["reader"]))
  ids.push(await createRoleUser(ADMINU.email, ADMINU.password, ["admin"]))
  const db = admin()
  const { data: users } = await db.auth.admin.listUsers({ perPage: 1000 })
  const uid = users.users.find((u) => u.email === AUTHOR.email)?.id
  const { data } = await db.from("pieces").select("id").eq("author_id", uid!).order("created_at").limit(1)
  draftRoute = data?.[0] ? `/studio/drafts/${data[0].id}` : ""
})

test.afterAll(async () => {
  for (const id of ids) await admin().auth.admin.deleteUser(id)
})

test("public routes (anon)", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem("cookie_preferences", JSON.stringify({ essential: true, analytics: false, marketing: false }))
  )
  for (const r of PUBLIC_ROUTES) await check(page, r)
})

test("anon is redirected from protected routes", async ({ page }) => {
  for (const r of ["/studio", "/studio/drafts", "/studio/settings", "/notifications", "/me/earnings"]) {
    await page.goto(r)
    await expect(page, r).toHaveURL(/\/login/)
  }
  for (const r of ADMIN_ROUTES) {
    await page.goto(r)
    await expect(page, r).not.toHaveURL(/\/admin/)
  }
})

test("reader routes", async ({ browser }) => {
  const page = await authed(browser, READER)
  for (const r of READER_ROUTES) await check(page, r)
})

test("author routes", async ({ browser }) => {
  const page = await authed(browser, AUTHOR)
  for (const r of [...AUTHOR_ROUTES, ...(draftRoute ? [draftRoute] : [])]) await check(page, r)
})

test("admin routes", async ({ browser }) => {
  const page = await authed(browser, ADMINU)
  for (const r of ADMIN_ROUTES) await check(page, r)
})
