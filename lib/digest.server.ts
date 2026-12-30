import type nodemailer from "nodemailer"
import type { SupabaseClient } from "@supabase/supabase-js"
import { CONTACT_EMAIL, SITE_URL } from "@/lib/brand"
import { escapeHtml, nibButton, nibLayout } from "@/lib/email-layout"
import { excludeNsfw } from "@/lib/nsfw"
import { sendBulkDispatch } from "@/lib/newsletter-send"
import { cleanTopics } from "@/lib/topics"

// The weekly email: off until a reader turns it on in Settings.
const WEEK = 7 * 86_400_000
const MAX_PIECES = 8

export type DigestPiece = {
  id: string
  title: string
  slug: string
  summary: string | null
  tags: string[] | null
  author_id: string
  author: { handle: string; display_name: string | null } | null
}

/** Writers they follow first, then their topics, then anything else new; never their own, already read, or hidden. */
export function pickDigest(
  pieces: DigestPiece[],
  reader: { id: string; topics: string[]; follows: Set<string>; hidden: Set<string>; read: Set<string> }
): DigestPiece[] {
  const topics = new Set(reader.topics)
  const rank = (p: DigestPiece) => (reader.follows.has(p.author_id) ? 0 : p.tags?.some((t) => topics.has(t)) ? 1 : 2)
  return pieces
    .filter((p) => p.author?.handle && p.author_id !== reader.id && !reader.hidden.has(p.author_id) && !reader.read.has(p.id))
    .map((p, i) => ({ p, i, r: rank(p) }))
    .sort((a, b) => a.r - b.r || a.i - b.i) // newest first within each group
    .slice(0, MAX_PIECES)
    .map((x) => x.p)
}

export function digestHtml(pieces: DigestPiece[], unsubscribeUrl: string) {
  const list = pieces
    .map((p) => {
      const url = `${SITE_URL}/u/${p.author!.handle}/${p.slug}`
      return (
        `<p style="margin:0 0 4px"><a href="${escapeHtml(url)}" style="font-size:17px;font-weight:600">${escapeHtml(p.title || "Untitled piece")}</a></p>` +
        `<p class="nib-muted" style="margin:0 0 4px">${escapeHtml(p.author!.display_name || p.author!.handle)}</p>` +
        `<p style="margin:0 0 22px">${escapeHtml((p.summary ?? "").slice(0, 200))}</p>`
      )
    })
    .join("")
  return nibLayout(`<h1>Your week on Nib</h1>${list}${nibButton("Open your feed", `${SITE_URL}/feed`)}`, {
    preview: pieces.map((p) => p.title).join(" · ").slice(0, 140),
    eyebrow: "Weekly digest",
    footer: "You turned on the weekly digest in Settings.",
    unsubscribeUrl,
  })
}

/** Runs daily; each reader is due a week after their last one. Stops at the deadline, and the rest go out next time. */
export async function sendDigests(db: SupabaseClient, transporter: nodemailer.Transporter, deadline: number, now = Date.now()) {
  const since = new Date(now - WEEK).toISOString()
  // A few hours' slack, so a run that starts slightly early doesn't push someone back a day.
  const due = new Date(now - WEEK + 3 * 3_600_000).toISOString()
  const { data: readers, error } = await db
    .from("reader_preferences")
    .select("user_id, topics, digest_sent_at")
    .eq("weekly_digest", true)
    .or(`digest_sent_at.is.null,digest_sent_at.lt.${due}`)
    .order("digest_sent_at", { ascending: true, nullsFirst: true })
    .limit(500)
  if (error) throw error
  const totals = { sent: 0, queued: 0, nothingNew: 0, skipped: 0, failed: 0 }
  if (!readers?.length) return totals

  const { data: recent, error: recentError } = await excludeNsfw(
    db
      .from("content_objects")
      .select("id, title, slug, summary, tags, author_id, author:profiles!content_objects_author_id_profiles_id_fk(handle, display_name)")
      .eq("status", "published")
      .eq("visibility", "public")
      .gte("published_at", since)
      .order("published_at", { ascending: false })
      .limit(300)
  )
  if (recentError) throw recentError
  const pieces = (recent ?? []) as unknown as DigestPiece[]

  for (const reader of readers) {
    if (Date.now() > deadline) break
    const id = reader.user_id as string
    // Claim first: two overlapping runs can't both email the same person.
    let claim = db.from("reader_preferences").update({ digest_sent_at: new Date(now).toISOString() }).eq("user_id", id).eq("weekly_digest", true)
    claim = reader.digest_sent_at ? claim.eq("digest_sent_at", reader.digest_sent_at) : claim.is("digest_sent_at", null)
    const { data: claimed } = await claim.select("user_id")
    if (!claimed?.length) continue
    // Undone when nothing went out because of a fault, so tomorrow's run tries again.
    const release = () => db.from("reader_preferences").update({ digest_sent_at: reader.digest_sent_at }).eq("user_id", id)
    try {
      const { data: account } = await db.auth.admin.getUserById(id)
      const email = account?.user?.email?.toLowerCase()
      if (!email) {
        totals.skipped++
        continue
      }
      const [off, follows, hidden, read] = await Promise.all([
        db.from("email_unsubscribes").select("email").eq("email", email).is("author_id", null).limit(1),
        db.from("follows").select("author_id").eq("follower_id", id),
        db.from("user_blocks").select("target_id").eq("user_id", id),
        db.from("reading_history").select("content_object_id").eq("user_id", id).gte("last_read_at", since),
      ])
      const bad = off.error ?? follows.error ?? hidden.error ?? read.error
      if (bad) throw bad
      // "Emails from Nib" is off: that wins.
      if (off.data?.length) {
        totals.skipped++
        continue
      }
      const picked = pickDigest(pieces, {
        id,
        topics: cleanTopics(reader.topics),
        follows: new Set((follows.data ?? []).map((r) => r.author_id as string)),
        hidden: new Set((hidden.data ?? []).map((r) => r.target_id as string)),
        read: new Set((read.data ?? []).map((r) => r.content_object_id as string)),
      })
      if (!picked.length) {
        totals.nothingNew++
        continue
      }
      const r = await sendBulkDispatch({
        transporter,
        from: `"Nib" <${process.env.EMAIL_FROM ?? CONTACT_EMAIL}>`,
        subject: `Your week on Nib: ${picked[0].title || "new pieces"}`,
        recipients: [email],
        authorId: `digest:${id}`, // read by the unsubscribe route
        appUrl: SITE_URL,
        html: (url) => digestHtml(picked, url),
        db,
      })
      totals.sent += r.sent
      totals.queued += r.queued
      if (r.lost) {
        totals.failed++
        await release()
      }
    } catch (e) {
      console.error("[digest]", id, e)
      totals.failed++
      await release()
    }
  }
  return totals
}
