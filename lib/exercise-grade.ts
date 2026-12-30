export type ExerciseOption = { id?: string; text?: string; isCorrect?: boolean; pairText?: string }
export type Grade = "correct" | "wrong" | null

const norm = (s: unknown) => String(s ?? "").trim().toLowerCase()

/** Options a reader can actually see (blank ones are skipped); answers key on `id || index` in this list. */
export const validOptions = (options: ExerciseOption[]) => options.filter((o) => o.text && o.text.trim() !== "")

/** Matching: the right-hand answers to pick from, once each, A to Z so the order gives nothing away. */
export function matchChoices(options: ExerciseOption[]): string[] {
  const seen = new Map<string, string>()
  for (const o of validOptions(options)) if (norm(o.pairText) && !seen.has(norm(o.pairText))) seen.set(norm(o.pairText), o.pairText!.trim())
  return [...seen.values()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
}

export const matchCorrect = (o: ExerciseOption, answer: unknown) => norm(answer) === norm(o.pairText)

/**
 * Grade an answer for the types that have a key. null = nothing to grade against
 * (short answer, poll, or the author marked no correct option).
 */
export function gradeExercise(
  type: string,
  options: ExerciseOption[],
  answer: string | Record<string, boolean | string>
): Grade {
  const opts = validOptions(options)
  if (type === "multiple_choice") {
    if (!opts.some((o) => o.isCorrect)) return null
    return opts.some((o) => o.isCorrect && o.text === answer) ? "correct" : "wrong"
  }
  if (type === "multi_select") {
    if (!opts.some((o) => o.isCorrect) || typeof answer !== "object") return null
    return opts.every((o, i) => !!answer[o.id || i] === !!o.isCorrect) ? "correct" : "wrong"
  }
  if (type === "matching") {
    if (!opts.some((o) => o.pairText) || typeof answer !== "object") return null
    return opts.every((o, i) => !norm(o.pairText) || matchCorrect(o, answer[o.id || i])) ? "correct" : "wrong"
  }
  return null
}
