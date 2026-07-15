import { createClient } from "@supabase/supabase-js"

const SUPABASE_URL = "https://ywaqihuivcsdfugeibga.supabase.co"
const SUPABASE_SECRET = process.env.SUPABASE_SECRET_KEY!

const CREATOR_ID = "22caf1fd-66f4-4cf5-8d36-4986baa65062"
const READER_ID = "9097a498-f30f-4662-84e4-9cd03e585b5a"

const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET, {
  auth: { autoRefreshToken: false, persistSession: false },
})

async function main() {
  console.log("🔧 Running seed patch...\n")

  // Check purchases schema
  console.log("Checking purchases table columns...")
  const { error: pErr } = await supabase.from("purchases").select("*").limit(0)
  console.log("purchases columns check - error:", pErr?.message ?? "OK")

  // Insert tip with correct columns
  // Try recipient_id first (from original schema), then author_id
  console.log("\nSeeding tip with correct column names...")
  // Try with recipient_id (original column)
  const { error: t1 } = await supabase.from("tips").insert({
    id: "da111111-1111-1111-1111-111111111111",
    sender_id: READER_ID,
    recipient_id: CREATOR_ID, // original column name
    amount_paise: 50000,
    status: "paid",
    razorpay_order_id: "order_tip_1",
    razorpay_payment_id: "pay_tip_1",
  })
  if (!t1) {
    console.log("✓ Tip inserted with recipient_id")
  } else {
    console.warn("tip with recipient_id:", t1.message)
    // Try with author_id
    const { error: t2 } = await supabase.from("tips").insert({
      id: "da111111-1111-1111-1111-111111111111",
      sender_id: READER_ID,
      author_id: CREATOR_ID, // added column name
      amount_paise: 50000,
      status: "paid",
      razorpay_order_id: "order_tip_1",
      razorpay_payment_id: "pay_tip_1",
    })
    if (!t2) {
      console.log("✓ Tip inserted with author_id")
    } else {
      console.warn("tip with author_id:", t2.message)
    }
  }

  // Insert purchases with item_id
  console.log("\nSeeding purchases with item_id (required NOT NULL)...")

  // item_id was the original column name - use bundle/content_object IDs
  const { error: p1 } = await supabase.from("purchases").insert({
    id: "eb111111-1111-1111-1111-111111111111",
    user_id: READER_ID,
    item_id: "ea111111-1111-1111-1111-111111111111", // bundle ID
    item_type: "bundle",
    amount_paise: 149900,
    razorpay_order_id: "order_bundle_1",
    razorpay_payment_id: "pay_bundle_1",
    status: "paid",
  })
  if (!p1) console.log("✓ Bundle purchase inserted")
  else console.warn("bundle purchase:", p1.message)

  const { error: p2 } = await supabase.from("purchases").insert({
    id: "eb222222-2222-2222-2222-222222222222",
    user_id: READER_ID,
    item_id: "b3333333-3333-3333-3333-333333333333", // content_object ID
    item_type: "piece",
    amount_paise: 30000,
    razorpay_order_id: "order_piece_1",
    razorpay_payment_id: "pay_piece_1",
    status: "paid",
  })
  if (!p2) console.log("✓ Piece purchase inserted")
  else console.warn("piece purchase:", p2.message)

  // payment_subscriptions: try simpler insert without new columns
  console.log("\nSeeding payment_subscriptions with minimal columns...")
  const { error: ps } = await supabase.from("payment_subscriptions").insert({
    id: "f2222222-2222-2222-2222-222222222222",
    user_id: READER_ID,
    razorpay_subscription_id: "sub_test_12345",
    status: "active",
  })
  if (!ps) console.log("✓ payment_subscription inserted")
  else console.warn("payment_subscription:", ps.message)

  // Seed a few follows for feed content
  console.log("\nSeeding follows for feed...")
  const { error: f1 } = await supabase.from("follows").insert({
    follower_id: READER_ID,
    author_id: CREATOR_ID,
  })
  if (!f1) console.log("✓ Follow inserted")
  else console.warn("follow:", f1.message)

  console.log("\n✅ Patch complete!")
}

main().catch((e) => {
  console.error("❌ Patch failed:", e)
  process.exit(1)
})
