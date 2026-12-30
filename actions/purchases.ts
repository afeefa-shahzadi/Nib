"use server"
import { createAdminClient, createClient } from "@/lib/supabase/server"
import { UserError } from "@/lib/user-error"

export type Purchase = {
  id: string
  kind: string
  title: string
  href: string | null
  writer: { handle: string | null; display_name: string | null } | null
  amountPaise: number
  refunded: boolean
  date: string
  paymentId: string | null
}

type Row = {
  id: string
  kind: string | null
  item_type: string | null
  amount_paise: number
  status: string
  created_at: string
  razorpay_payment_id: string | null
  author: Purchase["writer"]
  piece: { title: string | null; slug: string | null; status: string } | null
  bundle: { title: string | null } | null
}

// Everything the signed-in reader has paid a writer for, newest first. Abandoned and failed checkouts
// never took money, so they're left out.
// ponytail: newest 200, no paging; page it when someone gets near that.
export async function listMyPurchases(): Promise<Purchase[]> {
  const { data: auth } = await (await createClient()).auth.getUser()
  if (!auth?.user) throw new UserError("Unauthorized")
  const db = await createAdminClient()
  const { data, error } = await db
    .from("purchases")
    .select(
      "id, kind, item_type, amount_paise, status, created_at, razorpay_payment_id, author:profiles!purchases_author_id_fkey(handle, display_name), piece:content_objects(title, slug, status), bundle:bundles(title)"
    )
    .eq("user_id", auth.user.id)
    .in("status", ["paid", "reversed"])
    .order("created_at", { ascending: false })
    .limit(200)
  if (error) {
    console.error("[purchases]", error)
    throw new UserError("Couldn't load your purchases. Try again.")
  }
  return ((data ?? []) as unknown as Row[]).map((r) => {
    const kind = r.kind ?? r.item_type ?? "purchase"
    const name = r.author?.display_name ?? r.author?.handle ?? "a writer"
    const title =
      kind === "tip" ? `Tip to ${name}`
      : kind === "membership" ? `Membership: ${name}`
      : kind === "bundle" ? (r.bundle?.title ?? "Bundle")
      : (r.piece?.title ?? "Piece")
    return {
      id: r.id,
      kind,
      title,
      href: r.piece?.slug && r.piece.status === "published" && r.author?.handle ? `/u/${r.author.handle}/${r.piece.slug}` : null,
      writer: r.author,
      amountPaise: r.amount_paise,
      refunded: r.status === "reversed",
      date: r.created_at,
      paymentId: r.razorpay_payment_id,
    }
  })
}
