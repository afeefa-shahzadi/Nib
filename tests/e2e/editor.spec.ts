import { test, expect } from "@playwright/test"

// Local dev seed user (scripts/seed_test_users.ts) — test credentials only.
const EMAIL = "test_studio@example.com"
const PASSWORD = "TestPassword123!"

test("slash menu closes when the match ends", async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto("/login")
  const authorTab = page.locator('text="I\'m an author"')
  if (await authorTab.isVisible({ timeout: 3000 }).catch(() => false)) await authorTab.click()
  await page.fill("#email", EMAIL)
  await page.fill("#password", PASSWORD)
  await page.click('button[type="submit"]')
  await page.waitForURL("**/studio**", { timeout: 20_000 })

  await page.goto("/studio/drafts")
  const draft = page.locator('a[href^="/studio/drafts/"]').first()
  if (await draft.isVisible({ timeout: 5000 }).catch(() => false)) {
    await draft.click()
  } else {
    await page.locator('button:has-text("Create piece")').first().click()
    await page.fill('input[placeholder="New piece title…"]', "Slash menu e2e")
    await page.click('button:has-text("Create")')
  }

  const blocks = page.locator("[data-block-uid]")
  await expect(blocks.first()).toBeVisible({ timeout: 20_000 })
  // Dismiss the onboarding tour overlay (driver.js) if it is showing.
  if (await page.locator(".driver-overlay").isVisible().catch(() => false)) {
    await page.keyboard.press("Escape")
    await expect(page.locator(".driver-overlay")).toBeHidden()
  }
  const editor = blocks.first().locator(".ProseMirror").first()
  await editor.click()
  const before = await blocks.count()

  await page.keyboard.type("ratio 50 / 50 today")
  await expect(page.getByText("Insert block")).toBeHidden()
  await page.keyboard.press("Enter")

  await expect(page.getByText("Insert block")).toBeHidden()
  // Enter must stay a plain newline in this block, not insert a slash-menu block.
  await expect(blocks).toHaveCount(before)
  await expect(editor).toContainText("ratio 50 / 50 today")
})
