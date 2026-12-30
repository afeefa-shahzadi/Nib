import type { SupabaseClient, User } from "@supabase/supabase-js"
import { decryptSecret } from "@/lib/crypto"
import { ownRows, PIECE, pieceRef, type Piece } from "@/lib/export/activity"
import { fetchAll, fetchAllFor } from "@/lib/export/fetch-all"

const PERSON = "handle, display_name"

// section in data.json: [table, columns, the column that names the person, order (must be unique)]
// Columns are listed by hand so a new internal column never leaks into someone's download.
export const ACCOUNT_TABLES = {
  // Reading
  reading_history: ["reading_history", `last_read_at, ${PIECE}`, "user_id", "content_object_id"],
  reading_events: ["telemetry_events", "event, piece_id, mode, depth, created_at", "viewer_id", "id"],
  finished_collection_pieces: ["collection_progress", `completed_at, collection:collections(title), ${PIECE}`, "user_id", "id"],
  topics_and_digest: ["reader_preferences", "topics, weekly_digest, digest_sent_at", "user_id", "user_id"],
  muted_and_blocked: ["user_blocks", `kind, created_at, person:profiles!user_blocks_target_id_fkey(${PERSON})`, "user_id", "target_id"],
  recommendation_feedback: ["recommendation_feedback", `is_like, created_at, ${PIECE}`, "user_id", "id"],
  newsletters_you_get: ["author_subscribers", `subscriber_email, created_at, confirmed_at, writer:profiles!author_id(${PERSON})`, "subscriber_id", "id"],
  // Money you spent
  purchases: ["purchases", `id, kind, item_type, amount_paise, currency, status, created_at, payment_id:razorpay_payment_id, writer:profiles!purchases_author_id_fkey(${PERSON}), bundle:bundles(title), collection:collections(title), ${PIECE}`, "user_id", "id"],
  boosts: ["boosts", "id, piece_id, amount_paise, status, created_at, starts_at, ends_at, payment_id:razorpay_payment_id", "sender_id", "id"],
  memberships: ["memberships", `status, started_at, writer:profiles!memberships_author_id_fkey(${PERSON}), tier:membership_tiers(name)`, "user_id", "id"],
  subscriptions: ["payment_subscriptions", "subscription_id:razorpay_subscription_id, status, created_at, current_period_end, cancel_at_period_end", "user_id", "id"],
  reader_pass: ["reader_subscriptions", "subscription_id:razorpay_subscription_id, status, created_at, current_period_end", "user_id", "id"],
  reader_pass_shares: ["reader_pool_distributions", `amount_paise, period_end, writer:profiles!reader_pool_distributions_creator_id_fkey(${PERSON})`, "reader_id", "id"],
  // Money you earned
  earnings: ["earnings_ledger", "source, gross_paise, net_paise, status, created_at", "user_id", "id"],
  payouts: ["payout_requests", "id, amount_paise, status, created_at, reference, processed_at, failure_reason", "user_id", "id"],
  payout_methods: ["payout_methods", "method_type, account_name, account_number, ifsc, vpa, pan, status, is_default, created_at", "user_id", "id"],
  tax_withheld: ["tds_withholdings", "gross_paise, tds_paise, net_paise, quarter, created_at", "user_id", "id"],
  // What you run
  membership_tiers: ["membership_tiers", "id, name, description, price_monthly, price_cents, features, perks, created_at", "author_id", "id"],
  bundles: ["bundles", "id, title, description, outcome_statement, price, visibility, created_at, items:bundle_items(piece_id:content_object_id)", "author_id", "id"],
  debate_rooms: ["debate_rooms", `id, title, prompt, is_public, access_mode, created_at, ${PIECE}`, "created_by", "id"],
  newsletters_sent: ["newsletter_dispatches", "piece_id, subject, recipient_count, status, created_at", "author_id", "id"],
  versions: ["piece_versions", "piece_id, message, is_auto, created_at", "author_id", "id"],
  writers_you_recommend: ["recommendations", "blurb, created_at, recommended_id", "recommender_id", "id"],
  coauthored: ["piece_coauthors", `role, created_at, ${PIECE}`, "user_id", "id"],
  organizations: ["org_members", "role, created_at, organization:organizations(name, slug)", "user_id", "id"],
  // Points
  roles: ["user_roles", "role, created_at", "user_id", "id"],
  stats: ["user_stats", "pieces_read, pieces_written, tips_received, followers_count, current_streak, longest_streak, last_active_date, created_at", "user_id", "user_id"],
  points: ["insight_points", "points, purchased_points, reason, created_at", "user_id", "id"],
  quests: ["daily_quests", "quest_key, points_awarded, completed_at", "user_id", "id"],
  rewards: ["user_reward_claims", "item_type, item_id, claimed_at", "user_id", "id"],
  // Safety and requests
  reports_you_made: ["content_reports", "target_type, target_id, content_object_id, reason, status, created_at", "user_id", "id"],
  moderation: ["moderation_actions", "action, reason, content_object_id, created_at", "target_user_id", "id"],
  appeals: ["restriction_appeals", "reason, status, created_at, reviewed_at", "user_id", "id"],
  counter_notices: ["dmca_counter_notices", "statement, signature, contact, status, created_at", "author_id", "id"],
  waitlist: ["waitlist", "email, item, source, created_at", "user_id", "id"],
} as const satisfies Record<string, readonly [table: string, columns: string, owner: string, order: string]>

type Out = Record<string, unknown>

// Rows that can't go out as they are stored.
const SHAPE: Partial<Record<keyof typeof ACCOUNT_TABLES, (rows: Out[]) => Out[]>> = {
  purchases: (rows) =>
    rows
      .filter((r) => r.status === "paid" || r.status === "reversed") // the rest never took money
      .map(({ status, kind, item_type, piece, ...r }) => {
        const p = piece as Piece | null
        // A receipt names what was bought even if it's gone since; the link goes only while it's public.
        return { ...r, kind: kind ?? item_type, refunded: status === "reversed", piece: p && { id: p.id, title: p.title, url: pieceRef(p)?.url ?? null } }
      }),
  // Bank and tax numbers stay masked, as in Settings: a download gets emailed and synced around.
  payout_methods: (rows) =>
    rows.map(({ account_number, pan, ...r }) => ({
      ...r,
      account_last4: account_number ? decryptSecret(account_number as string).slice(-4) : null,
      pan_last4: pan ? decryptSecret(pan as string).slice(-4) : null,
    })),
  // Reasons people were told. Others can hold moderators' notes or name whoever reported it.
  moderation: (rows) => rows.map(({ reason, ...r }) => (["strike", "suspended", "banned"].includes(r.action as string) ? { ...r, reason } : r)),
}

// Everything else Nib keeps about a person. `db` is the service role: ownRows pins every query to them.
export async function accountRecords(db: SupabaseClient, user: User, pieceIds: string[]) {
  const [sections, unsubscribed, unpublishedEdits] = await Promise.all([
    Promise.all(
      Object.entries(ACCOUNT_TABLES).map(async ([key, [table, columns, owner, order]]) => {
        const rows = await ownRows(db, user.id, table, columns, owner, [order])
        const shape = SHAPE[key as keyof typeof ACCOUNT_TABLES]
        return [key, shape ? shape(rows) : rows.map((r) => ("piece" in r ? { ...r, piece: pieceRef(r.piece) } : r))] as const
      })
    ),
    user.email
      ? fetchAll<Out>((from, to) =>
          db.from("email_unsubscribes").select(`created_at, writer:profiles(${PERSON})`).eq("email", user.email!.toLowerCase()).order("id").range(from, to)
        )
      : [],
    fetchAllFor<Out>(pieceIds, (ids, from, to) =>
      db.from("piece_pending_edits").select("piece_id, blocks, meta, updated_at").in("piece_id", ids).order("piece_id").range(from, to)
    ),
  ])
  return {
    account: { email: user.email ?? null, created_at: user.created_at, last_sign_in_at: user.last_sign_in_at ?? null },
    ...(Object.fromEntries(sections) as Record<keyof typeof ACCOUNT_TABLES, Out[]>),
    emails_turned_off: unsubscribed,
    unpublished_edits: unpublishedEdits,
  }
}
