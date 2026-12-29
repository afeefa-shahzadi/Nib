export type ExerciseOption = { id?: string; text?: string; isCorrect?: boolean; pairText?: string }
export type Grade = "correct" | "wrong" | null

const norm = (s: unknown) => String(s ?? "").trim().toLowerCase()

/** Options a reader can actually see (blank ones are skipped); answers key on `id || index` in this list. */
export const validOptions = (options: ExerciseOption[]) => options.filter((o) => o.text && o.text.trim() !== "")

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
    return opts.every((o, i) => !o.pairText || norm(answer[o.id || i]) === norm(o.pairText)) ? "correct" : "wrong"
  }
  return null
}
