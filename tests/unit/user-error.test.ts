import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { createRequire } from "node:module"
import { UserError, errorText, isUserError } from "../../lib/user-error"

// Next's own handler: whatever it returns is all the browser gets in production.
const { createReactServerErrorHandler } = createRequire(import.meta.url)("next/dist/server/app-render/create-error-handler.js")
const MASKED = "An error occurred in the Server Components render. The specific message is omitted in production builds to avoid leaking sensitive details."
function inProduction(thrown: Error) {
  const digest = createReactServerErrorHandler(false, false, new Map(), () => {})(thrown)
  return Object.assign(new Error(MASKED), { digest })
}

test("a message written for people survives production masking", () => {
  const text = "“₹10; that handle” is taken."
  const e = inProduction(new UserError(text))
  assert.equal(errorText(e), text)
  assert.equal(isUserError(e), true)
  assert.equal(new UserError(text).message, text)
})

test("any other server error stays hidden behind the fallback", () => {
  const e = inProduction(new Error("column secret_key does not exist"))
  assert.equal(errorText(e, "Couldn't save."), "Couldn't save.")
  assert.equal(errorText(e), "Something went wrong. Please try again.")
  assert.equal(isUserError(e), false)
  // Dev sends the real message along with the digest; show what production would.
  assert.equal(errorText(Object.assign(new Error("raw"), { digest: "123" }), "Couldn't save."), "Couldn't save.")
})

test("browser errors keep their own text, and bare permission words become a sentence", () => {
  assert.equal(errorText(new Error("Image is too large")), "Image is too large")
  assert.equal(errorText(undefined, "Couldn't save."), "Couldn't save.")
  assert.match(errorText(new UserError("Unauthorized")), /sign in again/)
  assert.match(errorText(new UserError("Not authorized")), /sign in again/)
})

test("a dropped connection reads as one, whatever the browser calls it", () => {
  for (const m of ["Failed to fetch", "Load failed", "NetworkError when attempting to fetch resource."])
    assert.match(errorText(new TypeError(m)), /Check your connection/)
  assert.equal(errorText(new Error("Load failed for chart.png")), "Load failed for chart.png")
})

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
    f.isDirectory() ? files(join(dir, f.name)) : /\.tsx?$/.test(f.name) ? [join(dir, f.name)] : []
  )

test("server actions throw UserError, or say why the text is internal", () => {
  const bad = files("actions").flatMap((f) =>
    readFileSync(f, "utf8").split(/\r?\n/).flatMap((l, i) => (/throw new Error\(/.test(l) && !/\/\/ internal/.test(l) ? [`${f}:${i + 1}`] : []))
  )
  assert.deepEqual(bad, [])
})

test("screens read server errors with errorText", () => {
  const bad = ["app", "components", "hooks"].flatMap(files).flatMap((f) => {
    const src = readFileSync(f, "utf8")
    // Server-side readers see the real message.
    if (/parental-consent[\\/]page\.tsx$|mermaid-renderer\.tsx$|route\.ts$/.test(f)) return []
    return /\bas Error\)\??\.message|instanceof Error \? \w+\.message/.test(src) ? [f] : []
  })
  assert.deepEqual(bad, [])
})
