import { createClient } from "@supabase/supabase-js"

const SUPABASE_URL = "https://ywaqihuivcsdfugeibga.supabase.co"
const SUPABASE_SECRET = process.env.SUPABASE_SECRET_KEY!

const CREATOR_ID = "22caf1fd-66f4-4cf5-8d36-4986baa65062"
const READER_ID = "9097a498-f30f-4662-84e4-9cd03e585b5a"
const WORKSPACE_ID = "a1111111-1111-1111-1111-111111111111"
const PIECE_ID = "b6666666-6666-6666-6666-666666666666"

const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET, {
  auth: { autoRefreshToken: false, persistSession: false },
})

async function main() {
  console.log("Inserting Visual Creator Demo Piece...")

  // Delete existing demo piece if it exists
  await supabase.from("content_objects").delete().eq("id", PIECE_ID)

  // 1. Insert piece
  const { error: pieceErr } = await supabase.from("content_objects").insert({
    id: PIECE_ID,
    workspace_id: WORKSPACE_ID,
    author_id: CREATOR_ID,
    title: "Visual Creator Capabilities Demo",
    slug: "visual-creator-demo",
    summary:
      "A comprehensive showcase of all interactive and visual blocks available in the Mycelium visual creator.",
    status: "published",
    visibility: "public",
    tags: ["demo", "visual", "interactive"],
    sponsorship_enabled: true,
    published_at: new Date().toISOString(),
  })
  if (pieceErr) {
    console.error("Failed to insert piece:", pieceErr.message)
    return
  }

  // 2. Insert blocks
  const ALL_MODES = ["skim", "standard", "expert", "teach", "debate"]
  const blocks = [
    {
      type: "heading",
      order: 0,
      semantic_role: "heading",
      mode_visibility: ALL_MODES,
      content: { text: "Visual Creator Masterclass" },
    },
    {
      type: "paragraph",
      order: 1,
      semantic_role: "thesis",
      mode_visibility: ALL_MODES,
      content: {
        text: "This piece demonstrates every single block type available in the slash command menu.",
      },
    },
    {
      type: "image",
      order: 2,
      semantic_role: "evidence",
      mode_visibility: ALL_MODES,
      content: {
        imageUrl:
          "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=2564&auto=format&fit=crop",
        caption: "An abstract visual representation",
      },
    },
    {
      type: "quote",
      order: 3,
      semantic_role: null,
      mode_visibility: ALL_MODES,
      content: {
        text: "The future of content is interactive and highly visual.",
        quote: "Visual Creator",
        source: "Mycelium Design Team",
      },
    },
    {
      type: "callout",
      order: 4,
      semantic_role: "context",
      mode_visibility: ALL_MODES,
      content: {
        text: "This is a callout block to draw attention to specific details.",
      },
    },
    {
      type: "code",
      order: 5,
      semantic_role: null,
      mode_visibility: ALL_MODES,
      content: {
        text: "function helloWorld() {\n  console.log('Hello, world!');\n}",
        lang: "typescript",
      },
    },
    {
      type: "citation",
      order: 6,
      semantic_role: "evidence",
      mode_visibility: ALL_MODES,
      content: {
        text: "A citation linking to external research.",
        source: "Research Paper 2026",
        url: "https://example.com",
      },
    },
    {
      type: "question",
      order: 7,
      semantic_role: null,
      mode_visibility: ALL_MODES,
      content: {
        text: "How does the debate room handle deeply nested questions?",
      },
    },
    {
      type: "chart",
      order: 8,
      semantic_role: "evidence",
      mode_visibility: ALL_MODES,
      content: {
        chartType: "bar",
        labels: ["Jan", "Feb", "Mar", "Apr"],
        series: [{ label: "Growth", data: [10, 20, 15, 30] }],
        caption: "Monthly user growth",
      },
    },
    {
      type: "mermaid",
      order: 9,
      semantic_role: "evidence",
      mode_visibility: ALL_MODES,
      content: {
        mermaidCode:
          "graph TD\n  A[Start] --> B{Is it interactive?}\n  B -- Yes --> C[Great]\n  B -- No --> D[Make it interactive]",
        caption: "A simple flowchart",
      },
    },
    {
      type: "flowchart",
      order: 10,
      semantic_role: "evidence",
      mode_visibility: ALL_MODES,
      content: {
        nodes: [
          {
            id: "n1",
            position: { x: 0, y: 0 },
            data: { label: "Interactive Node" },
          },
          {
            id: "n2",
            position: { x: 200, y: 0 },
            data: { label: "Another Node" },
          },
        ],
        edges: [{ id: "e1-2", source: "n1", target: "n2" }],
        caption: "React flow interactive graph",
      },
    },
    {
      type: "exercise",
      order: 11,
      semantic_role: null,
      mode_visibility: ALL_MODES,
      content: {
        exerciseType: "short_answer",
        prompt: "What is the capital of France?",
        answer: "Paris",
        hint: "It's the city of light.",
      },
    },
    {
      type: "audio_note",
      order: 12,
      semantic_role: null,
      mode_visibility: ALL_MODES,
      content: {
        audioUrl:
          "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3",
        transcript: "This is a placeholder audio note transcript.",
        caption: "Creator's voice note",
      },
    },
    {
      type: "embed",
      order: 13,
      semantic_role: "evidence",
      mode_visibility: ALL_MODES,
      content: {
        embedUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        embedTitle: "A classic embed example",
      },
    },
    {
      type: "paragraph",
      order: 14,
      semantic_role: "gated",
      mode_visibility: ALL_MODES,
      monetization_eligible: true,
      content: {
        text: "This content is gated and only visible to paid subscribers.",
      },
    },
  ]

  for (const b of blocks) {
    const { error: blockErr } = await supabase.from("blocks").insert({
      content_object_id: PIECE_ID,
      ...b,
    })
    if (blockErr) {
      console.warn("Failed to insert block:", b.type, blockErr.message)
    }
  }

  // 3. Insert Branches
  const branches = [
    {
      id: "c6666666-1111-6666-6666-666666666666",
      parent_content_object_id: PIECE_ID,
      parent_object_id: PIECE_ID,
      type: "debate",
      purpose: "Adding more chart examples",
      summary: "Added line and pie charts.",
      status: "published",
      state: "published",
      visibility: "public",
    },
    {
      id: "c6666666-2222-6666-6666-666666666666",
      parent_content_object_id: PIECE_ID,
      parent_object_id: PIECE_ID,
      type: "localized",
      purpose: "Translated to French",
      summary: "French version of the visual demo.",
      status: "published",
      state: "published",
      visibility: "public",
    },
    {
      id: "c6666666-3333-6666-6666-666666666666",
      parent_content_object_id: PIECE_ID,
      parent_object_id: PIECE_ID,
      type: "debate",
      purpose: "Executive summary",
      summary: "Condensed version for skimming.",
      status: "published",
      state: "published",
      visibility: "public",
    },
  ]
  for (const b of branches) {
    const { error: branchErr } = await supabase.from("branches").insert(b)
    if (branchErr) console.warn("Failed to insert branch:", branchErr.message)
  }

  // 4. Debate Rooms Enabled
  const { error: dr } = await supabase.from("debate_rooms").insert({
    id: "d6666666-6666-6666-6666-666666666666",
    content_object_id: PIECE_ID,
    title: "Is visual learning superior to text-based learning?",
    prompt:
      "Discussing the cognitive impact of rich media (charts, interactive nodes) compared to traditional prose.",
    access_mode: "public",
    is_public: true,
    created_by: CREATOR_ID,
  })
  if (dr) console.warn("debate_room:", dr.message)

  const messages = [
    {
      room_id: "d6666666-6666-6666-6666-666666666666",
      user_id: READER_ID,
      stance: "pro",
      body: "Visuals improve retention significantly.",
    },
    {
      room_id: "d6666666-6666-6666-6666-666666666666",
      user_id: CREATOR_ID,
      stance: "con",
      body: "But they can also distract from the core argument if overused.",
    },
  ]
  for (const m of messages) {
    const { error: msgErr } = await supabase.from("debate_messages").insert(m)
    if (msgErr) console.warn("debate_message:", msgErr.message)
  }

  // 5. Sponsorships
  const { error: spErr } = await supabase.from("sponsorships").insert([
    {
      content_object_id: PIECE_ID,
      sponsor_name: "Acme Design Co.",
      sponsor_url: "https://example.com/acme",
      disclosure_text: "Sponsored by",
      status: "active",
    },
    {
      content_object_id: PIECE_ID,
      sponsor_name: "Stripe",
      sponsor_url: "https://stripe.com",
      disclosure_text: "Supported by",
      status: "active",
    },
    {
      content_object_id: PIECE_ID,
      sponsor_name: "Vercel",
      sponsor_url: "https://vercel.com",
      disclosure_text: "Powered by",
      status: "active",
    },
  ])
  if (spErr) console.warn("sponsorship:", spErr.message)

  console.log("✅ Visual Creator Demo Piece inserted successfully!")
  console.log("URL should be: /u/visual-creator/visual-creator-demo")
}

main().catch(console.error)
