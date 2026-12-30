// Pure query builders for actions/search.ts (kept apart so they can be tested).

// "chart  graphs!" -> ["chart:*", "graphs:*"], one per word, for search_pieces().
// The english config stems each term, so plurals ("charts") match singulars.
export function searchTerms(q: string): string[] {
  return q
    .split(/[^\p{L}\p{M}\p{N}]+/u) // any alphabet; punctuation has a meaning in to_tsquery
    .filter(Boolean)
    .slice(0, 12)
    .map((t) => `${t}:*`)
}

// Title substring pattern for ilike. Wildcards are stripped, and a simple
// plural is trimmed so "charts" still finds "Chart basics".
export function titlePattern(q: string): string {
  const clean = q.trim().replace(/[%_\\]/g, "")
  const singular = clean.length > 3 ? clean.replace(/(?<=[^s])e?s$/i, "") : clean
  return `%${singular}%`
}

// Writer search text: "@nib" searches the handle "nib". Characters that would
// break or widen a PostgREST .or() filter are removed.
export function profileQuery(q: string): string {
  return q.trim().replace(/^@+/, "").replace(/[,()%*_\\]/g, " ").trim()
}
