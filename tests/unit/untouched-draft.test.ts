import { test } from "node:test"
import assert from "node:assert/strict"
import { isUntouchedDraft } from "../../lib/content/publishable"

test("only an untitled draft with no content counts as untouched", () => {
  const empty = [{ type: "paragraph", content: { text: "" } }]
  assert.equal(isUntouchedDraft("Untitled piece", empty), true)
  assert.equal(isUntouchedDraft("", []), true)
  assert.equal(isUntouchedDraft("My title", empty), false)
  assert.equal(isUntouchedDraft("Untitled piece", [{ type: "paragraph", content: { html: "<p>hi</p>" } }]), false)
  assert.equal(isUntouchedDraft("Untitled piece", [{ type: "image", content: {} }]), false)
})
