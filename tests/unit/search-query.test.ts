import { test } from "node:test"
import assert from "node:assert/strict"
import { toTsQuery, titlePattern, profileQuery } from "../../lib/search-query"

test("toTsQuery prefix-ANDs sanitized terms", () => {
  assert.equal(toTsQuery("  chart  graphs! "), "chart:* & graphs:*")
  assert.equal(toTsQuery("'); drop"), "drop:*")
  assert.equal(toTsQuery("!!!"), "")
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
