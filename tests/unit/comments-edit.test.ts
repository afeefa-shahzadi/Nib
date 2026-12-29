/* eslint-disable @typescript-eslint/no-explicit-any */
// Responses: you can't vote on your own, and only the author can edit one.
import { test, before, mock } from "node:test"
import assert from "node:assert/strict"
import { makeFakeClient, ResolveCtx } from "./fake-supabase"

let fake: ReturnType<typeof makeFakeClient>
mock.module("@/lib/supabase/server", {
  namedExports: { createAdminClient: async () => fake, createClient: async () => fake, createServiceRoleClient: async () => fake },
})
mock.module("@/lib/quests.server", {
  namedExports: { tickQuest: async () => {}, checkReadThreshold: async () => {}, bumpUserStat: async () => {} },
})

let comments: typeof import("@/actions/comments")
before(async () => { comments = await import("@/actions/comments") })

const resolve = (ctx: ResolveCtx): any => {
  if (ctx.table === "content_objects") return { data: { id: "p", status: "published", visibility: "public", author_id: "author" } }
  if (ctx.table === "piece_responses" && ctx.op === "select") return { data: { id: "c1", user_id: "writer", piece_id: "p" } }
  return { data: null, error: null }
}
const writes = () => fake.calls.filter((c) => c.op !== "rpc")

test("voting on your own response is refused", async () => {
  fake = makeFakeClient(resolve, "writer")
  await assert.rejects(comments.toggleCommentVote("c1", 1), /own response/)
  assert.equal(writes().length, 0)
})

test("only the author can edit a response, within the length limit", async () => {
  fake = makeFakeClient(resolve, "author") // piece author, not response author
  await assert.rejects(comments.updateComment("c1", "hi"))
  fake = makeFakeClient(resolve, "writer")
  await assert.rejects(comments.updateComment("c1", "x".repeat(10_001)))
  await assert.rejects(comments.updateComment("c1", "<p> </p>"))
  assert.equal(writes().length, 0)
  await comments.updateComment("c1", "<p>fixed</p>")
  const u: any = fake.calls.find((c) => c.op === "update")
  assert.equal(u.vals.body, "<p>fixed</p>")
  assert.ok(u.vals.edited_at)
})
