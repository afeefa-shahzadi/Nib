import { test } from "node:test"
import assert from "node:assert/strict"
import { quoteLink } from "../../components/reader/highlight-bubble"

test("quote link points at the paragraph with an encoded text fragment", () => {
  assert.equal(quoteLink("https://nib.test/u/a/b#old", "block-1", "a, b & c"), "https://nib.test/u/a/b#block-1:~:text=a%2C%20b%20%26%20c")
  assert.equal(quoteLink("https://nib.test/u/a/b", null, "hi"), "https://nib.test/u/a/b#:~:text=hi")
})
