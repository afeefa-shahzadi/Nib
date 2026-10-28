/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse, type NextRequest } from "next/server"
import { createServerClient } from "@supabase/ssr"

const PROTECTED_PREFIXES = ["/studio", "/me", "/notifications"]
// Reachable at AAL1 while a TOTP challenge is pending: the challenge page
// itself, and API/auth routes (they enforce their own auth).
const MFA_EXEMPT = ["/login/mfa", "/api", "/auth"]

export async function proxy(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const {
    data: { user },
  } = await supabase.auth.getUser()

  const pathname = request.nextUrl.pathname
  const isProtected = PROTECTED_PREFIXES.some((p) => pathname.startsWith(p))

  if (isProtected && !user) {
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = "/login"
    loginUrl.search = ""
    // Keep the query: an org invite link is /studio/org?invite=<token>.
    loginUrl.searchParams.set("redirect", pathname + request.nextUrl.search)
    return NextResponse.redirect(loginUrl)
  }

  // A password sign-in only reaches AAL1. Users with a verified TOTP factor
  // must pass the challenge before any signed-in page renders. (Reads the
  // session JWT — no network call.)
  if (user && !MFA_EXEMPT.some((p) => pathname.startsWith(p))) {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (aal?.currentLevel === "aal1" && aal.nextLevel === "aal2") {
      const mfaUrl = request.nextUrl.clone()
      mfaUrl.pathname = "/login/mfa"
      mfaUrl.search = ""
      mfaUrl.searchParams.set("redirect", pathname + request.nextUrl.search)
      const res = NextResponse.redirect(mfaUrl)
      supabaseResponse.cookies.getAll().forEach((c) => res.cookies.set(c))
      return res
    }
  }

  // --- CUSTOM DOMAIN LOGIC ---
  const hostname = request.headers.get("host") || ""
  const rootDomain = process.env.NEXT_PUBLIC_SITE_URL
    ? new URL(process.env.NEXT_PUBLIC_SITE_URL).host
    : "localhost:3000" 

  const isLocalhost =
    hostname.startsWith("localhost:") || hostname.endsWith(".localhost:3000") || hostname.endsWith(".devtunnels.ms")

  // 1. Rewrite for app/studio
  if (
    hostname === `studio.${rootDomain}` ||
    hostname === `studio.localhost:3000` ||
    hostname === `studio.devtunnels.ms`
  ) {
    const rewriteUrl = new URL(
      `/studio${pathname === "/" ? "" : pathname}`,
      request.url
    )
    const rewriteResponse = NextResponse.rewrite(rewriteUrl)
    supabaseResponse.cookies.getAll().forEach((c) => {
      rewriteResponse.cookies.set(
        c.name,
        c.value,
        c as any as NonNullable<
          Parameters<typeof rewriteResponse.cookies.set>[2]
        >
      )
    })
    return rewriteResponse
  }

  if (
    hostname !== rootDomain &&
    !hostname.includes("vercel.app") &&
    !isLocalhost
  ) {
    const { data: org } = await supabase
      .from("organizations")
      .select("slug")
      .eq("custom_domain", hostname)
      .single()

    if (org) {
      const rewriteUrl = new URL(`/org/${org.slug}${pathname}`, request.url)
      const rewriteResponse = NextResponse.rewrite(rewriteUrl)
      // Copy cookies from supabaseResponse
      supabaseResponse.cookies.getAll().forEach((c) => {
        rewriteResponse.cookies.set(
          c.name,
          c.value,
          c as any as NonNullable<
            Parameters<typeof rewriteResponse.cookies.set>[2]
          >
        )
      })
      return rewriteResponse
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("handle")
      .eq("custom_domain", hostname)
      .single()

    if (profile) {
      const rewriteUrl = new URL(`/u/${profile.handle}${pathname}`, request.url)
      const rewriteResponse = NextResponse.rewrite(rewriteUrl)
      supabaseResponse.cookies.getAll().forEach((c) => {
        rewriteResponse.cookies.set(
          c.name,
          c.value,
          c as any as NonNullable<
            Parameters<typeof rewriteResponse.cookies.set>[2]
          >
        )
      })
      return rewriteResponse
    }
  }
  // --- END CUSTOM DOMAIN LOGIC ---

  return supabaseResponse
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
}
