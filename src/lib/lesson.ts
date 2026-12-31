// Lesson-first rules: quick check, diagram, stuck re-teaches, and split offer.
// Pure functions so the limits and order can be tested without a browser.

import type { LessonDiagram, QuickCheck, TeacherMeta } from "@/lib/mastery"
import type { ChatTurn } from "@/lib/sessions"
import type { LessonState, MasteryNode } from "@/lib/mastery"

// At most two re-teaches on one node. After that the app offers to split it.
export const MAX_RETEACHES = 2

// The order a lesson opens in: the lesson text, its diagram, a one-tap quick
// check, then the existing evidence check.
export const LESSON_ORDER = ["lesson", "diagram", "quickCheck", "evidenceCheck"] as const

export type StuckAction = "reteach" | "split"

export function reteachCount(turns: ChatTurn[], nodeIndex: number): number {
  // A split starts a fresh pair of smaller nodes, so earlier re-teaches on the
  // old node do not count against the new one.
  let start = 0
  turns.forEach((turn, index) => {
    if (turn.role === "assistant" && turn.meta?.splitTitles) start = index
  })
  return turns
    .slice(start)
    .filter(
      (turn) =>
        turn.role === "assistant" &&
        turn.meta?.reteach &&
        turn.meta.reteach.nodeIndex === nodeIndex
    ).length
}

export function nextStuckAction(turns: ChatTurn[], nodeIndex: number): StuckAction {
  return reteachCount(turns, nodeIndex) >= MAX_RETEACHES ? "split" : "reteach"
}

// The quick check is waiting for one tap until a choice is stored on the turn.
export function quickCheckPending(meta: TeacherMeta | undefined): boolean {
  return Boolean(meta?.quickCheck && typeof meta.quickCheckChoice !== "number")
}

// The evidence task from the latest lesson reply that has one.
export function latestCheckTask(turns: ChatTurn[]): string {
  for (let i = turns.length - 1; i >= 0; i--) {
    const turn = turns[i]
    if (turn.role === "assistant" && typeof turn.meta?.checkTask === "string" && turn.meta.checkTask.trim()) {
      return turn.meta.checkTask.trim()
    }
  }
  return ""
}

// The next node the learner will work on after this one, skipping mastered ones.
export function nextLessonNodeIndex(
  state: LessonState,
  fromNode?: number | null
): number | null {
  let current = fromNode
  if (current === undefined || current === null || current < 0) {
    current = state.checkNode
  }
  if (current === undefined || current === null || current < 0) {
    current = state.nodes.findIndex((node) => node.state === "learning" || node.state === "shaky")
  }
  const start = current >= 0 ? current + 1 : 0
  for (let i = start; i < state.nodes.length; i++) {
    if (state.nodes[i].state !== "mastered") return i
  }
  return null
}

// Replace the current node with two smaller nodes. The first part is the one
// the learner works on now.
export function splitNodeInState(
  state: LessonState,
  nodeIndex: number,
  titles: [string, string]
): LessonState {
  const node = state.nodes[nodeIndex]
  if (!node || !titles[0].trim() || !titles[1].trim()) return state
  const first: MasteryNode = {
    ...node,
    id: `${node.id}a`,
    title: titles[0].trim().slice(0, 160),
    state: "learning",
    retries: 0,
    lastResult: undefined,
  }
  const second: MasteryNode = {
    id: `${node.id}b`,
    title: titles[1].trim().slice(0, 160),
    state: "not_started",
    retries: 0,
  }
  const nodes = [...state.nodes.slice(0, nodeIndex), first, second, ...state.nodes.slice(nodeIndex + 1)]
  return {
    ...state,
    nodes,
    phase: "teach",
    checkNode: null,
    resultWord: null,
    nextMoves: [],
    recommendedMove: null,
    recommendedReason: "",
  }
}

// Lesson-first descriptions used by the UI and tests. Only fields that exist
// are returned, always in lesson order.
export function lessonOrder(meta: TeacherMeta): (typeof LESSON_ORDER)[number][] {
  const parts: (typeof LESSON_ORDER)[number][] = ["lesson"]
  if (meta.diagram) parts.push("diagram")
  if (meta.quickCheck) parts.push("quickCheck")
  if (meta.checkTask || meta.phase === "check") parts.push("evidenceCheck")
  return parts
}

export function isValidQuickCheck(value: unknown): value is QuickCheck {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false
  const obj = value as Record<string, unknown>
  if (typeof obj.question !== "string" || !obj.question.trim()) return false
  if (!Array.isArray(obj.options)) return false
  const options = obj.options.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
  if (options.length < 2 || options.length > 3) return false
  if (typeof obj.answer !== "number" || !Number.isInteger(obj.answer) || obj.answer < 0 || obj.answer >= options.length) {
    return false
  }
  return true
}

export function isValidLessonDiagram(value: unknown): value is LessonDiagram {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false
  const obj = value as Record<string, unknown>
  if (obj.kind !== "steps" && obj.kind !== "parts" && obj.kind !== "compare") return false
  if (typeof obj.title !== "string" || !obj.title.trim()) return false
  if (!Array.isArray(obj.items)) return false
  const items = obj.items.filter(
    (item) =>
      item &&
      typeof item === "object" &&
      typeof (item as any).label === "string" &&
      (item as any).label.trim()
  )
  return items.length >= 2 && items.length <= 5
}
