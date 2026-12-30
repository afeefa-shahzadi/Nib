/* eslint-disable @typescript-eslint/no-explicit-any */
import { mock, test } from "node:test"
import assert from "node:assert/strict"
import { makeFakeClient, type ResolveCtx } from "./fake-supabase"

const seen: ResolveCtx[] = []
const writer = { handle: "w", display_name: "Wren" }
const row = { id: "1", amount_paise: 5000, status: "paid", created_at: "2026-12-01", razorpay_payment_id: "pay_1", author: writer, piece: null, bundle: null }
const fake = makeFakeClient((c: ResolveCtx): any => {
  seen.push(c)
  return { data: [
    { ...row, kind: "tip" },
    { ...row, kind: "piece", piece: { title: "Moss", slug: "moss", status: "published" } },
    { ...row, kind: "piece", status: "reversed", piece: { title: "Gone", slug: "gone", status: "archived" } },
  ] }
}, "buyer")
mock.module("@/lib/supabase/server", { namedExports: { createAdminClient: async () => fake, createClient: async () => fake } })

test("purchases are the reader's own, paid or refunded, and link only to live pieces", async () => {
  const { listMyPurchases } = await import("@/actions/purchases")
  const [tip, piece, gone] = await listMyPurchases()
  assert.deepEqual(seen[0].filters, [["user_id", "buyer"], ["in.status", ["paid", "reversed"]]])
  assert.equal(tip.title, "Tip to Wren")
  assert.equal(piece.href, "/u/w/moss")
  assert.deepEqual([gone.href, gone.refunded], [null, true])
})
