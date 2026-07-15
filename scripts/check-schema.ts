import { createClient } from "@supabase/supabase-js"

const SUPABASE_URL = "https://ywaqihuivcsdfugeibga.supabase.co"
const SUPABASE_SECRET = process.env.SUPABASE_SECRET_KEY!

const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET, {
  auth: { autoRefreshToken: false, persistSession: false },
})

async function checkBranches() {
  const { data, error } = await supabase.from("branches").select("*")
  console.log("Branches error:", JSON.stringify(error, null, 2))
  console.log("Branches:", data)
}
checkBranches()
