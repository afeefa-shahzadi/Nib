import { test } from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"

// LAUNCH_FREE exists only on the server. In the browser lib/plan always answers "launch is free",
// which would show paid tools as unlocked once payments open. Client code asks useMyPlan() instead.
test("browser code never imports @/lib/plan", () => {
  const files = execFileSync("git", ["ls-files", "app", "components", "hooks"], { encoding: "utf8" })
    .split("\n")
    .filter((f) => /\.tsx?$/.test(f))
  const wrong = files.filter((f) => {
    let src = ""
    try {
      src = readFileSync(f, "utf8")
    } catch {
      return false // deleted but not committed yet
    }
    const client = f.startsWith("hooks/") || /^\s*(\/\*[\s\S]*?\*\/\s*|\/\/.*\s*)*["']use client["']/.test(src)
    return client && /^import (?!type)[^;]*? from ["']@\/lib\/plan["']/m.test(src)
  })
  assert.ok(files.length > 100)
  assert.deepEqual(wrong, [])
})
