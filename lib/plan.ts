export type Plan = "free" | "studio" | "org" | "reader"

/**
 * Studio-tier feature access: custom domain, analytics, gating, tiers,
 * bundles, export. Org seats inherit all Studio perks.
 * Single source of truth — was duplicated as `plan === "studio" || plan === "org"`
 * across analytics/settings/tiers/bundles/export.
 */
export function hasStudioAccess(plan: string | null | undefined): boolean {
  return plan === "studio" || plan === "org"
}
