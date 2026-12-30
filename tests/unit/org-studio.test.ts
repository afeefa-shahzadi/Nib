/* eslint-disable @typescript-eslint/no-explicit-any */
// Studio Org page: seat limits, invite checks, invites admin-only, joining a full org.
import { test, before, mock } from "node:test"
import assert from "node:assert/strict"
import { makeFakeClient } from "./fake-supabase"

let fake: ReturnType<typeof makeFakeClient>
mock.module("@/lib/supabase/server", {
  namedExports: {
    createAdminClient: async () => fake,
    createClient: async () => fake,
    createServiceRoleClient: async () => fake,
  },
})
mock.module("@/lib/email", { namedExports: { sendEmail: async () => ({ ok: true }) } })
mock.module("next/cache", {
  namedExports: { revalidatePath: () => {}, unstable_noStore: () => {}, updateTag: () => {} },
})
let orgs: typeof import("@/actions/orgs")
before(async () => {
  orgs = await import("@/actions/orgs")
})

// An org with `seats`, `members` member rows and `pending` invite emails; caller has `role`.
function world({ seats = 3, members = 1, pending = [] as string[], role = "owner", email = "me@x.co" } = {}) {
  return makeFakeClient(
    ({ table, op, filters, columns }) => {
      const has = (k: string) => filters.some(([c]) => c === k)
      if (table === "org_members" && op === "select") {
        if (has("user_id")) return { data: role ? { role } : null }
        return { data: Array.from({ length: members }, (_, i) => ({ id: `m${i}`, user_id: `u${i}`, role: i ? "member" : "owner", created_at: "" })) }
      }
      if (table === "organizations" && op === "select")
        return { data: { id: "o1", seats, name: "Acme", slug: "acme", plan: "org", owner_id: "u0", created_at: "" } }
      if (table === "org_invites" && op === "select") {
        if (has("token")) return { data: { id: "i1", org_id: "o1", role: "member", email, accepted_at: null } }
        if (columns?.includes("token") || has("is.accepted_at"))
          return { data: pending.map((e, i) => ({ id: `i${i}`, email: e, role: "member", token: `t${i}`, accepted_at: null, created_at: "" })) }
      }
      if (table === "profiles") return { data: [] }
      return { error: null }
    },
    "u1",
    email
  )
}
const inserted = () => fake.calls.filter((c) => c.table === "org_invites" && c.op === "insert").flatMap((c: any) => c.rows)

test("invites stop at the seat limit, counting pending invites", async () => {
  fake = world({ seats: 3, members: 1, pending: ["p@x.co"] })
  const r = await orgs.bulkInviteMembers({ data: { org_id: "o1", emails: ["a@x.co", "b@x.co"] } })
  assert.equal(inserted().length, 1)
  assert.equal(r.count, 1)
  assert.equal(r.noSeat, 1)
})

test("a full org refuses a single invite with a clear message", async () => {
  fake = world({ seats: 2, members: 1, pending: ["p@x.co"] })
  await assert.rejects(orgs.inviteToOrg({ data: { org_id: "o1", email: "a@x.co" } }), /seats/)
  assert.equal(inserted().length, 0)
})

test("bad and duplicate emails are skipped, not stored", async () => {
  fake = world({ seats: 10, pending: ["p@x.co"] })
  const r = await orgs.bulkInviteMembers({ data: { org_id: "o1", emails: ["nope", "P@x.co", "a@x.co", "A@X.co"] } })
  assert.deepEqual(inserted().map((x: any) => x.email), ["a@x.co"])
  assert.equal(r.invalid, 1)
  assert.equal(r.duplicate, 2)
})

test("plain members get no invites or invite links", async () => {
  fake = world({ role: "member", pending: ["p@x.co"] })
  const d = await orgs.getOrgDetail({ data: { org_id: "o1" } })
  assert.deepEqual(d.invites, [])
})

test("admins see pending invites", async () => {
  fake = world({ role: "admin", pending: ["p@x.co"] })
  const d = await orgs.getOrgDetail({ data: { org_id: "o1" } })
  assert.equal(d.invites.length, 1)
})

test("accepting an invite to a full org fails before joining", async () => {
  fake = world({ seats: 2, members: 2, role: "", email: "me@x.co" })
  // Returned, not thrown: production hides the text of thrown errors.
  assert.match((await orgs.acceptOrgInvite({ data: { token: "t" } })).error ?? "", /full/)
  assert.ok(!fake.calls.some((c) => c.table === "org_members" && c.op === "insert"))
})
