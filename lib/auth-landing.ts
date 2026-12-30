import { safeRedirect } from "@/lib/safe-redirect"

const safe = (v: unknown) => safeRedirect(typeof v === "string" ? v : "", undefined, "")

/**
 * Where an email link lands. `signupNext` is the destination saved on the
 * account at sign-up: the confirmation email can lose the one in the address,
 * and an invite must survive it. Its presence also marks a brand-new account,
 * which goes through the one-time welcome step first.
 */
export function landingAfterConfirm({ type, next, signupNext }: { type: string | null; next: string | null; signupNext: unknown }) {
  if (type === "recovery") return "/reset-password"
  const dest = safe(next) || safe(signupNext) || "/feed"
  return type === "signup" || signupNext ? `/welcome?next=${encodeURIComponent(dest)}` : dest
}

/** Keep the destination when moving between sign in and sign up. */
export const withRedirect = (path: string, redirect: string) =>
  redirect ? `${path}?redirect=${encodeURIComponent(redirect)}` : path

export const isOrgInvite = (redirect: string) => /[?&]invite=/.test(redirect)
