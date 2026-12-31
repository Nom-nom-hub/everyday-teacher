// Milestone gating, defense results, and teach-back rules. Pure functions only.

import type { MasteryNode, ResultWord } from "./mastery"
import type {
  DefenseRecord,
  LearningSession,
  MilestoneState,
  MilestoneTask,
  TeachBackState,
} from "./sessions"

export const MILESTONE_TASK_COUNT = 3
export const MAX_TEACH_BACK_QUESTIONS = 3

export function allNodesMastered(nodes: MasteryNode[]): boolean {
  return nodes.length > 0 && nodes.every((node) => node.state === "mastered")
}

// A topic is mastered only after a passed milestone defense.
export function milestoneAvailable(
  session: Pick<LearningSession, "nodes" | "mastered">
): boolean {
  return !session.mastered && allNodesMastered(session.nodes)
}

export function topicMasteredAt(
  session: Pick<LearningSession, "mastered" | "masteredAt" | "updatedAt">
): number | null {
  if (!session.mastered) return null
  if (typeof session.masteredAt === "number" && Number.isFinite(session.masteredAt)) {
    return session.masteredAt
  }
  return session.updatedAt
}

function fallbackTask(node: MasteryNode): string {
  return `Show how you would use "${node.title}" in a real situation.`
}

function selectNodesForMilestone(nodes: MasteryNode[]): MasteryNode[] {
  const mastered = nodes.filter((node) => node.state === "mastered")
  const pool = mastered.length > 0 ? mastered : nodes
  return pool.slice(0, MILESTONE_TASK_COUNT)
}

// Three tasks, each from a different node. Teacher tasks are used when valid;
// missing or duplicate nodes are filled from the mastered nodes in order.
export function normalizeMilestoneTasks(
  fromTeacher: unknown,
  nodes: MasteryNode[]
): MilestoneTask[] {
  const target = Math.min(MILESTONE_TASK_COUNT, nodes.length)
  if (target === 0) return []
  const chosen: MilestoneTask[] = []
  const used = new Set<string>()
  const list = Array.isArray(fromTeacher) ? fromTeacher : []

  for (const raw of list) {
    if (chosen.length >= target) break
    if (!raw || typeof raw !== "object") continue
    const item = raw as { nodeIndex?: unknown; task?: unknown }
    if (
      typeof item.nodeIndex !== "number" ||
      !Number.isInteger(item.nodeIndex) ||
      item.nodeIndex < 0 ||
      item.nodeIndex >= nodes.length
    ) {
      continue
    }
    const node = nodes[item.nodeIndex]
    if (!node || used.has(node.id)) continue
    const taskText =
      typeof item.task === "string" && item.task.trim() ? item.task.trim() : fallbackTask(node)
    used.add(node.id)
    chosen.push({ nodeId: node.id, nodeTitle: node.title, task: taskText })
  }

  for (const node of selectNodesForMilestone(nodes)) {
    if (chosen.length >= target) break
    if (used.has(node.id)) continue
    used.add(node.id)
    chosen.push({ nodeId: node.id, nodeTitle: node.title, task: fallbackTask(node) })
  }

  return chosen
}

export function startMilestoneState(tasks: MilestoneTask[], now = Date.now()): MilestoneState {
  return { stage: "tasks", tasks, answers: [], startedAt: now }
}

export function currentMilestoneTask(state: MilestoneState): MilestoneTask | null {
  if (state.stage !== "tasks") return null
  return state.tasks[state.answers.length] ?? null
}

export function recordMilestoneAnswer(state: MilestoneState, answer: string): MilestoneState {
  if (state.stage !== "tasks") return state
  const answers = [...state.answers, answer.trim()].slice(0, state.tasks.length)
  return {
    ...state,
    answers,
    stage: answers.length >= state.tasks.length ? "defense" : "tasks",
  }
}

export function recordMilestoneDefense(state: MilestoneState, defense: string): MilestoneState {
  return { ...state, stage: "defense", defense }
}

export interface MilestoneOutcomeInput {
  nodes: MasteryNode[]
  defenseText: string
  outcome: ResultWord
  note: string
  weakestIndices?: number[]
  now?: number
}

export interface MilestoneOutcomeResult {
  nodes: MasteryNode[]
  mastered: boolean
  masteredAt: number | null
  weakestNodeIds: string[]
  weakestNodeTitles: string[]
  defense: DefenseRecord
}

// Solid passes the milestone and marks the topic mastered with a date. Any
// other word sends the weakest node or nodes back to shaky and keeps the
// defense text for Progress.
export function applyMilestoneOutcome(input: MilestoneOutcomeInput): MilestoneOutcomeResult {
  const now = input.now ?? Date.now()
  const passed = input.outcome === "Solid"
  const note = input.note.trim()
  const defenseText = input.defenseText.trim()

  if (passed) {
    const defense: DefenseRecord = {
      text: defenseText,
      outcome: input.outcome,
      note,
      passed: true,
      date: now,
      weakestNodeTitles: [],
    }
    return {
      nodes: input.nodes.map((node) => ({ ...node })),
      mastered: true,
      masteredAt: now,
      weakestNodeIds: [],
      weakestNodeTitles: [],
      defense,
    }
  }

  const seen = new Set<number>()
  const weakestIndices: number[] = []
  for (const index of input.weakestIndices ?? []) {
    if (
      typeof index === "number" &&
      Number.isInteger(index) &&
      index >= 0 &&
      index < input.nodes.length &&
      !seen.has(index)
    ) {
      seen.add(index)
      weakestIndices.push(index)
    }
    if (weakestIndices.length >= 2) break
  }
  if (weakestIndices.length === 0 && input.nodes.length > 0) weakestIndices.push(0)

  const weakestIds = new Set(weakestIndices.map((index) => input.nodes[index].id))
  const nodes = input.nodes.map((node) => {
    if (!weakestIds.has(node.id)) return { ...node }
    return { ...node, state: "shaky" as const, lastResult: input.outcome }
  })
  const weakestNodeIds = nodes.filter((node) => weakestIds.has(node.id)).map((node) => node.id)
  const weakestNodeTitles = nodes
    .filter((node) => weakestIds.has(node.id))
    .map((node) => node.title)

  const defense: DefenseRecord = {
    text: defenseText,
    outcome: input.outcome,
    note,
    passed: false,
    date: now,
    weakestNodeTitles,
  }

  return {
    nodes,
    mastered: false,
    masteredAt: null,
    weakestNodeIds,
    weakestNodeTitles,
    defense,
  }
}

// ---- Teach it back ----

export function canTeachBackNode(node: MasteryNode): boolean {
  return node.state === "mastered"
}

export function startTeachBackState(node: MasteryNode, now = Date.now()): TeachBackState {
  return {
    nodeId: node.id,
    nodeTitle: node.title,
    stage: "asking",
    questionCount: 0,
    questions: [],
    startedAt: now,
  }
}

// At most three questions, one at a time.
export function addTeachBackQuestion(state: TeachBackState, question: string): TeachBackState {
  const clean = question.trim()
  if (state.stage !== "asking" || !clean) return state
  if (state.questionCount >= MAX_TEACH_BACK_QUESTIONS) return state
  return {
    ...state,
    questionCount: state.questionCount + 1,
    questions: [...state.questions, { question: clean, answer: "" }],
  }
}

export function currentTeachBackQuestion(state: TeachBackState): string | null {
  const last = state.questions[state.questions.length - 1]
  return last ? last.question : null
}

export function answerTeachBackQuestion(state: TeachBackState, answer: string): TeachBackState {
  if (state.stage !== "asking" || state.questions.length === 0) return state
  const clean = answer.trim()
  const lastIndex = state.questions.length - 1
  return {
    ...state,
    questions: state.questions.map((item, index) =>
      index === lastIndex ? { ...item, answer: clean } : item
    ),
  }
}

export function teachBackNeedsMoreQuestions(state: TeachBackState): boolean {
  return state.questionCount < MAX_TEACH_BACK_QUESTIONS
}

export function finishTeachBackState(
  state: TeachBackState,
  note: string,
  clear: boolean,
  now = Date.now()
): TeachBackState {
  return {
    ...state,
    stage: "note",
    verdict: clear ? "clear" : "weak",
    note: note.trim(),
    completedAt: now,
  }
}

// A weak teach-back moves the mastered node back to shaky so it returns as an
// open item. A clear teach-back keeps the node mastered.
export function applyTeachBackVerdict(
  nodes: MasteryNode[],
  nodeId: string,
  clear: boolean
): MasteryNode[] {
  return nodes.map((node) => {
    if (node.id !== nodeId) return { ...node }
    if (clear) return { ...node }
    return { ...node, state: "shaky" as const, lastResult: "Not yet" as const }
  })
}
