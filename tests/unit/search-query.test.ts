import { test } from "node:test"
import assert from "node:assert/strict"
import { searchTerms, titlePattern, profileQuery } from "../../lib/search-query"

test("searchTerms gives one safe prefix term per word, in any alphabet", () => {
  assert.deepEqual(searchTerms("  chart  graphs! "), ["chart:*", "graphs:*"])
  assert.deepEqual(searchTerms("'); drop|a&!b -- it's"), ["drop:*", "a:*", "b:*", "it:*", "s:*"])
  assert.deepEqual(searchTerms("हिन्दी लेख"), ["हिन्दी:*", "लेख:*"])
  assert.deepEqual(searchTerms("!!!"), [])
})

test("titlePattern trims plurals and wildcards", () => {
  assert.equal(titlePattern("charts"), "%chart%")
  assert.equal(titlePattern("boxes"), "%box%")
  assert.equal(titlePattern("glass"), "%glass%")
  assert.equal(titlePattern("bus"), "%bus%")
  assert.equal(titlePattern("100%_x"), "%100x%")
})

test("profileQuery strips @ and filter syntax", () => {
  assert.equal(profileQuery("@nib"), "nib")
  assert.equal(profileQuery("a,b(c)"), "a b c")
  assert.equal(profileQuery("  Nib  "), "Nib")
})
