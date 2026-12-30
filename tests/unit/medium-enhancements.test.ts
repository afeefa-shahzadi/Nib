/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, before, mock } from "node:test"
import assert from "node:assert/strict"
import { makeFakeClient, ResolveCtx } from "./fake-supabase"

process.env.EMAIL_TOKEN_SECRET ??= "test-secret"
let fake: any
const mails: any[] = []
let mailOk = true
const transporter = { sendMail: async (m: any) => { if (!mailOk) throw new Error("down"); mails.push(m); return { messageId: "1" } } }
let limited: string[] = []
mock.module("next/cache", { namedExports: { updateTag: () => {}, revalidatePath: () => {}, unstable_noStore: () => {} } })
mock.module("@/lib/supabase/server", {
  namedExports: { createAdminClient: async () => fake, createClient: async () => fake, createServiceRoleClient: async () => fake },
})
mock.module("@/lib/rate-limit.server", { namedExports: { checkRateLimit: async (bucket: string) => ({ ok: !limited.includes(bucket) }) } })
mock.module("@/lib/email", {
  namedExports: {
    getTransporter: async () => transporter,
    sendEmail: async (to: string, subject: string, html: string) => (mailOk ? (mails.push({ to, subject, html }), { ok: true }) : { ok: false }),
    publishEmail: (p: any) => ({ from: "x", subject: `New piece: ${p.pieceTitle}`, html: p.pieceSummary }),
  },
})

let blocks: typeof import("@/actions/blocks")
let lib: typeof import("@/lib/blocks.server")
let mentions: typeof import("@/lib/mentions.server")
let orgs: typeof import("@/actions/orgs")
let prefs: typeof import("@/actions/preferences")
let digest: typeof import("@/lib/digest.server")
let library: typeof import("@/lib/library.server")
let history: typeof import("@/actions/library")
let letter: typeof import("@/actions/newsletter")
let unsub: typeof import("@/app/api/newsletter/unsubscribe/route")
let tokens: typeof import("@/lib/email-tokens")
before(async () => {
  blocks = await import("@/actions/blocks")
  lib = await import("@/lib/blocks.server")
  mentions = await import("@/lib/mentions.server")
  orgs = await import("@/actions/orgs")
  prefs = await import("@/actions/preferences")
  digest = await import("@/lib/digest.server")
  library = await import("@/lib/library.server")
  history = await import("@/actions/library")
  letter = await import("@/actions/newsletter")
  unsub = await import("@/app/api/newsletter/unsubscribe/route")
  tokens = await import("@/lib/email-tokens")
})
const client = (f: (c: ResolveCtx) => any = () => undefined, user: string | null = "me", email = "me@x.co") => {
  mails.length = 0
  mailOk = true
  limited = []
  return makeFakeClient((c) => f(c) ?? { data: null, error: null }, user, email)
}
const of = (table: string, op: string) => fake.calls.filter((c: any) => c.table === table && c.op === op)

// ---------- mute and block ----------
test("blocking ends follows both ways; muting leaves them", async () => {
  fake = client()
  await blocks.setBlock("them", "block")
  assert.deepEqual(of("user_blocks", "upsert")[0].rows, { user_id: "me", target_id: "them", kind: "block" })
  assert.deepEqual(of("follows", "delete").map((c: any) => Object.fromEntries(c.filters)), [
    { author_id: "me", follower_id: "them" },
    { author_id: "them", follower_id: "me" },
  ])
  fake = client()
  await blocks.setBlock("them", "mute")
  assert.equal(of("follows", "delete").length, 0)
  await assert.rejects(blocks.setBlock("me", "block"), /yourself/)
  fake = client(undefined, null)
  await assert.rejects(blocks.setBlock("them", "mute"), /Sign in/)
})

test("a blocked person can't write to whoever blocked them, and a failed check doesn't let them through", async () => {
  fake = client(({ table }) => (table === "user_blocks" ? { data: [{ user_id: "author" }] } : undefined))
  await assert.rejects(lib.assertNotBlocked(fake, "me", ["author"]), /can't reply here/)
  await lib.assertNotBlocked(fake, "me", ["me", null]) // your own piece asks nothing
  fake = client(() => ({ error: { message: "down" } }))
  await assert.rejects(lib.assertNotBlocked(fake, "me", ["author"]), /try again/)
})

test("a mention of someone who blocked you becomes plain text", async () => {
  const html = `<span data-type="mention" class="m" data-id="ann">@ann</span>`
  const world = (blocked: boolean) => client(({ table }) =>
    table === "profiles" ? { data: [{ id: "a", handle: "ann", mention_policy: "everyone" }] }
    : table === "user_blocks" ? { data: blocked ? [{ user_id: "a" }] : [] } : undefined)
  fake = world(true)
  assert.equal(await mentions.enforceMentionPolicy(fake, html, "me"), "@ann")
  fake = world(false)
  assert.equal(await mentions.enforceMentionPolicy(fake, html, "me"), html)
})

// ---------- organizations ----------
const org = (role: string | null, extra: (c: ResolveCtx) => any = () => undefined) => client((c) => extra(c) ?? (
  c.table === "org_members" ? (c.filters.some(([k]) => k === "user_id") ? { data: role && { role } } : c.filters.some(([k]) => k === "id") ? { data: { org_id: "o", role: "member" } } : { data: [{ id: "m" }] })
  : c.table === "organizations" ? { data: { name: "Moss & <Co>", seats: 5 } }
  : c.table === "org_invites" && c.op === "select" ? { data: [] } : undefined))

test("an invite is emailed with its link, its expiry and safe text", async () => {
  fake = org("admin")
  const r = await orgs.inviteToOrg({ data: { org_id: "o", email: "New@x.co" } })
  assert.equal(r.emailed, 1)
  const row = of("org_invites", "insert")[0].rows[0]
  const days = (Date.parse(row.expires_at) - Date.now()) / 86_400_000
  assert.ok(days > 13.9 && days <= 14)
  assert.equal(mails[0].to, "new@x.co")
  assert.ok(mails[0].html.includes(`/studio/org?invite=${row.token}`))
  assert.ok(mails[0].html.includes("Moss &amp; &lt;Co&gt;"))
})

test("an invite that can't be emailed is still made, and says so", async () => {
  fake = org("owner")
  mailOk = false
  const r = await orgs.inviteToOrg({ data: { org_id: "o", email: "new@x.co" } })
  assert.deepEqual([r.count, r.emailed], [1, 0])
  fake = org("owner")
  limited = ["org-invite-to"]
  assert.equal((await orgs.inviteToOrg({ data: { org_id: "o", email: "new@x.co" } })).emailed, 0)
  assert.equal(mails.length, 0)
})

test("an expired invite can't be used", async () => {
  const invite = (expires_at: string) => org(null, ({ table, op }) =>
    table === "org_invites" && op === "select" ? { data: { id: "i", org_id: "o", role: "member", email: "me@x.co", accepted_at: null, expires_at } } : undefined)
  fake = invite(new Date(Date.now() - 1000).toISOString())
  assert.match((await orgs.acceptOrgInvite({ data: { token: "t" } })).error ?? "", /expired/)
  assert.equal(of("org_members", "insert").length, 0)
  fake = invite(new Date(Date.now() + 60_000).toISOString())
  assert.equal((await orgs.acceptOrgInvite({ data: { token: "t" } })).org_id, "o")
})

test("sending an invite again needs an admin, and replaces the link", async () => {
  const world = (role: string) => org(role, ({ table, op }) =>
    table === "org_invites" && op === "select" ? { data: { id: "i", org_id: "o", role: "admin", email: "a@x.co", accepted_at: null, expires_at: new Date(Date.now() + 60_000).toISOString() } } : undefined)
  fake = world("member")
  await assert.rejects(orgs.resendInvite("i"), /owner or admin/)
  fake = world("owner")
  assert.equal((await orgs.resendInvite("i")).emailed, true)
  assert.ok(mails[0].html.includes(of("org_invites", "update")[0].vals.token))
})

test("only the owner changes roles, never to or from owner", async () => {
  for (const role of ["admin", "member", null]) {
    fake = org(role)
    await assert.rejects(orgs.setMemberRole("m", "admin"), /Only the owner/)
    assert.equal(of("org_members", "update").length, 0)
  }
  fake = org("owner")
  await assert.rejects(orgs.setMemberRole("m", "owner" as any), /admin or member/)
  await orgs.setMemberRole("m", "admin")
  assert.deepEqual(of("org_members", "update")[0].vals, { role: "admin" })
  fake = org("owner", ({ table, filters }) => (table === "org_members" && filters.some(([k]) => k === "id") ? { data: { org_id: "o", role: "owner" } } : undefined))
  await assert.rejects(orgs.setMemberRole("m", "member"), /owner's role/)
})

// ---------- topics and digest ----------
test("topics are cleaned, and saving one setting leaves the other alone", async () => {
  fake = client()
  await prefs.setReaderPreferences({ topics: [" art ", "art", "", "a,b", "x}", 7 as any, "Poetry"] })
  const row = of("reader_preferences", "upsert")[0].rows
  assert.deepEqual(row.topics, ["art", "Poetry"])
  assert.equal("weekly_digest" in row, false)
  await prefs.setReaderPreferences({ weeklyDigest: true })
  assert.equal("topics" in of("reader_preferences", "upsert")[1].rows, false)
})

const piece = (id: string, author_id: string, tags: string[] = []) => ({ id, title: `T ${id}`, slug: id, summary: "<b>", tags, author_id, author: { handle: author_id, display_name: null } })

test("a digest puts followed writers first, then topics, and leaves out hidden, read and own pieces", () => {
  const list = [piece("new", "x"), piece("topic", "y", ["art"]), piece("followed", "z"), piece("hidden", "h", ["art"]), piece("read", "z"), piece("own", "me")]
  const reader = { id: "me", topics: ["art"], follows: new Set(["z"]), hidden: new Set(["h"]), read: new Set(["read"]) }
  assert.deepEqual(digest.pickDigest(list, reader).map((p) => p.id), ["followed", "topic", "new"])
  assert.ok(!digest.digestHtml(list, "u").includes("<b>"))
})

const digestWorld = (over: { off?: boolean; claimed?: boolean; pieces?: any[] } = {}) => {
  const c: any = client(({ table, op }) =>
    table === "reader_preferences" ? (op === "select" ? { data: [{ user_id: "r", topics: [], digest_sent_at: null }] } : { data: over.claimed === false ? [] : [{ user_id: "r" }] })
    : table === "content_objects" ? { data: over.pieces ?? [piece("p", "x")] }
    : table === "email_unsubscribes" ? { data: over.off ? [{ email: "r@x.co" }] : [] } : { data: [] })
  c.auth.admin = { getUserById: async () => ({ data: { user: { email: "R@x.co" } } }) }
  // The run claims a reader with update().eq().select(): record it like any other update.
  return c
}
const run = () => digest.sendDigests(fake, transporter as any, Date.now() + 10_000)

test("the digest goes out once, with its own unsubscribe link", async () => {
  fake = digestWorld()
  assert.equal((await run()).sent, 1)
  assert.equal(mails[0].to, "r@x.co")
  assert.match(mails[0].headers["List-Unsubscribe"], /a=digest:r&/)
  fake = digestWorld({ claimed: false }) // another run got there first
  assert.equal((await run()).sent, 0)
  assert.equal(mails.length, 0)
})

test("no digest when all Nib emails are off, or when there is nothing new", async () => {
  fake = digestWorld({ off: true })
  assert.equal((await run()).skipped, 1)
  fake = digestWorld({ pieces: [] })
  assert.equal((await run()).nothingNew, 1)
  assert.equal(mails.length, 0)
})

test("the digest's unsubscribe link only turns off the digest", async () => {
  fake = client()
  const req = (token: string) => ({ nextUrl: new URL(`http://x/?e=r@x.co&a=digest:r&t=${token}`) }) as any
  assert.equal((await unsub.POST(req("forged"))).status, 400)
  assert.equal((await unsub.POST(req(tokens.signEmailToken("unsubscribe", "r@x.co", "digest:r")))).status, 200)
  assert.deepEqual(of("reader_preferences", "update")[0].vals, { weekly_digest: false })
  assert.equal(of("email_unsubscribes", "insert").length, 0)
})

// ---------- library ----------
test("the library links only to pieces that can still be opened", () => {
  const p = (status: string, visibility: string) => library.openPiece({ id: "1", title: "T", slug: "s", status, visibility, author: { handle: "ann", display_name: "Ann" } })
  assert.equal(p("published", "public")?.href, "/u/ann/s")
  assert.equal(p("draft", "public"), null)
  assert.equal(p("published", "private"), null)
  assert.equal(library.openPiece(null), null)
})

test("removing one piece from history never clears the rest", async () => {
  fake = client()
  await assert.rejects(history.removeFromHistory(undefined as any), /Pick a piece/)
  assert.equal(of("reading_history", "delete").length, 0)
  await history.removeFromHistory("p")
  assert.deepEqual(of("reading_history", "delete")[0].filters, [["user_id", "me"], ["content_object_id", "p"]])
})

// ---------- publish screen ----------
test("a test email goes only to the writer of the piece", async () => {
  const world = (author_id: string) => client(({ table }) => (table === "content_objects" ? { data: { slug: "s", author_id, author: { handle: "me", display_name: "Me" } } } : undefined))
  fake = world("someone")
  await assert.rejects(letter.sendTestEmail("p", { title: "T", summary: "" }), /not found/)
  fake = world("me")
  assert.deepEqual(await letter.sendTestEmail("p", { title: " Moss ", summary: "s" }), { ok: true, to: "me@x.co" })
  assert.equal(mails.length, 1)
  assert.equal(mails[0].subject, "[Test] New piece: Moss")
  mailOk = false
  assert.equal((await letter.sendTestEmail("p", { title: "T", summary: "" })).ok, false)
})
