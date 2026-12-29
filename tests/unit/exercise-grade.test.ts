import { test } from "node:test"
import assert from "node:assert/strict"
import { gradeExercise } from "@/lib/exercise-grade"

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
