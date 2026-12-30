/* eslint-disable @typescript-eslint/no-explicit-any */
import { before, mock, test } from "node:test"
import assert from "node:assert/strict"
import { makeFakeClient, type ResolveCtx } from "./fake-supabase"
import { applyStrike, assertNotRestricted } from "@/lib/restrictions"

const USER = "11111111-1111-4111-8111-111111111111"
const ADMIN = "22222222-2222-4222-8222-222222222222"
let fake: ReturnType<typeof makeFakeClient>
let mail: string[] = []
mock.module("@/lib/supabase/server", {
  namedExports: { createAdminClient: async () => fake, createClient: async () => fake, createServiceRoleClient: async () => fake },
})
mock.module("@/lib/email", { namedExports: { sendEmail: async (...a: string[]) => { mail = a; return { ok: true } } } })
let admin: typeof import("@/actions/admin/users")
before(async () => { admin = await import("@/actions/admin/users") })

const setup = (role: string, rpc: any = { data: null, error: null }) => {
  mail = []
  fake = makeFakeClient(({ table, op }: ResolveCtx): any =>
    op === "rpc" ? rpc : table === "user_roles" ? { data: [{ role }] } : { data: null, error: null }, ADMIN)
  ;(fake as any).auth.admin = { getUserById: async () => ({ data: { user: { email: "p@x.test" } } }) }
}
const rpcs = () => fake.calls.filter((c) => c.op === "rpc") as any[]

test("only an admin can search people, change access or read the log", async () => {
  setup("creator")
  await assert.rejects(admin.findUsers({ q: "a" }), /Unauthorized/)
  await assert.rejects(admin.setUserAccess({ userId: USER, action: "ban", reason: "spam" }), /Unauthorized/)
  await assert.rejects(admin.listAudit(), /Unauthorized/)
  assert.equal(rpcs().length, 0)
})

test("a ban needs a reason and can't be aimed at yourself", async () => {
  setup("admin")
  await assert.rejects(admin.setUserAccess({ userId: USER, action: "ban", reason: "  " }), /Add a reason/)
  await assert.rejects(admin.setUserAccess({ userId: ADMIN, action: "ban", reason: "x" }), /your own access/)
  await assert.rejects(admin.setUserAccess({ userId: USER, action: "suspend", days: 9999 as any, reason: "x" }), /how long/)
  assert.equal(rpcs().length, 0)
})

test("a ban is saved, then emailed with the reason made safe", async () => {
  setup("admin")
  assert.deepEqual(await admin.setUserAccess({ userId: USER, action: "ban", reason: "<b>spam</b>" }), { emailed: true })
  assert.equal(rpcs().length, 1)
  assert.match(mail[1], /banned/)
  assert.ok(mail[2].includes("&lt;b&gt;spam") && !mail[2].includes("<b>spam"))
})

test("a refusal from the database is explained and nobody is emailed", async () => {
  setup("admin", { data: null, error: { message: "target_is_admin" } })
  await assert.rejects(admin.setUserAccess({ userId: USER, action: "ban", reason: "x" }), /is an admin/)
  assert.deepEqual(mail, [])
})

test("a warning strike doesn't lift a suspension already in place", async () => {
  const strike = async (restricted_until: string | null) => {
    const f = makeFakeClient(({ table, op }: ResolveCtx): any => (table === "profiles" && op === "select" ? { data: { strikes: 0, restricted_until } } : { data: null }))
    await applyStrike(f as any, { authorId: "a", moderatorId: "m" })
    return (f.calls.find((c) => c.table === "profiles" && c.op === "update") as any).vals
  }
  const soon = new Date(Date.now() + 5 * 86_400_000).toISOString()
  assert.equal((await strike("infinity")).restricted_until, "infinity")
  assert.equal((await strike(soon)).restricted_until, soon)
  assert.ok(!("restricted_reason" in (await strike(soon))), "the admin's reason stays")
  assert.equal((await strike("2020-01-01T00:00:00Z")).restricted_until, null)
})

test("a suspended person is told why", async () => {
  const f = makeFakeClient((): any => ({ data: { restricted_until: new Date(Date.now() + 1e9).toISOString(), restricted_reason: "Spam comments" } }))
  await assert.rejects(assertNotRestricted(f as any, "u", "publish"), /Spam comments\. You can appeal/)
})
