// Topics a reader picked: they shape the feed and the weekly email.
export const MAX_TOPICS = 20

// These characters would break the database's list filter; no tag on Nib has them.
const UNSAFE = /[,{}"\\]/

export function cleanTopics(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const out = raw
    .filter((t): t is string => typeof t === "string")
    .map((t) => t.trim())
    .filter((t) => t.length > 0 && t.length <= 50 && !UNSAFE.test(t))
  return [...new Set(out)].slice(0, MAX_TOPICS)
}
