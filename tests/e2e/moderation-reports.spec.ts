import { test, expect } from "@playwright/test"
import { randomUUID } from "node:crypto"
import { admin } from "./helpers"
import { createRoleUser, loginAs } from "./auth"

// Needs supabase/migrations/20261230170000_small_enhancements.sql.
test("a reported debate message is removed without touching the piece; a reported person leads to their account", async ({ page }) => {
  test.setTimeout(90_000)
  const db = admin()
  const tag = randomUUID().slice(0, 8)
  const password = `T-${randomUUID()}`
  const bossId = await createRoleUser(`boss-${tag}@e2e.test`, password, ["admin"])
  const writerId = await createRoleUser(`rude-${tag}@e2e.test`, password, ["reader"])
  const { data: room } = await db.from("debate_rooms").select("id, content_object_id").not("content_object_id", "is", null).limit(1).single()
  try {
    const { data: msg, error } = await db
      .from("debate_messages")
      .insert({ room_id: room!.id, user_id: writerId, stance: "comment", body: `<p>rude ${tag}</p>` })
      .select("id")
      .single()
    expect(error).toBeNull()
    const { error: e2 } = await db.from("content_reports").insert([
      { target_type: "debate_message", target_id: msg!.id, content_object_id: room!.content_object_id, user_id: bossId, reason: `m ${tag}` },
      { target_type: "profile", target_id: writerId, content_object_id: null, user_id: bossId, reason: `p ${tag}` },
    ])
    expect(e2).toBeNull()

    await page.setViewportSize({ width: 375, height: 812 })
    await loginAs(page, `boss-${tag}@e2e.test`, password)
    await page.goto("/admin/moderation")
    await expect(page.getByText(`rude ${tag}`, { exact: true })).toBeVisible()
    await expect(page.getByText(`(@rude-${tag})`)).toBeVisible()
    // Text gets the row to itself on a phone, not a one-letter column.
    expect((await page.getByText(`rude ${tag}`, { exact: true }).boundingBox())!.width).toBeGreaterThan(200)
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT })

    const row = page.locator("div.flex-wrap").filter({ hasText: `m ${tag}` })
    await row.getByRole("button", { name: "Remove message" }).click()
    await page.getByRole("alertdialog").getByRole("button", { name: "Remove message" }).click()
    await expect(page.getByText(`rude ${tag}`, { exact: true })).toHaveCount(0, { timeout: 20_000 })
    expect((await db.from("debate_messages").select("id").eq("id", msg!.id)).data).toEqual([])
    expect((await db.from("content_objects").select("status").eq("id", room!.content_object_id!).single()).data!.status).toBe("published")
    expect((await db.from("profiles").select("strikes").eq("id", writerId).single()).data!.strikes).toBe(1)

    await page.locator("div.flex-wrap").filter({ hasText: `p ${tag}` }).getByRole("link", { name: "Manage account" }).click()
    await expect(page).toHaveURL(new RegExp(`/admin/users\\?q=rude-${tag}`))
  } finally {
    await db.from("debate_messages").delete().eq("body", `<p>rude ${tag}</p>`)
    await db.from("content_reports").delete().like("reason", `% ${tag}`)
    await db.auth.admin.deleteUser(writerId)
    await db.auth.admin.deleteUser(bossId)
  }
})
