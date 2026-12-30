// next/image refuses hosts that aren't in next.config's remotePatterns: the page crashes in
// development and the picture is broken in production. Writers' images can come from anywhere, so
// pass unoptimized={!canOptimize(src)} wherever the address isn't ours. Keep in step with next.config.
export function canOptimize(src: string): boolean {
  if (src.startsWith("/") && !src.startsWith("//")) return true
  try {
    const u = new URL(src)
    if (u.protocol === "https:") return u.hostname.endsWith(".supabase.co") || u.hostname === "images.unsplash.com"
    return u.protocol === "http:" && u.host === "127.0.0.1:54321"
  } catch {
    return false
  }
}
