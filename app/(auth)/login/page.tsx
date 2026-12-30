"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Suspense, useEffect, useRef, useState } from "react"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { AuthShell, FieldError } from "@/components/auth/auth-shell"
import { PasswordInput } from "@/components/auth/password-input"
import { toast } from "sonner"
import { safeRedirect } from "@/lib/safe-redirect"
import { isOrgInvite, withRedirect } from "@/lib/auth-landing"
import { CONTACT_EMAIL } from "@/lib/brand"

const BANNED = `This account has been banned. If you think that's a mistake, email ${CONTACT_EMAIL}.`

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <LoginPageContent />
    </Suspense>
  )
}

function LoginPageContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const redirect = safeRedirect(searchParams.get("redirect") || "", undefined, "")

  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  const supabase = createClient()
  // Land where the account belongs: readers in the feed, authors and orgs in the studio.
  const destinationFor = (meta?: { role?: string }) => redirect || (meta?.role === "reader" ? "/feed" : "/studio")

  const leaving = useRef(false)
  const leave = (meta?: { role?: string; signup_next?: string }) => {
    if (leaving.current) return
    leaving.current = true
    // First sign-in after confirming in another browser: finish the sign-up there.
    if (meta?.signup_next) window.location.replace(`/auth/confirm${redirect ? `?next=${encodeURIComponent(redirect)}` : ""}`)
    else router.replace(destinationFor(meta))
  }

  const linkError = searchParams.get("error") === "link"
  const banned = searchParams.get("error") === "banned"
  useEffect(() => {
    if (banned) toast.error(BANNED)
  }, [banned])
  useEffect(() => {
    if (linkError) toast.error("That sign-in link is invalid or has expired. Sign in below or request a new one.")
  }, [linkError])

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_e, s) => {
      if (s?.user) leave(s.user.user_metadata)
    })
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) leave(user.user_metadata)
    })
    return () => data.subscription.unsubscribe()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [redirect, router, supabase.auth])

  const onSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError("")
    setLoading(true)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setLoading(false)
    if (error)
      setError(
        error.code === "user_banned"
          ? BANNED
          : error.message === "Invalid login credentials"
          ? "That email and password don't match. Check them, or reset your password."
          : error.message
      )
  }

  // Passwordless: Supabase emails a link that lands on /auth/confirm. Existing
  // accounts only, so a typo can't create a new account.
  const [linkSent, setLinkSent] = useState(false)
  const [sendingLink, setSendingLink] = useState(false)
  const emailLink = async () => {
    setError("")
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError("Enter your email above and we'll send you a sign-in link.")
    setSendingLink(true)
    const next = encodeURIComponent(redirect || "/feed")
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}/auth/confirm?next=${next}` },
    })
    setSendingLink(false)
    if (error && !/signups? not allowed|not found/i.test(error.message)) return setError(error.message)
    // Same answer whether or not the account exists, so emails can't be probed.
    setLinkSent(true)
  }

  const google = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    })
    if (error) toast.error("Google sign-in didn't work. Try again, or use your email.")
  }

  return (
    <AuthShell
      title="Welcome back"
      intro={
        isOrgInvite(redirect)
          ? "You're invited to an organization. Sign in with the email address the invite is for."
          : "Sign in to read, write and pick up where you left off."
      }
      aside={
        <>
          New to Nib?{" "}
          <Link href={withRedirect("/signup", redirect)} className="inline-flex min-h-11 items-center font-medium text-primary hover:underline hover:underline-offset-4">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-5">
        {process.env.NEXT_PUBLIC_GOOGLE_AUTH === "1" && (
          <>
            <Button type="button" variant="outline" className="w-full" onClick={google}>
              Continue with Google
            </Button>
            <div className="flex items-center gap-3 text-sm text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              or
              <span className="h-px flex-1 bg-border" />
            </div>
          </>
        )}

        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            required
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link
              href="/forgot-password"
              className="-my-2 inline-flex min-h-11 items-center text-sm text-muted-foreground hover:text-foreground"
            >
              Forgot password?
            </Link>
          </div>
          <PasswordInput id="password" value={password} onChange={setPassword} invalid={!!error} describedBy={error ? "login-error" : undefined} />
          <FieldError id="login-error">{error}</FieldError>
        </div>
        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? "Signing in…" : "Sign in"}
        </Button>
        <Button type="button" variant="outline" className="w-full" onClick={emailLink} disabled={sendingLink}>
          {sendingLink ? "Sending…" : "Email me a sign-in link"}
        </Button>
        {linkSent && (
          <p role="status" className="text-sm text-muted-foreground">
            If there&apos;s an account for <span className="text-foreground">{email}</span>, a sign-in link is on its way. Open it on this device.
          </p>
        )}
      </form>
    </AuthShell>
  )
}
