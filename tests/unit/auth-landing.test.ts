import { test } from "node:test"
import assert from "node:assert/strict"
import { landingAfterConfirm, withRedirect } from "@/lib/auth-landing"

const invite = "/studio/org?invite=abc-123"
const welcome = (next: string) => `/welcome?next=${encodeURIComponent(next)}`

test("an invited person who had to sign up still reaches the invite", () => {
  // The confirmation email drops our ?next, whatever template it uses.
  assert.equal(landingAfterConfirm({ type: "signup", next: null, signupNext: invite }), welcome(invite))
  assert.equal(landingAfterConfirm({ type: null, next: null, signupNext: invite }), welcome(invite))
})
test("a sign-in link and a password reset go where they always did", () => {
  assert.equal(landingAfterConfirm({ type: "magiclink", next: "/feed", signupNext: undefined }), "/feed")
  assert.equal(landingAfterConfirm({ type: null, next: null, signupNext: undefined }), "/feed")
  assert.equal(landingAfterConfirm({ type: "recovery", next: "/feed", signupNext: invite }), "/reset-password")
})
test("a stored or linked address can't leave the site", () => {
  for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", 7])
    assert.equal(landingAfterConfirm({ type: "signup", next: null, signupNext: bad }), welcome("/feed"))
  assert.equal(landingAfterConfirm({ type: "magiclink", next: "/\\evil.com", signupNext: undefined }), "/feed")
})
test("moving between sign in and sign up keeps the destination", () => {
  assert.equal(new URL(withRedirect("/signup", invite), "http://x").searchParams.get("redirect"), invite)
  assert.equal(withRedirect("/signup", ""), "/signup")
})
