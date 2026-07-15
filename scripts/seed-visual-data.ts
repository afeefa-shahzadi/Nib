import { createClient } from "@supabase/supabase-js"

const SUPABASE_URL = "https://ywaqihuivcsdfugeibga.supabase.co"
const SUPABASE_SECRET = process.env.SUPABASE_SECRET_KEY!

const CREATOR_ID = "22caf1fd-66f4-4cf5-8d36-4986baa65062"
const READER_ID = "9097a498-f30f-4662-84e4-9cd03e585b5a"

const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET, {
  auth: { autoRefreshToken: false, persistSession: false },
})

async function cleanup() {
  console.log("Step 2: Cleaning up old seed data...")

  const tables = [
    "debate_messages",
    "debate_rooms",
    "relationships",
    "branches",
    "bundle_purchases",
    "purchases",
    "bundles",
    "memberships",
    "payment_subscriptions",
    "membership_tiers",
    "org_members",
    "organizations",
    "content_objects",
    "workspace_members",
    "workspaces",
    "daily_quests",
    "insight_points",
    "reading_streaks",
    "tips",
    "earnings_ledger",
    "payout_requests",
    "notifications",
    "follows",
  ]

  for (const table of tables) {
    try {
      await supabase
        .from(table as never)
        .delete()
        .neq("id", "00000000-0000-0000-0000-000000000000")
    } catch {
      // table may not exist yet
    }
  }
  console.log("Cleanup done (best-effort).")
}

async function seedWorkspace() {
  console.log("Step 3: Seeding workspace...")

  const { error: ws } = await supabase.from("workspaces").insert({
    id: "a1111111-1111-1111-1111-111111111111",
    owner_id: CREATOR_ID,
    name: "Visual Creator Studio",
    slug: "creator-studio",
  })
  if (ws) console.warn("workspace:", ws.message)

  const { error: wm } = await supabase.from("workspace_members").insert({
    workspace_id: "a1111111-1111-1111-1111-111111111111",
    user_id: CREATOR_ID,
    role: "owner",
  })
  if (wm) console.warn("workspace_member:", wm.message)
}

async function seedContent() {
  console.log("Step 4: Seeding content objects...")

  const pieces: Array<{
    id: string
    title: string
    slug: string
    summary: string
    status: string
    tags: string[]
    published_at?: string
  }> = [
    {
      id: "b1111111-1111-1111-1111-111111111111",
      title: "The Future of Agentic AI Coding",
      slug: "agentic-ai-coding",
      summary:
        "Exploring next-gen developer-agent workflows and multi-agent systems.",
      status: "draft",
      tags: ["ai", "coding", "agents"],
    },
    {
      id: "b2222222-2222-2222-2222-222222222222",
      title: "Understanding Subspaces in Quantum Computation",
      slug: "quantum-subspaces",
      summary:
        "A mathematical walkthrough of quantum subspaces and error correction.",
      status: "draft",
      tags: ["quantum", "math", "physics"],
    },
    {
      id: "b3333333-3333-3333-3333-333333333333",
      title: "Decentralized Protocols for Autonomous Knowledge Exchange",
      slug: "decentralized-knowledge",
      summary:
        "How peer-to-peer protocols can foster distributed researcher networks.",
      status: "published",
      tags: ["web3", "research", "decentralization"],
      published_at: new Date(Date.now() - 10 * 86400_000).toISOString(),
    },
    {
      id: "b4444444-4444-4444-4444-444444444444",
      title: "A Deep Dive into WebAssembly and Edge Computing",
      slug: "wasm-edge-computing",
      summary:
        "Analyzing modern edge runtimes and cold-start characteristics of WASM execution.",
      status: "published",
      tags: ["webassembly", "edge", "systems"],
      published_at: new Date(Date.now() - 8 * 86400_000).toISOString(),
    },
    {
      id: "b5555555-5555-5555-5555-555555555555",
      title: "Vector Databases vs. Relational Storage for LLM RAG Systems",
      slug: "vector-vs-relational-rag",
      summary:
        "Benchmark analysis of Postgres pgvector against native vector stores under heavy workloads.",
      status: "published",
      tags: ["database", "llm", "rag"],
      published_at: new Date(Date.now() - 4 * 86400_000).toISOString(),
    },
  ]

  for (const p of pieces) {
    const { error } = await supabase.from("content_objects").insert({
      id: p.id,
      workspace_id: "a1111111-1111-1111-1111-111111111111",
      author_id: CREATOR_ID,
      title: p.title,
      slug: p.slug,
      summary: p.summary,
      status: p.status,
      visibility: "public",
      tags: p.tags,
      published_at: p.published_at ?? null,
    })
    if (error) console.warn(`content_object ${p.slug}:`, error.message)
  }
}

async function seedBlocks() {
  console.log("Step 4b: Seeding blocks for published pieces...")

  const ALL_MODES = ["skim", "standard", "expert", "teach", "debate"]
  const STANDARD_UP = ["standard", "expert", "teach", "debate"]
  const EXPERT_ONLY = ["expert", "teach"]

  const blocks = [
    // ── b3333333: Decentralized Protocols ──────────────────────────────
    {
      content_object_id: "b3333333-3333-3333-3333-333333333333",
      type: "heading",
      order: 0,
      semantic_role: "heading",
      mode_visibility: ALL_MODES,
      content: { text: "Why Decentralization Changes Everything" },
    },
    {
      content_object_id: "b3333333-3333-3333-3333-333333333333",
      type: "paragraph",
      order: 1,
      semantic_role: "claim",
      mode_visibility: ALL_MODES,
      content: {
        text: "Centralized platforms have served us well — but they come with a single point of failure, a single point of censorship, and a single point of profit extraction. Peer-to-peer protocols flip the incentive structure entirely.",
      },
    },
    {
      content_object_id: "b3333333-3333-3333-3333-333333333333",
      type: "callout",
      order: 2,
      semantic_role: "context",
      mode_visibility: ALL_MODES,
      content: {
        text: "Key Insight: In a decentralized network, every node is both producer and consumer of value.",
      },
    },
    {
      content_object_id: "b3333333-3333-3333-3333-333333333333",
      type: "heading",
      order: 3,
      semantic_role: "heading",
      mode_visibility: STANDARD_UP,
      content: { text: "Protocol Design for Knowledge Exchange" },
    },
    {
      content_object_id: "b3333333-3333-3333-3333-333333333333",
      type: "paragraph",
      order: 4,
      semantic_role: "evidence",
      mode_visibility: STANDARD_UP,
      content: {
        text: "Systems like IPFS, Nostr, and the AT Protocol demonstrate that data can be portable, ownable, and resilient. The challenge is usability — most researchers still rely on centralized DOI systems and paywalled journals.",
      },
    },
    {
      content_object_id: "b3333333-3333-3333-3333-333333333333",
      type: "paragraph",
      order: 5,
      semantic_role: "evidence",
      mode_visibility: STANDARD_UP,
      content: {
        text: "Autonomous Knowledge Exchange (AKE) protocols extend these ideas: researchers publish signed claims, peers replicate and endorse them, and a decentralized reputation graph emerges organically.",
      },
    },
    {
      content_object_id: "b3333333-3333-3333-3333-333333333333",
      type: "callout",
      order: 6,
      semantic_role: "evidence",
      mode_visibility: EXPERT_ONLY,
      content: {
        text: '"The Internet treats censorship as damage and routes around it." — John Gilmore (1993). AKE protocols apply this principle to academic knowledge.',
      },
    },
    {
      content_object_id: "b3333333-3333-3333-3333-333333333333",
      type: "paragraph",
      order: 7,
      semantic_role: "claim",
      mode_visibility: EXPERT_ONLY,
      content: {
        text: "The formal model uses a directed acyclic graph (DAG) of claims, where each node carries a cryptographic signature and a content-addressed hash. Forks are first-class citizens, not bugs.",
      },
    },

    // ── b4444444: WebAssembly & Edge Computing ─────────────────────────
    {
      content_object_id: "b4444444-4444-4444-4444-444444444444",
      type: "heading",
      order: 0,
      semantic_role: "heading",
      mode_visibility: ALL_MODES,
      content: { text: "The Cold-Start Problem at the Edge" },
    },
    {
      content_object_id: "b4444444-4444-4444-4444-444444444444",
      type: "paragraph",
      order: 1,
      semantic_role: "claim",
      mode_visibility: ALL_MODES,
      content: {
        text: "Traditional containerized workloads suffer cold-start latencies in the hundreds of milliseconds. WebAssembly modules compiled to native code via Wasmtime or V8 Liftoff can initialize in under 5ms — a 40× improvement.",
      },
    },
    {
      content_object_id: "b4444444-4444-4444-4444-444444444444",
      type: "callout",
      order: 2,
      semantic_role: "context",
      mode_visibility: ALL_MODES,
      content: {
        text: "Benchmark: Cloudflare Workers (WASM) achieve median cold-start of 0ms thanks to pre-compilation at deploy time.",
      },
    },
    {
      content_object_id: "b4444444-4444-4444-4444-444444444444",
      type: "heading",
      order: 3,
      semantic_role: "heading",
      mode_visibility: STANDARD_UP,
      content: { text: "Runtime Comparison: Wasmtime vs. WasmEdge" },
    },
    {
      content_object_id: "b4444444-4444-4444-4444-444444444444",
      type: "paragraph",
      order: 4,
      semantic_role: "evidence",
      mode_visibility: STANDARD_UP,
      content: {
        text: "Wasmtime (Bytecode Alliance) prioritizes security and standards compliance. WasmEdge targets IoT and AI inference with SIMD and GPU-passthrough support. For pure HTTP workloads, both perform within 5% of each other.",
      },
    },
    {
      content_object_id: "b4444444-4444-4444-4444-444444444444",
      type: "paragraph",
      order: 5,
      semantic_role: "evidence",
      mode_visibility: STANDARD_UP,
      content: {
        text: "The real differentiator is the WASI (WebAssembly System Interface) surface area. WasmEdge's WASI-NN extension allows neural network inference directly inside the sandbox — something Wasmtime is still standardizing.",
      },
    },
    {
      content_object_id: "b4444444-4444-4444-4444-444444444444",
      type: "heading",
      order: 6,
      semantic_role: "heading",
      mode_visibility: STANDARD_UP,
      content: { text: "Memory Safety as a Feature" },
    },
    {
      content_object_id: "b4444444-4444-4444-4444-444444444444",
      type: "paragraph",
      order: 7,
      semantic_role: "claim",
      mode_visibility: STANDARD_UP,
      content: {
        text: "WASM's linear memory model and capability-based security make it a natural fit for multi-tenant edge runtimes. Unlike container escape exploits, a malicious WASM module cannot access host memory outside its allocated sandbox.",
      },
    },
    {
      content_object_id: "b4444444-4444-4444-4444-444444444444",
      type: "callout",
      order: 8,
      semantic_role: "evidence",
      mode_visibility: EXPERT_ONLY,
      content: {
        text: '"WebAssembly is the future of safe, portable computation — not just for browsers, but for every compute surface." — Lin Clark, Bytecode Alliance',
      },
    },
    {
      content_object_id: "b4444444-4444-4444-4444-444444444444",
      type: "paragraph",
      order: 9,
      semantic_role: "evidence",
      mode_visibility: EXPERT_ONLY,
      content: {
        text: 'Component model proposals (WASI Preview 2) introduce interface types that allow cross-language ABI without shared memory — finally solving the "n×m language bindings" problem.',
      },
    },

    // ── b5555555: Vector Databases vs Relational ───────────────────────
    {
      content_object_id: "b5555555-5555-5555-5555-555555555555",
      type: "heading",
      order: 0,
      semantic_role: "heading",
      mode_visibility: ALL_MODES,
      content: { text: "The RAG Stack Decision That Matters Most" },
    },
    {
      content_object_id: "b5555555-5555-5555-5555-555555555555",
      type: "paragraph",
      order: 1,
      semantic_role: "claim",
      mode_visibility: ALL_MODES,
      content: {
        text: "Retrieval-Augmented Generation (RAG) pipelines live and die by retrieval quality. The choice of vector store — purpose-built (Pinecone, Weaviate, Qdrant) vs. relational (Postgres + pgvector) — has outsized impact on latency, cost, and operational complexity.",
      },
    },
    {
      content_object_id: "b5555555-5555-5555-5555-555555555555",
      type: "callout",
      order: 2,
      semantic_role: "context",
      mode_visibility: ALL_MODES,
      content: {
        text: "Benchmark setup: 10M 1536-dimensional embeddings (OpenAI ada-002), p99 query latency at 100 QPS, AWS us-east-1.",
      },
    },
    {
      content_object_id: "b5555555-5555-5555-5555-555555555555",
      type: "heading",
      order: 3,
      semantic_role: "heading",
      mode_visibility: STANDARD_UP,
      content: { text: "Where pgvector Wins" },
    },
    {
      content_object_id: "b5555555-5555-5555-5555-555555555555",
      type: "paragraph",
      order: 4,
      semantic_role: "evidence",
      mode_visibility: STANDARD_UP,
      content: {
        text: "For datasets under 5M vectors with moderate QPS, pgvector's HNSW indexes (introduced in 0.5.0) achieve p50 latencies of 12ms — within 20% of Pinecone. The operational advantage: zero additional infrastructure, familiar SQL joins, and transactional consistency with your metadata.",
      },
    },
    {
      content_object_id: "b5555555-5555-5555-5555-555555555555",
      type: "heading",
      order: 5,
      semantic_role: "heading",
      mode_visibility: STANDARD_UP,
      content: { text: "Where Purpose-Built Stores Dominate" },
    },
    {
      content_object_id: "b5555555-5555-5555-5555-555555555555",
      type: "paragraph",
      order: 6,
      semantic_role: "evidence",
      mode_visibility: STANDARD_UP,
      content: {
        text: "At 50M+ vectors or 1000+ QPS, dedicated vector databases pull ahead. Qdrant's on-disk HNSW with mmap achieves p99 under 30ms at 50M scale — pgvector's p99 balloons to 280ms under the same load.",
      },
    },
    {
      content_object_id: "b5555555-5555-5555-5555-555555555555",
      type: "paragraph",
      order: 7,
      semantic_role: "claim",
      mode_visibility: STANDARD_UP,
      content: {
        text: "The tipping point rule of thumb: start with pgvector. Migrate when you exceed 10M vectors OR your retrieval p99 exceeds 100ms in production.",
      },
    },
    {
      content_object_id: "b5555555-5555-5555-5555-555555555555",
      type: "paragraph",
      order: 8,
      semantic_role: "evidence",
      mode_visibility: EXPERT_ONLY,
      content: {
        text: "Hybrid search (dense + sparse BM25) is where the gap widens further. Qdrant and Weaviate have native sparse vector support; pgvector requires manual ts_rank integration which adds 15-40ms per query.",
      },
    },
  ]

  // Delete existing blocks for these pieces first (idempotent)
  for (const id of [
    "b3333333-3333-3333-3333-333333333333",
    "b4444444-4444-4444-4444-444444444444",
    "b5555555-5555-5555-5555-555555555555",
  ]) {
    await supabase.from("blocks").delete().eq("content_object_id", id)
  }

  for (const b of blocks) {
    const payload = { ...b } as Record<string, unknown>
    delete payload.order
    const { error } = await supabase.from("blocks").insert(payload as never)
    if (error) console.warn("block:", error.message)
  }

  console.log(`  ✓ Inserted ${blocks.length} blocks`)
}

async function seedBranches() {
  console.log("Step 5: Seeding branches...")

  const branches = [
    {
      id: "c1111111-1111-1111-1111-111111111111",
      parent_content_object_id: "b3333333-3333-3333-3333-333333333333",
      parent_object_id: "b3333333-3333-3333-3333-333333333333",
      type: "debate",
      purpose: "Adding performance section",
      summary: "Optimized WASM compilation times and database queries.",
      status: "published",
      state: "published",
      visibility: "public",
    },
    {
      id: "c2222222-2222-2222-2222-222222222222",
      parent_content_object_id: "b4444444-4444-4444-4444-444444444444",
      parent_object_id: "b4444444-4444-4444-4444-444444444444",
      type: "localized",
      purpose: "Typo correction & examples",
      summary:
        "Corrected spelling mistakes and added more descriptive examples.",
      status: "published",
      state: "published",
      visibility: "public",
    },
  ]

  for (const b of branches) {
    const { error } = await supabase.from("branches").insert(b)
    if (error) console.warn("branch:", error.message)
  }
}

async function seedRelationships() {
  console.log("Step 6: Seeding relationships...")

  const rels = [
    {
      from_object_id: "b3333333-3333-3333-3333-333333333333",
      to_object_id: "b4444444-4444-4444-4444-444444444444",
      type: "supports",
    },
    {
      from_object_id: "b4444444-4444-4444-4444-444444444444",
      to_object_id: "b5555555-5555-5555-5555-555555555555",
      type: "expands",
    },
    {
      from_object_id: "b5555555-5555-5555-5555-555555555555",
      to_object_id: "b3333333-3333-3333-3333-333333333333",
      type: "rebuts",
    },
  ]

  for (const r of rels) {
    const { error } = await supabase.from("relationships").insert(r)
    if (error) console.warn("relationship:", error.message)
  }
}

async function seedDebates() {
  console.log("Step 7: Seeding debate rooms...")

  const { error: dr } = await supabase.from("debate_rooms").insert({
    id: "d1111111-1111-1111-1111-111111111111",
    content_object_id: "b3333333-3333-3333-3333-333333333333",
    title: "Should all AI tools run on decentralized nodes?",
    prompt:
      "Discussing trade-offs of centralized cloud hosting vs. decentralized p2p models for agent execution.",
    access_mode: "public",
    is_public: true,
    created_by: CREATOR_ID,
  })
  if (dr) console.warn("debate_room:", dr.message)

  const messages = [
    {
      room_id: "d1111111-1111-1111-1111-111111111111",
      user_id: READER_ID,
      stance: "pro",
      body: "Decentralized nodes ensure censorship resistance and allow local data processing, which is far better for privacy.",
    },
    {
      room_id: "d1111111-1111-1111-1111-111111111111",
      user_id: CREATOR_ID,
      stance: "con",
      body: "But current p2p architectures suffer from latency issues and lack the computing power required for heavy models.",
    },
    {
      room_id: "d1111111-1111-1111-1111-111111111111",
      user_id: READER_ID,
      stance: "pro",
      body: "That's changing fast with edge computing. The latency argument won't hold up for much longer.",
    },
    {
      room_id: "d1111111-1111-1111-1111-111111111111",
      user_id: CREATOR_ID,
      stance: "neutral",
      body: "Fair point. Perhaps a hybrid approach is the pragmatic middle ground until decentralized infra matures.",
    },
  ]

  for (const m of messages) {
    const { error } = await supabase.from("debate_messages").insert(m)
    if (error) console.warn("debate_message:", error.message)
  }
}

async function seedTiers() {
  console.log("Step 8: Seeding membership tiers...")

  const tiers = [
    {
      id: "e1111111-1111-1111-1111-111111111111",
      workspace_id: "a1111111-1111-1111-1111-111111111111",
      author_id: CREATOR_ID,
      name: "Bronze Insider",
      price_monthly: 499,
      price_cents: 49900,
      description: "Access to member-only drafts and basic discussions.",
      features: ["Exclusive Articles", "Community Access"],
      perks: ["Exclusive Articles", "Community Access"],
      is_popular: false,
    },
    {
      id: "e2222222-2222-2222-2222-222222222222",
      workspace_id: "a1111111-1111-1111-1111-111111111111",
      author_id: CREATOR_ID,
      name: "Silver Specialist",
      price_monthly: 999,
      price_cents: 99900,
      description:
        "Direct message access, graph suggestions, and everything in Bronze.",
      features: [
        "Exclusive Articles",
        "Community Access",
        "Graph Suggestions",
        "Q&A Sessions",
      ],
      perks: [
        "Exclusive Articles",
        "Community Access",
        "Graph Suggestions",
        "Q&A Sessions",
      ],
      is_popular: true,
    },
    {
      id: "e3333333-3333-3333-3333-333333333333",
      workspace_id: "a1111111-1111-1111-1111-111111111111",
      author_id: CREATOR_ID,
      name: "Gold Pioneer",
      price_monthly: 2499,
      price_cents: 249900,
      description:
        "1-on-1 calls, lifetime role in our org, and ultimate access.",
      features: [
        "Exclusive Articles",
        "Community Access",
        "Graph Suggestions",
        "Q&A Sessions",
        "1-on-1 Mentorship",
        "Beta Features Access",
      ],
      perks: [
        "Exclusive Articles",
        "Community Access",
        "Graph Suggestions",
        "Q&A Sessions",
        "1-on-1 Mentorship",
        "Beta Features Access",
      ],
      is_popular: false,
    },
  ]

  for (const t of tiers) {
    const { error } = await supabase.from("membership_tiers").insert(t)
    if (error) console.warn("tier:", error.message)
  }
}

async function seedMemberships() {
  console.log("Step 9: Seeding memberships & subscriptions...")

  const { error: mb } = await supabase.from("memberships").insert({
    id: "f1111111-1111-1111-1111-111111111111",
    user_id: READER_ID,
    author_id: CREATOR_ID,
    tier_id: "e2222222-2222-2222-2222-222222222222",
    status: "active",
    started_at: new Date(Date.now() - 15 * 86400_000).toISOString(),
  })
  if (mb) console.warn("membership:", mb.message)

  const psInsert: Record<string, unknown> = {
    id: "f2222222-2222-2222-2222-222222222222",
    user_id: READER_ID,
    author_id: CREATOR_ID,
    razorpay_subscription_id: "sub_test_12345",
    status: "active",
  }

  const { error: ps } = await supabase
    .from("payment_subscriptions")
    .insert(psInsert)
  if (ps) console.warn("payment_subscription:", ps.message)
}

async function seedBundles() {
  console.log("Step 10: Seeding bundles & purchases...")

  const { error: bu } = await supabase.from("bundles").insert({
    id: "ea111111-1111-1111-1111-111111111111",
    workspace_id: "a1111111-1111-1111-1111-111111111111",
    author_id: CREATOR_ID,
    title: "WASM & Decentralization Mastery Pack",
    description:
      "A curated collection of pieces examining edge compilation and p2p storage systems.",
    outcome_statement: "Build and deploy highly resilient, low-latency apps.",
    price: 1499,
    visibility: "public",
  })
  if (bu) console.warn("bundle:", bu.message)

  const purchases = [
    {
      id: "eb111111-1111-1111-1111-111111111111",
      user_id: READER_ID,
      author_id: CREATOR_ID,
      item_type: "bundle",
      item_id: "ea111111-1111-1111-1111-111111111111",
      amount_paise: 149900,
      status: "paid",
      razorpayorder_id: "order_bundle_1",
      razorpay_payment_id: "pay_bundle_1",
    },
    {
      id: "eb222222-2222-2222-2222-222222222222",
      user_id: READER_ID,
      author_id: CREATOR_ID,
      item_type: "piece",
      item_id: "b4444444-4444-4444-4444-444444444444",
      amount_paise: 30000,
      status: "paid",
      razorpayorder_id: "order_piece_1",
      razorpay_payment_id: "pay_piece_1",
    },
  ]
  for (const p of purchases) {
    const { error } = await supabase.from("purchases").insert(p as never)
    if (error) console.warn("purchase:", error.message)
  }
}

async function seedOrgs() {
  console.log("Step 11: Seeding organizations...")

  const { error: og } = await supabase.from("organizations").insert({
    id: "d0111111-1111-1111-1111-111111111111",
    slug: "ai-alliance",
    name: "AI Research Alliance",
    plan: "premium",
    seats: 10,
    owner_id: CREATOR_ID,
  })
  if (og) console.warn("organization:", og.message)

  const members = [
    {
      id: "d0222222-2222-2222-2222-222222222222",
      org_id: "d0111111-1111-1111-1111-111111111111",
      user_id: CREATOR_ID,
      role: "owner",
    },
    {
      id: "d0333333-3333-3333-3333-333333333333",
      org_id: "d0111111-1111-1111-1111-111111111111",
      user_id: READER_ID,
      role: "member",
    },
  ]
  for (const m of members) {
    const { error } = await supabase.from("org_members").insert(m)
    if (error) console.warn("org_member:", error.message)
  }
}

async function seedEarnings() {
  console.log("Step 12: Seeding earnings, tips and payouts...")

  const { error: t1 } = await supabase.from("tips").insert({
    id: "da111111-1111-1111-1111-111111111111",
    sender_id: READER_ID,
    recipient_id: CREATOR_ID,
    amount_paise: 50000,
    status: "paid",
    razorpayorder_id: "order_tip_1",
    razorpay_payment_id: "pay_tip_1",
  })
  if (t1) console.warn("tip:", t1.message)

  const ledger = [
    {
      id: "db111111-1111-1111-1111-111111111111",
      user_id: CREATOR_ID,
      source: "Ad Revenue",
      gross_paise: 120000,
      net_paise: 100000,
      status: "paid",
    },
    {
      id: "db222222-2222-2222-2222-222222222222",
      user_id: CREATOR_ID,
      source: "Membership Subscriptions",
      gross_paise: 250000,
      net_paise: 200000,
      status: "paid",
    },
    {
      id: "db333333-3333-3333-3333-333333333333",
      user_id: CREATOR_ID,
      source: "Bundle Sales",
      gross_paise: 149900,
      net_paise: 120000,
      status: "paid",
    },
  ]
  for (const l of ledger) {
    const { error } = await supabase.from("earnings_ledger").insert(l)
    if (error) console.warn("earnings_ledger:", error.message)
  }

  const { error: po } = await supabase.from("payout_requests").insert({
    id: "dc111111-1111-1111-1111-111111111111",
    user_id: CREATOR_ID,
    amount_paise: 50000,
    status: "paid",
  })
  if (po) console.warn("payout_request:", po.message)
}

async function seedStreaksAndQuests() {
  console.log(
    "Step 13: Seeding reading streaks, insight points and daily quests..."
  )

  const streaks = [
    {
      user_id: CREATOR_ID,
      current_streak: 5,
      longest_streak: 10,
      last_read_date: new Date().toISOString().slice(0, 10),
      updated_at: new Date().toISOString(),
    },
    {
      user_id: READER_ID,
      current_streak: 8,
      longest_streak: 15,
      last_read_date: new Date().toISOString().slice(0, 10),
      updated_at: new Date().toISOString(),
    },
  ]
  for (const s of streaks) {
    const { error } = await supabase
      .from("reading_streaks")
      .upsert(s, { onConflict: "user_id" })
    if (error) console.warn("reading_streak:", error.message)
  }

  const points = [
    { user_id: CREATOR_ID, points: 100, reason: "quest_complete_1" },
    { user_id: CREATOR_ID, points: 150, reason: "streak_bonus" },
    { user_id: READER_ID, points: 200, reason: "quest_complete_1" },
    { user_id: READER_ID, points: 300, reason: "quest_complete_2" },
    { user_id: READER_ID, points: 220, reason: "streak_bonus" },
  ]
  for (const p of points) {
    const { error } = await supabase.from("insight_points").insert(p)
    if (error) console.warn("insight_point:", error.message)
  }

  const quests = [
    {
      user_id: CREATOR_ID,
      quest_key: "read_piece",
      quest_type: "read",
      points_awarded: 50,
      completed_at: new Date(Date.now() - 12 * 3600_000).toISOString(),
    },
    {
      user_id: CREATOR_ID,
      quest_key: "comment_piece",
      quest_type: "social",
      points_awarded: 50,
      completed_at: new Date(Date.now() - 10 * 3600_000).toISOString(),
    },
    {
      user_id: READER_ID,
      quest_key: "read_piece",
      quest_type: "read",
      points_awarded: 50,
      completed_at: new Date(Date.now() - 15 * 3600_000).toISOString(),
    },
    {
      user_id: READER_ID,
      quest_key: "comment_piece",
      quest_type: "social",
      points_awarded: 50,
      completed_at: new Date(Date.now() - 14 * 3600_000).toISOString(),
    },
    {
      user_id: READER_ID,
      quest_key: "debate_msg",
      quest_type: "debate",
      points_awarded: 50,
      completed_at: new Date(Date.now() - 13 * 3600_000).toISOString(),
    },
  ]
  for (const q of quests) {
    const { error } = await supabase.from("daily_quests").insert(q)
    if (error) console.warn("daily_quest:", error.message)
  }
}

async function seedNotifications() {
  console.log("Step 14: Seeding notifications...")

  const notifications: Array<{
    user_id: string
    type: string
    payload: Record<string, unknown>
  }> = [
    {
      user_id: CREATOR_ID,
      type: "new_subscriber",
      payload: {
        display_name: "Visual Reader",
        tier_name: "Silver Specialist",
      },
    },
    {
      user_id: CREATOR_ID,
      type: "new_tip",
      payload: { amount_paise: 50000, display_name: "Visual Reader" },
    },
    {
      user_id: CREATOR_ID,
      type: "new_comment",
      payload: {
        piece_title: "Decentralized Protocols...",
        commenter: "Visual Reader",
      },
    },
    {
      user_id: READER_ID,
      type: "new_piece",
      payload: {
        piece_title: "Vector Databases vs. Relational Storage",
        author: "Visual Creator",
      },
    },
    {
      user_id: READER_ID,
      type: "streak_milestone",
      payload: { streak: 7, bonus_points: 50 },
    },
    {
      user_id: READER_ID,
      type: "quest_complete",
      payload: { quest_key: "read_piece", points: 50 },
    },
  ]
  for (const n of notifications) {
    const { error } = await supabase.from("notifications").insert(n as never)
    if (error) console.warn("notification:", error.message)
  }
}

async function seedFollows() {
  console.log("Step 15: Seeding follows...")

  const { error } = await supabase.from("follows").insert({
    follower_id: READER_ID,
    author_id: CREATOR_ID,
  })
  if (error) console.warn("follow:", error.message)
}

async function main() {
  console.log("🌱 Starting seed process...\n")

  await cleanup()
  await seedWorkspace()
  await seedContent()
  await seedBlocks()
  await seedBranches()
  await seedRelationships()
  await seedDebates()
  await seedTiers()
  await seedMemberships()
  await seedBundles()
  await seedOrgs()
  await seedEarnings()
  await seedStreaksAndQuests()
  await seedNotifications()
  await seedFollows()

  console.log("\n✅ Seeding complete!")
}

main().catch((e) => {
  console.error("❌ Seed failed:", e)
  process.exit(1)
})
