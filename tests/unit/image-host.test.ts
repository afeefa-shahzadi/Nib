import { test } from "node:test"
import assert from "node:assert/strict"
import { canOptimize } from "@/lib/image-host"
import nextConfig from "../../next.config"

test("only hosts next.config allows go through the optimizer", () => {
  assert.equal(canOptimize("/blog/a.png"), true)
  assert.equal(canOptimize("https://abc.supabase.co/storage/v1/object/public/a.png"), true)
  for (const bad of ["https://cat.invalid/cat.png", "//cdn.test/a.png", "https://evilsupabase.co/a.png", "http://abc.supabase.co/a.png", "./a.png", "data:image/png;base64,AA"])
    assert.equal(canOptimize(bad), false, bad)
})

test("next.config still lists the hosts this relies on", () => {
  const hosts = (nextConfig.images?.remotePatterns ?? []).map((p) => p.hostname)
  for (const h of ["*.supabase.co", "images.unsplash.com", "127.0.0.1"]) assert.ok(hosts.includes(h), h)
})
