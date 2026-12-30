"use client"

import { useState, useEffect, useRef } from "react"
import { Check, Edit2, Info, X } from "lucide-react"
import { gradeExercise, matchChoices, matchCorrect, validOptions as visibleOptions } from "@/lib/exercise-grade"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "sonner"
import { castPollVote, getPollResults } from "@/actions/polls"
import { errorText } from "@/lib/user-error"

type PollResults = { total: number; rows: { option: string; count: number; percent: number }[] }

// Guests vote with a random id kept in this browser, so a refresh doesn't count twice.
function voterId() {
  try {
    let id = localStorage.getItem("nib_voter")
    if (!id) localStorage.setItem("nib_voter", (id = crypto.randomUUID()))
    return id
  } catch {
    return undefined
  }
}

export function InteractiveExercise({
  blockId,
  prompt,
  hint,
  answer,
  explanation,
  exerciseType = "short_answer",
  options = [],
}: {
  blockId: string
  prompt: string
  hint?: string | null
  answer?: string | null
  explanation?: string | null
  exerciseType?: string
  options?: { id?: string; text?: string; isCorrect?: boolean; pairText?: string }[]
}) {
  const [userAnswer, setUserAnswer] = useState<string | Record<string, boolean | string>>(
    exerciseType === "multi_select" || exerciseType === "matching" ? {} : ""
  )
  const [isCommitted, setIsCommitted] = useState(false)
  const [isMounted, setIsMounted] = useState(false)
  const [poll, setPoll] = useState<PollResults | null>(null)
  const isPoll = exerciseType === "poll"

  // Check and Revise replace each other: hand keyboard focus to the one that appears.
  const actionRef = useRef<HTMLButtonElement>(null)
  const moveFocus = useRef(false)
  useEffect(() => {
    if (moveFocus.current) actionRef.current?.focus()
    moveFocus.current = false
  }, [isCommitted])

  // A returning voter sees the current results straight away.
  useEffect(() => {
    if (isPoll && isCommitted && !poll) getPollResults(blockId).then((r) => r && setPoll(r)).catch(() => {})
  }, [isPoll, isCommitted, poll, blockId])

  const submit = async () => {
    if (!isPoll) {
      moveFocus.current = true
      return setIsCommitted(true)
    }
    try {
      setPoll(await castPollVote(blockId, userAnswer as string, voterId()))
      moveFocus.current = true
      setIsCommitted(true)
    } catch (e) {
      toast.error(errorText(e))
    }
  }

  // Load from localStorage on mount
  useEffect(() => {
    setTimeout(() => {
      const saved = localStorage.getItem(`mycelium_exercise_${blockId}`)
      if (saved) {
        try {
          const parsed = JSON.parse(saved)
          if (parsed.answer !== undefined) setUserAnswer(parsed.answer)
          if (parsed.isCommitted) setIsCommitted(parsed.isCommitted)
        } catch {
          // ignore
        }
      }
      setIsMounted(true)
    }, 0)
  }, [blockId])

  // Save to localStorage when state changes
  useEffect(() => {
    if (!isMounted) return
    localStorage.setItem(
      `mycelium_exercise_${blockId}`,
      JSON.stringify({ answer: userAnswer, isCommitted })
    )
  }, [userAnswer, isCommitted, blockId, isMounted])

  if (!isMounted) {
    return <div className="h-32 animate-pulse rounded-md bg-muted/50" />
  }

  const graded = isCommitted && !isPoll ? gradeExercise(exerciseType, options, userAnswer) : null

  const renderInput = () => {
    if (
      exerciseType === "short_answer" ||
      exerciseType === "fill_in_the_blanks"
    ) {
      return (
        <Textarea
          value={userAnswer as string}
          onChange={(e) => setUserAnswer(e.target.value)}
          placeholder={
            exerciseType === "fill_in_the_blanks"
              ? "Type your answers here..."
              : "Type your answer here to reveal the author's solution..."
          }
          disabled={isCommitted}
          className="min-h-25 resize-y"
        />
      )
    }

    if (exerciseType === "multiple_choice" || exerciseType === "poll") {
      const validOptions = options.filter(
        (opt) => opt.text && opt.text.trim() !== ""
      )
      return (
        <div className="space-y-2">
          {validOptions.map((opt, i) => {
            const isSelected = userAnswer === opt.text
            const row = isPoll && isCommitted ? poll?.rows.find((r) => r.option === (opt.text ?? "").trim()) : undefined
            if (row) {
              return (
                <div
                  key={opt.id || i}
                  className={`relative overflow-hidden rounded-md border px-4 py-3 ${isSelected ? "border-primary" : "border-border"}`}
                >
                  <span
                    aria-hidden
                    className={`absolute inset-y-0 left-0 transition-[width] duration-500 ${isSelected ? "bg-primary/20" : "bg-muted"}`}
                    style={{ width: `${row.percent}%` }}
                  />
                  <span className="relative flex items-center justify-between gap-4">
                    <span className="flex items-center gap-2">
                      {opt.text}
                      {isSelected && <Check className="size-4 text-primary" aria-label="Your vote" />}
                    </span>
                    <span className="shrink-0 text-sm tabular-nums">
                      <span className="font-medium">{row.percent}%</span>
                      <span className="text-muted-foreground"> · {row.count}</span>
                    </span>
                  </span>
                </div>
              )
            }
            let styleClass =
              "border-border hover:border-primary hover:bg-primary/5"
            if (isSelected && !isCommitted)
              styleClass = "border-primary bg-primary/10"
            const mark = isCommitted && graded ? markFor(!!opt.isCorrect, isSelected) : null
            if (isCommitted) styleClass = mark ? MARK_CLASS[mark] : isSelected ? "border-primary bg-primary/10 opacity-70" : "border-border opacity-50 grayscale"

            return (
              <button
                key={opt.id || i}
                onClick={() => !isCommitted && setUserAnswer(opt.text || "")}
                disabled={isCommitted}
                aria-pressed={isSelected}
                className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-md border px-4 py-3 text-left transition-colors ${styleClass}`}
              >
                <span>{opt.text}</span>
                <MarkIcon mark={mark} />
              </button>
            )
          })}
        </div>
      )
    }

    if (exerciseType === "multi_select") {
      const validOptions = options.filter(
        (opt) => opt.text && opt.text.trim() !== ""
      )
      return (
        <div className="space-y-2">
          {validOptions.map((opt, i) => {
            const isSelected = !!(userAnswer as Record<string, boolean | string>)[opt.id || i]
            let styleClass =
              "border-border hover:border-primary hover:bg-primary/5"
            if (isSelected && !isCommitted)
              styleClass = "border-primary bg-primary/10"
            const mark = isCommitted && graded ? markFor(!!opt.isCorrect, isSelected) : null
            if (isCommitted) styleClass = mark ? MARK_CLASS[mark] : isSelected ? "border-primary bg-primary/10 opacity-70" : "border-border opacity-50 grayscale"

            return (
              <button
                key={opt.id || i}
                aria-pressed={isSelected}
                onClick={() =>
                  !isCommitted &&
                  setUserAnswer({ ...(userAnswer as Record<string, boolean | string>), [opt.id || i]: !isSelected })
                }
                disabled={isCommitted}
                className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-md border px-4 py-3 text-left transition-colors ${styleClass}`}
              >
                <span className="flex-1">{opt.text}</span>
                <MarkIcon mark={mark} />
                <div
                  className={`size-4 rounded border ${isSelected ? "border-primary bg-primary" : "border-muted-foreground"}`}
                >
                  {isSelected && (
                    <Check className="m-0.5 size-3 text-primary-foreground" />
                  )}
                </div>
              </button>
            )
          })}
        </div>
      )
    }

    if (exerciseType === "matching") {
      const choices = matchChoices(options)
      const picks = userAnswer as Record<string, boolean | string>
      return (
        <div className="space-y-4">
          {visibleOptions(options).map((opt, i) => {
            // Answers typed before there was a list still count when they say the same thing.
            const pick = choices.find((c) => matchCorrect({ pairText: c }, picks[opt.id || i])) ?? ""
            const mark = isCommitted && opt.pairText?.trim() ? (matchCorrect(opt, pick) ? "right" : "wrong") : null
            return (
              <div key={opt.id || i} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                <div className="flex min-h-11 flex-1 items-center rounded-md border border-border bg-muted/30 px-4 py-2 text-sm">
                  {opt.text}
                </div>
                <div className="flex flex-1 items-center gap-2">
                  <Select
                    value={pick}
                    onValueChange={(v) => setUserAnswer({ ...picks, [opt.id || i]: v })}
                    disabled={isCommitted}
                  >
                    <SelectTrigger
                      aria-label={`Match for ${opt.text}`}
                      className={`h-auto min-h-11 flex-1 [&>span]:whitespace-normal! ${mark ? `${MARK_CLASS[mark]} disabled:opacity-100` : ""}`}
                    >
                      <SelectValue placeholder="Choose a match" />
                    </SelectTrigger>
                    <SelectContent>
                      {choices.map((c) => (
                        <SelectItem key={c} value={c} className="min-h-11">
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <MarkIcon mark={mark} />
                </div>
              </div>
            )
          })}
        </div>
      )
    }

    return null
  }

  const isAnswerEmpty = () => {
    if (typeof userAnswer === "string") return !userAnswer.trim()
    // Matching: every row needs a pick, or checking would only give the answers away.
    if (exerciseType === "matching") {
      const choices = matchChoices(options)
      const picks = userAnswer as Record<string, boolean | string>
      return visibleOptions(options).some(
        (o, i) => o.pairText?.trim() && !choices.some((c) => matchCorrect({ pairText: c }, picks[o.id || i]))
      )
    }
    if (typeof userAnswer === "object" && userAnswer !== null)
      return (
        Object.keys(userAnswer).length === 0 ||
        Object.values(userAnswer).every((v) => !v)
      )
    return true
  }

  return (
    <div className="surface my-6 rounded-md border border-success/30 px-5 py-4 shadow-sm">
      <div className="mb-2 flex items-center gap-2">
        <span className="text-xs text-success">
          Exercise{" "}
          {exerciseType !== "short_answer" &&
            `· ${exerciseType.replace(/_/g, " ")}`}
        </span>
      </div>

      <p className="mb-4 leading-relaxed font-medium text-foreground/90">
        {prompt || "(empty prompt)"}
      </p>

      {hint && (
        <details className="mb-4 text-sm text-muted-foreground">
          <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1 hover:text-foreground">
            <Info className="size-3" /> Show hint
          </summary>
          <div className="mt-2 rounded-md bg-muted/30 p-3 text-sm italic">
            {hint}
          </div>
        </details>
      )}

      <div className="space-y-4" aria-live="polite">
        {renderInput()}

        {!isCommitted ? (
          <Button
            ref={actionRef}
            onClick={submit}
            disabled={isAnswerEmpty()}
            className="min-h-11 w-full gap-2 sm:w-auto lg:h-11"
          >
            <Check className="size-4" />
            {isPoll ? "Submit vote" : "Check answer"}
          </Button>
        ) : (
          <div className="mt-4 flex animate-in flex-col gap-4 duration-300 fade-in slide-in-from-top-2">
            {graded && (
              <p className={`flex items-center gap-2 text-sm font-medium ${graded === "correct" ? "text-success" : "text-destructive"}`}>
                {graded === "correct" ? <Check className="size-4" /> : <X className="size-4" />}
                {graded === "correct" ? "Correct" : exerciseType === "matching" ? "Not quite. The right matches are below." : "Not quite. The right answer is marked."}
              </p>
            )}
            <div className="flex items-center gap-3">
              <Button
                ref={actionRef}
                variant="outline"
                size="sm"
                onClick={() => {
                  moveFocus.current = true
                  setIsCommitted(false)
                }}
                className="h-11 gap-2 text-muted-foreground"
              >
                <Edit2 className="size-3" />
                {isPoll ? "Change vote" : "Revise answer"}
              </Button>
              {isPoll && poll && (
                <span className="text-sm text-muted-foreground tabular-nums">
                  {poll.total} {poll.total === 1 ? "vote" : "votes"}
                </span>
              )}
            </div>

            {(answer ||
              explanation ||
              (options && options.some((o) => o.isCorrect || o.pairText))) &&
              exerciseType !== "poll" && (
                <div className="rounded-md border border-success/20 bg-success/5 p-4">
                  <p className="mb-2 text-xs font-bold text-success">
                    Solution
                  </p>
                  {answer && (
                    <p className="mb-3 text-sm whitespace-pre-wrap text-foreground/90">
                      {answer}
                    </p>
                  )}

                  {(exerciseType === "multiple_choice" ||
                    exerciseType === "multi_select") && (
                    <ul className="list-inside list-disc space-y-1 text-sm font-medium text-success/90">
                      {options
                        .filter((o) => o.isCorrect)
                        .map((o, i) => (
                          <li key={i}>{o.text}</li>
                        ))}
                    </ul>
                  )}

                  {exerciseType === "matching" && (
                    <div className="mt-2 space-y-2">
                      {options.map((o, i) => (
                        <div
                          key={i}
                          className="flex items-center gap-2 text-sm"
                        >
                          <span className="font-medium text-muted-foreground">
                            {o.text}
                          </span>
                          <span className="font-bold text-success">→</span>
                          <span className="text-success">
                            {o.pairText}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {explanation && (
                    <p className="mt-3 text-sm whitespace-pre-wrap text-foreground/90">
                      <span className="font-medium">Why: </span>
                      {explanation}
                    </p>
                  )}
                </div>
              )}
          </div>
        )}
      </div>
    </div>
  )
}

type Mark = "right" | "missed" | "wrong"
// Correct options go green (missed ones too); a wrong pick goes red.
function markFor(isCorrect: boolean, isSelected: boolean): Mark | null {
  if (isCorrect) return isSelected ? "right" : "missed"
  return isSelected ? "wrong" : null
}
const MARK_CLASS: Record<Mark, string> = {
  right: "border-success bg-success/10",
  missed: "border-success border-dashed",
  wrong: "border-destructive bg-destructive/10",
}
function MarkIcon({ mark }: { mark: Mark | null }) {
  if (!mark) return null
  if (mark === "wrong") return <X className="size-4 shrink-0 text-destructive" aria-label="Your answer, incorrect" />
  return <Check className="size-4 shrink-0 text-success" aria-label={mark === "right" ? "Your answer, correct" : "Correct answer"} />
}
