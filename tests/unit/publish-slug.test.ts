import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { publishSlug } from "@/actions/content/helpers"

test("a first publish takes its address from the title and keeps the unique ending", () => {
  assert.equal(publishSlug("untitled-piece-eq407", "Leaving Substack, for good!"), "leaving-substack-for-good-eq407")
  assert.equal(publishSlug("old-working-title-ab12c", "Final title"), "final-title-ab12c")
})

test("a long title never leaves a double dash, and a title with no Latin letters drops 'untitled'", () => {
  const long = publishSlug("untitled-piece-eq407", "a".repeat(79) + " bcd")
  assert.equal(long, "a".repeat(79) + "-eq407")
  assert.equal(publishSlug("untitled-piece-eq407", "मेरी कहानी"), "piece-eq407")
})

test("both ways of publishing set the address, only when the piece was never live and has no address its author chose", () => {
  for (const f of ["actions/content/pieces/creator/mutations.ts", "app/api/cron/publish/route.ts"])
    assert.match(readFileSync(f, "utf8"), /slug_custom || \w+\.published_at \? \w+\.slug : publishSlug\(/, f)
})
