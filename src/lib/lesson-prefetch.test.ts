import { describe, expect, it } from "vitest"
import { nextLessonNodeIndex } from "@/lib/lesson"
import type { LessonState } from "@/lib/mastery"

const state: LessonState = {
  nodes: [
    { id: "n1", title: "Spot fixed costs", state: "mastered", retries: 0 },
    { id: "n2", title: "Add up costs", state: "learning", retries: 0 },
    { id: "n3", title: "Set a price", state: "not_started", retries: 0 },
  ],
  phase: "check",
  checkNode: 1,
  resultWord: null,
  nextMoves: [],
  recommendedMove: null,
  recommendedReason: "",
  task: null,
  cards: [],
  mastered: false,
}

describe("nextLessonNodeIndex", () => {
  it("finds the next node after the current one", () => {
    expect(nextLessonNodeIndex(state, 1)).toBe(2)
  })

  it("skips mastered nodes and returns null at the end", () => {
    const skipped = {
      ...state,
      nodes: state.nodes.map((node, index) => (index === 2 ? { ...node, state: "mastered" as const } : node)),
    }
    expect(nextLessonNodeIndex(skipped, 1)).toBeNull()
    expect(nextLessonNodeIndex(state, 2)).toBeNull()
  })

  it("uses state.checkNode when no current node is given", () => {
    expect(nextLessonNodeIndex(state)).toBe(2)
  })
})
