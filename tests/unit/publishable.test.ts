import { test } from "node:test"
import assert from "node:assert/strict"
import { publishProblem } from "../../lib/content/publishable"

test("blocks untitled or blank titles", () => {
  const body = [{ type: "paragraph", content: { text: "Hello" } }]
  assert.match(publishProblem("Untitled piece", body)!, /title/)
  assert.match(publishProblem("  ", body)!, /title/)
})

test("blocks empty bodies, including empty html", () => {
  assert.match(publishProblem("Real", [])!, /empty/)
  assert.match(publishProblem("Real", [{ type: "paragraph", content: { text: "", html: "<p> </p>" } }])!, /empty/)
})

test("allows text or non-text blocks", () => {
  assert.equal(publishProblem("Real", [{ type: "paragraph", content: { html: "<p>Hi</p>" } }]), null)
  assert.equal(publishProblem("Real", [{ type: "image", content: { url: "x" } }]), null)
})
