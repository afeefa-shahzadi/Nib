import { test, expect } from "@playwright/test"
import { randomUUID } from "crypto"
import { admin, fillLogin, createTestUser } from "./helpers"

test("an org invite link (signed out) leads through sign-in into the org", async ({ page }) => {
  test.setTimeout(90_000)
  const db = admin()
  const stamp = Date.now()
  const ownerId = await createTestUser(`org_owner_${stamp}@example.com`, `T-${randomUUID()}`)
  const email = `org_invitee_${stamp}@example.com`
  const password = `T-${randomUUID()}`
  const inviteeId = await createTestUser(email, password)
  const { data: org, error } = await db
    .from("organizations")
    .insert({ name: `Invite E2E ${stamp}`, slug: `invite-e2e-${stamp}`, plan: "org", owner_id: ownerId })
    .select("id, name")
    .single()
  expect(error).toBeNull()
  try {
    await db.from("org_members").insert({ org_id: org!.id, user_id: ownerId, role: "owner" })
    const token = `e2e${stamp}${randomUUID().replace(/-/g, "")}`.slice(0, 32)
    const { error: iErr } = await db
      .from("org_invites")
      .insert({ org_id: org!.id, email, role: "member", token })
    expect(iErr).toBeNull()

    await page.goto(`/studio/org?invite=${token}`)
    await page.waitForURL("**/login**")
    await fillLogin(page, email, password)

    await expect(page.getByText("You joined the organization")).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText(org!.name).first()).toBeVisible()
    const { data: member } = await db
      .from("org_members")
      .select("role")
      .eq("org_id", org!.id)
      .eq("user_id", inviteeId)
      .maybeSingle()
    expect(member?.role).toBe("member")
  } finally {
    if (org) await db.from("organizations").delete().eq("id", org.id)
    await db.auth.admin.deleteUser(inviteeId)
    await db.auth.admin.deleteUser(ownerId)
  }
})
