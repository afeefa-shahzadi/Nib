import { test, expect } from "@playwright/test"
import { randomUUID } from "node:crypto"
import { admin } from "./helpers"
import { createRoleUser, loginAs } from "./auth"

// Needs supabase/migrations/20261230160000_admin_users.sql.
test("an admin suspends, bans and restores someone, and each step is on record", async ({ browser }) => {
  test.setTimeout(240_000)
  const tag = randomUUID().slice(0, 8)
  const password = `T-${randomUUID()}`
  const people = { boss: `boss-${tag}@e2e.test`, member: `member-${tag}@e2e.test` }
  const bossId = await createRoleUser(people.boss, password, ["admin"])
  const memberId = await createRoleUser(people.member, password, ["reader"])
  const db = admin()
  try {
    const member = await (await browser.newContext()).newPage()
    await loginAs(member, people.member, password)
    await member.goto("/admin/users")
    await expect(member).not.toHaveURL(/admin/) // readers are sent away

    const boss = await (await browser.newContext({ viewport: { width: 375, height: 812 } })).newPage()
    await loginAs(boss, people.boss, password)
    await boss.goto(`/admin/users?q=${people.member}`)
    const row = boss.locator("main li").filter({ hasText: people.member })
    await expect(row).toHaveCount(1)

    const change = async (button: RegExp, confirm: string, reason?: string) => {
      await row.getByRole("button", { name: button }).click()
      const dialog = boss.getByRole("dialog")
      if (reason) {
        await expect(dialog.getByRole("button", { name: confirm })).toBeDisabled()
        await dialog.getByLabel("Reason").fill(reason)
      }
      await dialog.getByRole("button", { name: confirm }).click()
      await expect(dialog).toHaveCount(0)
    }

    await change(/^Suspend/, "Suspend account", "Spam comments")
    await expect(row).toContainText("Suspended until")
    await member.goto("/studio")
    await expect(member.getByText("Spam comments").filter({ visible: true })).toBeVisible()

    await change(/^Ban/, "Ban account", "More spam")
    await expect(row.getByText("Banned", { exact: true })).toBeVisible()
    await member.goto("/studio")
    await expect(member).toHaveURL(/login/) // already-open sessions end too
    await member.fill("#email", people.member)
    await member.fill("#password", password)
    await member.click('button[type="submit"]')
    await expect(member.getByText(/This account has been banned/).first()).toBeVisible()

    await change(/^Restore/, "Restore access")
    await expect(row.getByRole("button", { name: /^Restore/ })).toHaveCount(0)
    await member.click('button[type="submit"]')
    await member.waitForURL((u) => !u.pathname.startsWith("/login"))

    await row.getByRole("link", { name: /^History/ }).click()
    await expect(boss.locator("main li")).toHaveCount(3)
    await expect(boss.locator("main li").first()).toContainText("Access restored")
    await expect(boss.locator("main li").first()).toContainText(`by @boss-${tag}`)
    for (const page of ["audit", "users", "waitlist", "moderation", "payouts"]) {
      await boss.goto(`/admin/${page}`)
      await expect(boss.locator("main h1")).toBeVisible()
      expect(await boss.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page).toBe(true)
    }
  } finally {
    await db.from("moderation_actions").delete().eq("moderator_id", bossId)
    await db.auth.admin.deleteUser(memberId)
    await db.auth.admin.deleteUser(bossId)
  }
})
