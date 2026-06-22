import { IP_PER_RUPEE, PAYOUT_MIN_INR } from "@/lib/currency"
import type { Tier } from "@/lib/types/marketing"

export function getTiers(): Tier[] {
  return [
    {
      name: "Reader / Creator",
      priceRupees: 0,
      priceLabel: "Free",
      priceSub: "forever",
      blurb: "Read, write, and earn from day one. No ads, ever.",
      features: [
        "Read every public piece & collection",
        "Unlimited writing + 12 block types",
        "Branches, debate rooms, claps, saves, reposts",
        "Tips received (10% platform fee)",
        "Author-paid Boosts (₹20–200)",
        "Curator Collections (15/70/15 split)",
        "Sponsored Pieces (80% to author)",
        `Insight Points (${IP_PER_RUPEE} IP = ₹1) + daily quests`,
        `Razorpay payouts (₹${PAYOUT_MIN_INR} minimum)`,
        "50,000 AI tokens/day (or unlimited BYOK)",
      ],
      cta: "Start free",
      ctaTo: "/signup",
      accent: false,
    },
    {
      name: "Studio",
      priceRupees: 499,
      priceSub: "per month",
      blurb: "For pro authors selling at scale. Zero platform fee.",
      features: [
        "Everything in Free",
        "0% platform fee on tips & boosts",
        "Custom domain + SSL",
        "Advanced analytics & cohorts",
        "Block-level paid gating",
        "Full export (Markdown + JSON)",
        "Membership tiers (subscriptions)",
        "Unlimited AI usage via BYOK integration",
      ],
      cta: "Upgrade to Studio",
      ctaTo: "/studio/settings",
      accent: true,
    },
    {
      name: "Organizations",
      priceRupees: 299,
      priceSub: "per seat / month",
      blurb: "Teams, classrooms, newsrooms. Minimum 3 seats.",
      features: [
        "Shared org workspace + slug",
        "Org-only debate rooms (private)",
        "Shared drafts (co-authoring coming soon)",
        "Member roles (owner / admin / member)",
        "Consolidated billing & invites",
        "SSO-ready (on request)",
        "All Studio perks for every seat",
      ],
      cta: "Create an org",
      ctaTo: "/studio/org",
      accent: false,
    },
  ]
}

export const COMPARE: Array<
  [
    string,
    boolean | string,
    boolean | string,
    boolean | string,
    boolean | string,
  ]
> = [
  ["Read every public piece", true, true, true, true],
  ["Switch display currency", true, true, true, true],
  ["Account / profile / follow", false, true, true, true],
  ["Publish unlimited pieces", false, true, true, true],
  ["Claps, saves, reposts", false, true, true, true],
  ["Tips received", "—", "90%", "100%", "100%"],
  ["Boosts (author-paid)", false, true, true, true],
  ["Sponsored Pieces", false, true, true, true],
  ["Insight Points + payouts", false, true, true, true],
  ["Custom domain", false, false, true, true],
  ["Block-level paid gating", false, false, true, true],
  ["Advanced analytics", false, false, true, true],
  ["Full export", false, false, true, true],
  ["Membership tiers", false, false, true, true],
  ["Org workspace + shared drafts", false, false, false, true],
  ["Org-only private rooms", false, false, false, true],
  ["Multi-Provider AI (BYOK)", true, true, true, true],
]

export const FAQ = [
  {
    q: "Are there ads, anywhere?",
    a: "No. Mycelium will never run display ads. We earn only through Studio subscriptions, Org seats, and a small platform fee on tips/boosts/sponsorships for Free accounts.",
  },
  {
    q: "How does the platform make money on Free accounts?",
    a: "10% fee on tips, boosts, and sponsored pieces. Free accounts keep 90% — Studio accounts keep 100%.",
  },
  {
    q: "How much is an Insight Point worth?",
    a: `${IP_PER_RUPEE} Insight Points = ₹1. Points convert into your withdrawable balance and pay out alongside tips and boost-pool shares.`,
  },
  {
    q: "What's the payout minimum?",
    a: `₹${PAYOUT_MIN_INR}. We set a floor so Razorpay processing fees don't eat your earnings. Balances accumulate until you cross it.`,
  },
  {
    q: "Why is custom domain Studio-only?",
    a: "Custom domains carry small infra and support costs per domain. Gating them behind Studio keeps the rest of the platform free for everyone.",
  },
  {
    q: "What's included in an Org plan?",
    a: "Every seat gets all Studio perks plus the shared workspace, private org-only debate rooms, and consolidated billing. Minimum 3 seats.",
  },
  {
    q: "Can I switch between plans?",
    a: "Yes. Upgrade or downgrade anytime. Razorpay pro-rates the difference automatically.",
  },
  {
    q: "What about GST and invoices?",
    a: "Razorpay handles GST collection where applicable and issues monthly itemized invoices you can hand to your accountant.",
  },
  {
    q: "Are there limits on AI features?",
    a: "Free users share a daily allowance of 50,000 tokens. However, you can bring your own API keys (BYOK) for providers like OpenAI, Anthropic, Google, OpenRouter, or Mistral to bypass platform limits entirely.",
  },
]
