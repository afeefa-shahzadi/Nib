/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, before, mock } from "node:test"
import assert from "node:assert/strict"
import { NextRequest } from "next/server"

// What the fake session reports.
let user: any = null
let aal: any = null
mock.module("@supabase/ssr", {
  namedExports: {
    createServerClient: () => ({
      auth: {
        getUser: async () => ({ data: { user } }),
        mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: aal, error: null }) },
      },
    }),
  },
})

let proxy: typeof import("@/proxy").proxy
before(async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://sb.test"
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "anon"
  proxy = (await import("@/proxy")).proxy
})

const req = (path: string) =>
  new NextRequest(new URL(path, "http://localhost:3000"), {
    headers: { host: "localhost:3000" },
  })
const location = (res: Response) => res.headers.get("location")

test("AAL1 session with a verified TOTP factor is sent to the challenge", async () => {
  user = { id: "u1" }
  aal = { currentLevel: "aal1", nextLevel: "aal2" }
  for (const path of ["/studio", "/feed", "/me/earnings?tab=x"]) {
    const res = await proxy(req(path))
    const loc = new URL(location(res)!)
    assert.equal(loc.pathname, "/login/mfa", path)
    assert.equal(loc.searchParams.get("redirect"), path)
  }
})

test("the challenge page and API routes stay reachable at AAL1", async () => {
  user = { id: "u1" }
  aal = { currentLevel: "aal1", nextLevel: "aal2" }
  for (const path of ["/login/mfa", "/api/health"]) {
    assert.equal(location(await proxy(req(path))), null, path)
  }
})

test("AAL2 sessions and users without a factor pass through", async () => {
  user = { id: "u1" }
  aal = { currentLevel: "aal2", nextLevel: "aal2" }
  assert.equal(location(await proxy(req("/studio"))), null)
  aal = { currentLevel: "aal1", nextLevel: "aal1" }
  assert.equal(location(await proxy(req("/studio"))), null)
})
