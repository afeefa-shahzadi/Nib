/** Tier definitions ordered from highest to lowest. */
export interface TierInfo {
  name: string
  emoji: string
  color: string          // Tailwind text color class
  bgColor: string        // Tailwind bg color class
  borderColor: string    // Tailwind border color class
  minLevel: number
  nextLevel: number | null
}

const TIERS: TierInfo[] = [
  {
    name: "Mycelium",
    emoji: "🍄",
    color: "text-pink-400",
    bgColor: "bg-pink-500/10",
    borderColor: "border-pink-500/30",
    minLevel: 50,
    nextLevel: null,
  },
  {
    name: "Canopy",
    emoji: "🍃",
    color: "text-teal-400",
    bgColor: "bg-teal-500/10",
    borderColor: "border-teal-500/30",
    minLevel: 30,
    nextLevel: 50,
  },
  {
    name: "Branch",
    emoji: "🌳",
    color: "text-green-500",
    bgColor: "bg-green-500/10",
    borderColor: "border-green-500/30",
    minLevel: 15,
    nextLevel: 30,
  },
  {
    name: "Sprout",
    emoji: "🌿",
    color: "text-emerald-400",
    bgColor: "bg-emerald-500/10",
    borderColor: "border-emerald-500/30",
    minLevel: 5,
    nextLevel: 15,
  },
  {
    name: "Seedling",
    emoji: "🌱",
    color: "text-lime-500",
    bgColor: "bg-lime-500/10",
    borderColor: "border-lime-500/30",
    minLevel: 1,
    nextLevel: 5,
  },
]

/**
 * Returns the tier for a given level.
 * Tier is computed purely from level — no DB lookup needed.
 */
export function getTier(level: number): TierInfo {
  return TIERS.find((t) => level >= t.minLevel) ?? TIERS[TIERS.length - 1]
}

/**
 * Returns true if oldLevel and newLevel are in different tiers.
 */
export function tierChanged(oldLevel: number, newLevel: number): boolean {
  return getTier(oldLevel).name !== getTier(newLevel).name
}

/**
 * XP required to reach a given level.
 * Formula mirrors claimReward: level = floor(xp / 1000) + 1
 */
export function xpForLevel(level: number): number {
  return (level - 1) * 1000
}

/** XP needed to reach the next level from current XP. */
export function xpToNextLevel(currentXp: number): number {
  const currentLevel = Math.floor(currentXp / 1000) + 1
  const nextLevelXp = xpForLevel(currentLevel + 1)
  return nextLevelXp - currentXp
}

/** Progress within current level (0–1). */
export function levelProgress(currentXp: number): number {
  const levelStart = Math.floor(currentXp / 1000) * 1000
  return (currentXp - levelStart) / 1000
}

/**
 * Insight Points redemption rate: 10,000 IP = ₹100.
 * So 1 IP = 1 paise. Single source of truth for IP→money conversion.
 */
export const IP_PER_100_RUPEES = 10_000
export function ipToPaise(points: number): number {
  return Math.floor((points * 10_000) / IP_PER_100_RUPEES)
}

/** Credit cost to restore a streak, scaled by length. */
export function streakRestoreCost(streakLength: number): number {
  if (streakLength >= 100) return 600
  if (streakLength >= 30)  return 300
  if (streakLength >= 7)   return 150
  return 50
}
