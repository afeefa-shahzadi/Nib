import { test, expect } from "@playwright/test"
import { createClient } from "@supabase/supabase-js"
import { createHmac, randomUUID } from "crypto"
import * as fs from "fs"

// Same env the dev server uses (.env.development.local wins over .env.local).
function env() {
  const vars: Record<string, string> = {}
  for (const file of [".env.local", ".env.development.local"]) {
    if (!fs.existsSync(file)) continue
    for (const line of fs.readFileSync(file, "utf-8").split("\n")) {
      const m = line.match(/^([A-Z_]+)=(.+)$/)
      if (m) vars[m[1]] = m[2].trim().replace(/['"]/g, "")
    }
  }
  return vars
}

// RFC 6238 TOTP (SHA-1, 30 s, 6 digits) from a base32 secret.
function totp(secret: string, at = Date.now()) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
  let bits = ""
  for (const c of secret.replace(/=+$/, "").toUpperCase())
    bits += alphabet.indexOf(c).toString(2).padStart(5, "0")
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)))
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / 30)))
  const h = createHmac("sha1", key).update(counter).digest()
  const o = h[h.length - 1] & 0xf
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0")
}

test("a user with a verified TOTP factor is challenged after password sign-in", async ({ page }) => {
  test.setTimeout(90_000)
  const v = env()
  const admin = createClient(v.NEXT_PUBLIC_SUPABASE_URL, v.SUPABASE_SECRET_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  // Throwaway test account — created and deleted by this test.
  const email = `mfa_e2e_${Date.now()}@example.com`
  const password = `T-${randomUUID()}`
  const { data: created, error: cErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: "MFA E2E", handle: `mfa_e2e_${Date.now()}` },
  })
  expect(cErr).toBeNull()
  const userId = created.user!.id
  try {
    // Enroll + verify a TOTP factor out of band.
    const anon = createClient(v.NEXT_PUBLIC_SUPABASE_URL, v.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    await anon.auth.signInWithPassword({ email, password })
    const { data: enrolled, error: eErr } = await anon.auth.mfa.enroll({ factorType: "totp" })
    expect(eErr).toBeNull()
    const secret = enrolled!.totp.secret
    const { error: vErr } = await anon.auth.mfa.challengeAndVerify({
      factorId: enrolled!.id,
      code: totp(secret),
    })
    expect(vErr).toBeNull()
    await anon.auth.signOut()

    // Password sign-in in the browser.
    await page.goto("/login")
    const authorTab = page.locator('text="I\'m an author"')
    if (await authorTab.isVisible({ timeout: 3000 }).catch(() => false)) await authorTab.click()
    await page.fill("#email", email)
    await page.fill("#password", password)
    await page.click('button[type="submit"]')

    await page.waitForURL("**/login/mfa**", { timeout: 20_000 })
    // Any signed-in page bounces back to the challenge at AAL1.
    await page.goto("/studio")
    await expect(page).toHaveURL(/\/login\/mfa/)

    await page.fill("#mfa-code", "000000")
    await page.click('button[type="submit"]')
    await expect(page.getByText("That code didn't work", { exact: false })).toBeVisible()
    await expect(page).toHaveURL(/\/login\/mfa/)

    await page.fill("#mfa-code", totp(secret))
    await page.click('button[type="submit"]')
    await page.waitForURL("**/studio**", { timeout: 20_000 })
    expect(page.url()).not.toContain("/login/mfa")
  } finally {
    await admin.auth.admin.deleteUser(userId)
  }
})
