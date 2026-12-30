import net from "net"
import { isPrivateAddress } from "@/lib/ssrf"

// Block server-side fetches to internal/loopback/link-local hosts (SSRF). A
// hostname check won't stop DNS rebinding, but it's the pragmatic bar for a
// user-initiated fetch of a public article / its images. Shared by the import
// route (URL fetch) and image rehosting.
export function isPrivateHost(h: string): boolean {
  const host = h.toLowerCase().replace(/^\[|\]$/g, "")
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return true
  // A bare integer or hex host (e.g. 2130706433 or 0x7f000001 = 127.0.0.1) is an
  // alternate IP encoding that the dotted-quad regex below misses. No real domain
  // is all-numeric, so block it outright.
  if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) return true
  if (net.isIP(host)) return isPrivateAddress(host)
  return false
}

// Fetch a user-supplied URL with SSRF protection on every hop. `redirect: "follow"`
// would let a public URL 3xx-redirect to an internal host (169.254.169.254, etc.),
// so follow redirects manually and re-validate each Location before fetching it.
// ponytail: hostname check only — won't stop DNS rebinding; pragmatic bar for a
// user-initiated fetch of a public article.
export async function safeFetch(
  url: string,
  init?: RequestInit,
  maxHops = 5
): Promise<Response> {
  let current = url
  for (let hop = 0; hop <= maxHops; hop++) {
    const u = new URL(current)
    if (!/^https?:$/.test(u.protocol) || isPrivateHost(u.hostname))
      throw new Error("blocked host")
    const res = await fetch(current, { ...init, redirect: "manual" })
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location")
      if (!loc) return res
      current = new URL(loc, current).toString()
      continue
    }
    return res
  }
  throw new Error("too many redirects")
}
