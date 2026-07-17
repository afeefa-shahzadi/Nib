import { SupabaseClient } from "@supabase/supabase-js"

// Every email that should receive an author's dispatch: registered followers
// (emails resolved via the auth admin API) plus guest email subscribers
// captured by the subscribe-by-email flow, deduped. Requires a service-role
// client (uses auth.admin.listUsers).
export async function getAuthorRecipientEmails(
  supabaseAdmin: SupabaseClient,
  authorId: string
): Promise<string[]> {
  const emails = new Set<string>()

  const { data: follows } = await supabaseAdmin
    .from("follows")
    .select("follower_id")
    .eq("author_id", authorId)
  const followerIds = new Set(
    (follows ?? []).map((f: { follower_id: string }) => f.follower_id)
  )

  if (followerIds.size > 0) {
    // ponytail: listUsers pages at 1000; move to a profiles.email column or a
    // join if a single author's audience ever exceeds that.
    const { data: users } = await supabaseAdmin.auth.admin.listUsers({
      perPage: 1000,
    })
    for (const u of users?.users ?? []) {
      if (u.email && followerIds.has(u.id)) emails.add(u.email)
    }
  }

  // Guest email subscribers — the subscribe-by-email capture stores a raw
  // email with no account, so these never appear via listUsers.
  const { data: subs } = await supabaseAdmin
    .from("author_subscribers")
    .select("subscriber_email")
    .eq("author_id", authorId)
  for (const s of subs ?? []) {
    if (s.subscriber_email) emails.add(s.subscriber_email)
  }

  return [...emails]
}
