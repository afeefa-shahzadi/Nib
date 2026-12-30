import { test } from "node:test"
import assert from "node:assert/strict"
import { gradeExercise, matchChoices, matchCorrect } from "@/lib/exercise-grade"

const mc = [{ text: "A" }, { text: "B", isCorrect: true }, { text: " " }]

test("multiple choice: right and wrong", () => {
  assert.equal(gradeExercise("multiple_choice", mc, "B"), "correct")
  assert.equal(gradeExercise("multiple_choice", mc, "A"), "wrong")
})

test("no key means nothing to grade", () => {
  assert.equal(gradeExercise("multiple_choice", [{ text: "A" }], "A"), null)
  assert.equal(gradeExercise("short_answer", mc, "B"), null)
  assert.equal(gradeExercise("poll", mc, "B"), null)
})

test("select all: exact set only", () => {
  const ms = [{ id: "a", text: "A", isCorrect: true }, { id: "b", text: "B" }, { id: "c", text: "C", isCorrect: true }]
  assert.equal(gradeExercise("multi_select", ms, { a: true, c: true }), "correct")
  assert.equal(gradeExercise("multi_select", ms, { a: true }), "wrong")
  assert.equal(gradeExercise("multi_select", ms, { a: true, b: true, c: true }), "wrong")
  assert.equal(gradeExercise("multi_select", ms, { a: true, b: false, c: true }), "correct")
})

test("matching ignores case and spaces", () => {
  const m = [{ text: "1", pairText: "One" }, { text: "2", pairText: "Two" }]
  assert.equal(gradeExercise("matching", m, { 0: " one", 1: "TWO" }), "correct")
  assert.equal(gradeExercise("matching", m, { 0: "one", 1: "three" }), "wrong")
})

test("matching: readers get every right-hand answer once, in an order that gives nothing away", () => {
  const rows = [
    { id: "a", text: "1/2", pairText: "one half" },
    { id: "b", text: "1/4", pairText: "a quarter" },
    { id: "c", text: "2/4", pairText: " One half " },
    { id: "d", text: " ", pairText: "hidden row" },
    { id: "e", text: "?", pairText: "" },
  ]
  assert.deepEqual(matchChoices(rows), ["a quarter", "one half"])
  // Picking from the list grades as correct, including for the row that shares an answer.
  assert.equal(gradeExercise("matching", rows, { a: "one half", b: "a quarter", c: "one half" }), "correct")
  assert.equal(matchCorrect(rows[0], "a quarter"), false)
  assert.equal(matchCorrect(rows[2], "one half"), true)
})
