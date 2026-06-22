/**
 * Quick env + connectivity test.
 * Run: npx tsx tests/verify-env.ts
 */

async function main() {
  const dotenv = await import("fs").then((fs) =>
    fs.readFileSync(".env.local", "utf-8")
  )
  const vars: Record<string, string> = {}
  for (const line of dotenv.split("\n")) {
    const match = line.match(/^([A-Z_]+)=(.+)$/)
    if (match) vars[match[1]] = match[2]
  }

  const results: { name: string; status: string; detail?: string }[] = []

  // 1. Supabase
  const sbUrl = vars.NEXT_PUBLIC_SUPABASE_URL
  const sbKey = vars.SUPABASE_SECRET_KEY
  if (!sbUrl || !sbKey) {
    results.push({
      name: "Supabase",
      status: "❌ MISSING",
      detail: `URL=${sbUrl ? "set" : "empty"}, SERVICE_ROLE_KEY=${sbKey ? "set" : "empty"}`,
    })
  } else {
    try {
      const res = await fetch(`${sbUrl}/rest/v1/`, {
        headers: {
          apikey: sbKey,
          Authorization: `Bearer ${sbKey}`,
        },
      })
      results.push({
        name: "Supabase",
        status: res.ok ? "✅ OK" : `⚠️ HTTP ${res.status}`,
        detail: `${res.status} ${res.statusText}`,
      })
    } catch (e) {
      results.push({
        name: "Supabase",
        status: "❌ FAILED",
        detail: (e as Error).message,
      })
    }
  }

  // 2. Mistral
  const mistralKey = vars.MISTRAL_API_KEY
  if (!mistralKey) {
    results.push({
      name: "Mistral AI",
      status: "❌ MISSING",
      detail: "MISTRAL_API_KEY is empty",
    })
  } else {
    try {
      const res = await fetch("https://api.mistral.ai/v1/models", {
        headers: { Authorization: `Bearer ${mistralKey}` },
      })
      const body = await res.json().catch(() => ({}))
      results.push({
        name: "Mistral AI",
        status: res.ok ? "✅ OK" : `⚠️ HTTP ${res.status}`,
        detail: res.ok
          ? `${(body as { data?: unknown[] })?.data?.length ?? "?"} models available`
          : JSON.stringify(body).slice(0, 100),
      })
    } catch (e) {
      results.push({
        name: "Mistral AI",
        status: "❌ FAILED",
        detail: (e as Error).message,
      })
    }
  }

  // 3. Razorpay
  const rzId = vars.RAZORPAY_KEY_ID
  const rzSecret = vars.RAZORPAY_KEY_SECRET
  if (!rzId || !rzSecret) {
    results.push({
      name: "Razorpay",
      status: "❌ MISSING",
      detail: `KEY_ID=${rzId ? "set" : "empty"}, KEY_SECRET=${rzSecret ? "set" : "empty"}`,
    })
  } else {
    try {
      const auth =
        "Basic " + Buffer.from(`${rzId}:${rzSecret}`).toString("base64")
      const res = await fetch("https://api.razorpay.com/v1/payments?count=1", {
        headers: { Authorization: auth },
      })
      results.push({
        name: "Razorpay",
        status: res.ok ? "✅ OK" : `⚠️ HTTP ${res.status}`,
        detail: `${res.status} ${res.statusText}`,
      })
    } catch (e) {
      results.push({
        name: "Razorpay",
        status: "❌ FAILED",
        detail: (e as Error).message,
      })
    }
  }

  // Print results
  console.log("\n╔══════════════════════════════════════════╗")
  console.log("║   Mycelium Environment Verification     ║")
  console.log("╚══════════════════════════════════════════╝\n")
  for (const r of results) {
    console.log(`  ${r.status}  ${r.name}`)
    if (r.detail) console.log(`       ${r.detail}`)
  }
  console.log("")

  const failed = results.filter((r) => r.status.includes("❌"))
  if (failed.length > 0) {
    console.log(
      `⚠️  ${failed.length} service(s) not configured. Fill values in .env.local\n`
    )
    process.exit(1)
  } else {
    console.log("🎉 All services connected!\n")
  }
}

main()
