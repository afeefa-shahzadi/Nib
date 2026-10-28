import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"
import { ALLOWLIST } from "./palette-allowlist"

const RAW = /\b(?:text|bg|border|ring|fill|stroke|from|to|via|divide|outline|decoration|shadow)-(?:amber|rose|blue|zinc|red|green|yellow|orange|purple|pink|sky|emerald|teal|indigo|violet|cyan|lime|fuchsia|slate|gray|neutral|stone)-\d{2,3}/g

function walk(d: string, out: string[] = []) {
  for (const n of readdirSync(d)) {
    const p = join(d, n)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(tsx?|css)$/.test(n)) out.push(p.split("\\").join("/"))
  }
  return out
}

test("no raw hue utilities in app/ or components/ (use tokens)", () => {
  const bad: string[] = []
  for (const f of [...walk("app"), ...walk("components")]) {
    if (ALLOWLIST[f]) continue
    const m = readFileSync(f, "utf-8").match(RAW)
    if (m) bad.push(`${f}: ${[...new Set(m)].join(", ")}`)
  }
  assert.deepEqual(bad, [])
})

test("allowlist entries carry a reason", () => {
  for (const [f, why] of Object.entries(ALLOWLIST)) assert.ok(why.length > 10, f)
})
