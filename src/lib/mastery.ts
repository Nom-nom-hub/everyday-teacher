// Mastery model: nodes, forward-only states, evidence checks, next moves.
// Pure functions only, so the rules can be tested without a browser or API.

import type { ChatTurn, Flashcard, PracticeTask } from "./sessions"

export const NODE_STATES = ["not_started", "learning", "shaky", "mastered"] as const
export type NodeState = (typeof NODE_STATES)[number]

export const NODE_STATE_LABELS: Record<NodeState, string> = {
  not_started: "Not started",
  learning: "Learning",
  shaky: "Shaky",
  mastered: "Mastered",
}

// Higher rank = further along. A node state never moves to a lower rank.
export const STATE_RANK: Record<NodeState, number> = {
  not_started: 0,
  learning: 1,
  shaky: 2,
  mastered: 3,
}

export const RESULT_WORDS = ["Solid", "Nearly there", "Not yet", "Not sure", "A mix-up"] as const
export type ResultWord = (typeof RESULT_WORDS)[number]

export const CONFIDENCES = ["Not sure", "Low", "Medium", "High"] as const
export type Confidence = (typeof CONFIDENCES)[number]

export const PHASES = ["teach", "check", "checking", "result"] as const
export type Phase = (typeof PHASES)[number]

export const NEXT_MOVE_LABELS = {
  another_way: "See it another way",
  worked_example: "Work a worked example",
  try_again: "Show your thinking again",
  next_node: "Next node",
} as const
export type NextMoveId = keyof typeof NEXT_MOVE_LABELS

export const MAX_NODES = 8
// Two fresh tries per node at most, then the node waits for Review.
export const MAX_RETRIES = 2

export function isNodeState(value: unknown): value is NodeState {
  return typeof value === "string" && (NODE_STATES as readonly string[]).includes(value)
}

export function isResultWord(value: unknown): value is ResultWord {
  return typeof value === "string" && (RESULT_WORDS as readonly string[]).includes(value)
}

export function isConfidence(value: unknown): value is Confidence {
  return typeof value === "string" && (CONFIDENCES as readonly string[]).includes(value)
}

export function isPhase(value: unknown): value is Phase {
  return typeof value === "string" && (PHASES as readonly string[]).includes(value)
}

export function isNextMoveId(value: unknown): value is NextMoveId {
  return typeof value === "string" && value in NEXT_MOVE_LABELS
}

export interface NodeUpdate {
  index: number
  state?: NodeState
  result?: ResultWord
}

export interface PathPlanNode {
  title: string
  goal: string
  task: string
}

// A path built from the learner's own material, shown for review before it
// becomes a topic. thinNote says what the material does not cover.
export interface PathPlan {
  title: string
  nodes: PathPlanNode[]
  thinNote?: string
}

export interface LessonDiagram {
  kind: "steps" | "parts" | "compare"
  title: string
  items: { label: string; detail?: string }[]
}

export interface QuickCheck {
  question: string
  options: string[]
  answer: number
  feedback?: string
}

export interface TeacherMeta {
  // Local-only marker for prompts the app adds for a spaced return, revision,
  // milestone, or teach-back.
  flow?: "return" | "revision" | "milestone" | "teach_back"
  // Chat asides: free-form asks, image help, and ask-backs. These never change
  // the lesson, quick check, or evidence check place.
  aside?: boolean
  askBack?: { nodeIndex: number; count: number }
  smallerStep?: { nodeIndex: number }
  // Lesson-first fields: the task shown after the quick check, the diagram,
  // the one-tap quick check, the chosen option, and a stuck re-teach round.
  checkTask?: string
  diagram?: LessonDiagram
  quickCheck?: QuickCheck
  quickCheckChoice?: number
  reteach?: { nodeIndex: number; round: number }
  splitTitles?: string[]
  // A path built from the learner's own material, before it becomes a topic.
  pathPlan?: PathPlan
  // A lesson that belongs to a saved program course.
  programLesson?: { courseId: string; lessonIndex: number }
  milestones?: string[]
  nodes?: NodeUpdate[]
  phase?: Phase
  checkNode?: number
  resultWord?: ResultWord
  nextMoves?: NextMoveId[]
  recommendedMove?: NextMoveId
  recommendedReason?: string
  // Milestone and teach-back flow fields.
  milestoneTasks?: { nodeIndex: number; task: string }[]
  weakestNodes?: number[]
  teachBackClear?: boolean
  // Shared fields
  practiceTask?: string
  newCards?: Flashcard[]
  mastered?: boolean
  // Legacy fields (older sessions)
  completed?: number[]
}

export interface MasteryNode {
  id: string
  title: string
  state: NodeState
  lastResult?: ResultWord
  retries: number
}

export interface EvidenceRecord {
  nodeId: string
  nodeTitle?: string
  answer: string
  reasoning: string
  confidence: Confidence
  date: number
  result?: ResultWord
  process?: string
}

export interface LessonState {
  nodes: MasteryNode[]
  task: PracticeTask | null
  cards: Flashcard[]
  mastered: boolean
  phase: Phase
  checkNode: number | null
  resultWord: ResultWord | null
  nextMoves: NextMoveId[]
  recommendedMove: NextMoveId | null
  recommendedReason: string
}

export function emptyLessonState(): LessonState {
  return {
    nodes: [],
    task: null,
    cards: [],
    mastered: false,
    phase: "teach",
    checkNode: null,
    resultWord: null,
    nextMoves: [],
    recommendedMove: null,
    recommendedReason: "",
  }
}

export function createNodes(milestones: string[]): MasteryNode[] {
  const titles: string[] = []
  for (const raw of milestones) {
    const title = typeof raw === "string" ? raw.trim() : ""
    if (title) titles.push(title)
    if (titles.length >= MAX_NODES) break
  }
  return titles.map((title, index) => ({
    id: `n${index + 1}`,
    title,
    state: "not_started",
    retries: 0,
  }))
}

// Move a state forward only. Returns the old state when the next state is lower.
export function advanceState(prev: NodeState, next: NodeState): NodeState {
  return STATE_RANK[next] >= STATE_RANK[prev] ? next : prev
}

function dedupeKey(card: Flashcard): string {
  return `${card.q.trim().toLowerCase()}||${card.a.trim().toLowerCase()}`
}

function cloneState(prev: LessonState): LessonState {
  return {
    nodes: prev.nodes.map((n) => ({ ...n })),
    task: prev.task ? { ...prev.task } : null,
    cards: [...prev.cards],
    mastered: prev.mastered,
    phase: prev.phase,
    checkNode: prev.checkNode,
    resultWord: prev.resultWord,
    nextMoves: [...prev.nextMoves],
    recommendedMove: prev.recommendedMove,
    recommendedReason: prev.recommendedReason,
  }
}

// Apply one teacher reply's meta to the lesson state.
// - Plan nodes are created once and never renamed or renumbered.
// - Node states only move forward.
export function mergeMeta(prev: LessonState, meta: TeacherMeta): LessonState {
  const next = cloneState(prev)

  // Nodes are created only when the learner has no map yet.
  if (next.nodes.length === 0 && Array.isArray(meta.milestones) && meta.milestones.length > 0) {
    next.nodes = createNodes(meta.milestones)
  }

  const hasNodes = next.nodes.length > 0
  const validIndex = (value: unknown): value is number =>
    typeof value === "number" && Number.isInteger(value) && value >= 0 && value < next.nodes.length

  if (hasNodes && Array.isArray(meta.completed)) {
    for (const index of meta.completed) {
      if (validIndex(index)) {
        next.nodes[index].state = advanceState(next.nodes[index].state, "mastered")
      }
    }
  }

  if (hasNodes && Array.isArray(meta.nodes)) {
    for (const update of meta.nodes) {
      if (!update || !validIndex(update.index)) continue
      const node = next.nodes[update.index]
      if (isNodeState(update.state)) {
        node.state = advanceState(node.state, update.state)
      }
      if (isResultWord(update.result)) {
        node.lastResult = update.result
      }
    }
  }

  // A result changes the node's state and adds a retry on a non-solid result.
  if (isResultWord(meta.resultWord)) {
    next.resultWord = meta.resultWord
    const index =
      typeof meta.checkNode === "number" && validIndex(meta.checkNode)
        ? meta.checkNode
        : next.nodes.findIndex((n) => n.state !== "mastered")
    if (index !== undefined && index >= 0 && next.nodes[index]) {
      const node = next.nodes[index]
      const wasMastered = node.state === "mastered"
      if (meta.resultWord === "Solid") {
        node.state = advanceState(node.state, "mastered")
      } else if (!wasMastered) {
        node.state = advanceState(node.state, "shaky")
        node.retries += 1
      }
      node.lastResult = meta.resultWord
    }
  }

  if (hasNodes) {
    // The first node the learner has not mastered starts as "learning".
    const firstOpen = next.nodes.findIndex((n) => n.state !== "mastered")
    if (firstOpen >= 0 && next.nodes[firstOpen].state === "not_started") {
      next.nodes[firstOpen].state = "learning"
    }
    // All nodes mastered readies the milestone. Only the app marks a topic
    // mastered, after a milestone defense passes.
  }

  if (meta.practiceTask !== undefined) {
    const text = typeof meta.practiceTask === "string" ? meta.practiceTask.trim() : ""
    if (!text) {
      next.task = null
    } else if (prev.task && prev.task.text === text) {
      next.task = prev.task
    } else {
      next.task = { text, done: false }
    }
  }

  if (Array.isArray(meta.newCards) && meta.newCards.length > 0) {
    const seen = new Set(prev.cards.map(dedupeKey))
    for (const card of meta.newCards) {
      if (!card || typeof card.q !== "string" || typeof card.a !== "string") continue
      const q = card.q.trim()
      const a = card.a.trim()
      if (!q || !a) continue
      const key = dedupeKey({ q, a })
      if (!seen.has(key)) {
        seen.add(key)
        next.cards.push({ q, a })
      }
    }
  }

  const effectivePhase = lessonPhase(meta)
  if (isPhase(effectivePhase)) {
    next.phase = effectivePhase
  }

  if (typeof meta.checkNode === "number" && validIndex(meta.checkNode)) {
    next.checkNode = meta.checkNode
  }

  if (next.phase !== "result") {
    next.resultWord = null
    next.nextMoves = []
    next.recommendedMove = null
    next.recommendedReason = ""
  } else {
    if (Array.isArray(meta.nextMoves)) {
      const seen = new Set<NextMoveId>()
      next.nextMoves = meta.nextMoves.filter((id) => {
        if (!isNextMoveId(id) || seen.has(id)) return false
        seen.add(id)
        return true
      })
    }
    if (isNextMoveId(meta.recommendedMove)) {
      next.recommendedMove = meta.recommendedMove
    }
    if (typeof meta.recommendedReason === "string") {
      next.recommendedReason = meta.recommendedReason.trim().slice(0, 240)
    }
  }

  return next
}

// Rebuild lesson state from the replies that remain (used after Regenerate).
export function deriveState(turns: ChatTurn[]): LessonState {
  return turns.reduce<LessonState>((state, turn) => {
    if (turn.role === "assistant" && turn.meta) {
      return mergeMeta(state, turn.meta)
    }
    return state
  }, emptyLessonState())
}

export function carriedDoneFlag(next: LessonState, prev: LessonState): LessonState {
  if (next.task && prev.task && next.task.text === prev.task.text && prev.task.done && !next.task.done) {
    return { ...next, task: { ...next.task, done: true } }
  }
  return next
}

export function masteredCount(nodes: MasteryNode[]): number {
  return nodes.filter((n) => n.state === "mastered").length
}

export function shakyCount(nodes: MasteryNode[]): number {
  return nodes.filter((n) => n.state === "shaky").length
}

// The node the learner is working on now: the open check node, else the first
// node that is not mastered.
export function currentCheckNodeIndex(state: LessonState): number | null {
  if (
    (state.phase === "check" || state.phase === "checking") &&
    state.checkNode !== null &&
    state.nodes[state.checkNode] &&
    state.nodes[state.checkNode].state !== "mastered"
  ) {
    return state.checkNode
  }
  const index = state.nodes.findIndex((n) => n.state !== "mastered")
  return index >= 0 ? index : null
}

export function defaultNextMoves(result: ResultWord | null): NextMoveId[] {
  switch (result) {
    case "Solid":
      return ["next_node"]
    case "A mix-up":
      return ["another_way", "worked_example", "try_again", "next_node"]
    case "Not sure":
      return ["worked_example", "another_way", "try_again", "next_node"]
    case "Nearly there":
    case "Not yet":
    default:
      return ["try_again", "worked_example", "another_way", "next_node"]
  }
}

export function defaultRecommendedMove(result: ResultWord | null): NextMoveId {
  switch (result) {
    case "Solid":
      return "next_node"
    case "A mix-up":
      return "another_way"
    case "Not sure":
      return "worked_example"
    case "Nearly there":
      return "try_again"
    case "Not yet":
    default:
      return "try_again"
  }
}

export interface NextMoveOption {
  id: NextMoveId
  label: string
  recommended: boolean
}

export function getNextMoveOptions(state: LessonState): {
  moves: NextMoveOption[]
  recommendedReason: string
} {
  if (state.phase !== "result" || !state.resultWord) {
    return { moves: [], recommendedReason: "" }
  }
  const nodeIndex =
    state.checkNode !== null && state.nodes[state.checkNode]
      ? state.checkNode
      : state.nodes.findIndex((n) => n.state !== "mastered")
  const node = nodeIndex >= 0 ? state.nodes[nodeIndex] : undefined
  const base = state.nextMoves.length > 0 ? state.nextMoves : defaultNextMoves(state.resultWord)

  const moves = base.filter((id) => {
    if (!isNextMoveId(id)) return false
    if (id === "try_again") {
      if (state.resultWord === "Solid") return false
      if (node && node.retries >= MAX_RETRIES) return false
    }
    return true
  })

  if (!moves.includes("next_node")) moves.push("next_node")

  let recommended =
    state.recommendedMove && moves.includes(state.recommendedMove)
      ? state.recommendedMove
      : defaultRecommendedMove(state.resultWord)
  if (!moves.includes(recommended)) recommended = moves[0]

  return {
    moves: moves.map((id) => ({
      id,
      label: NEXT_MOVE_LABELS[id],
      recommended: id === recommended,
    })),
    recommendedReason: state.recommendedReason,
  }
}

// ---- Evidence check conversation ----

export interface CheckProgress {
  open: boolean
  submitted: boolean
  nodeIndex: number | null
  answer: string
  reasoning: string
  stage: "answer" | "reasoning" | "confidence" | "submitted" | "closed"
  canSubmit: boolean
}

const CONFIDENCE_TURN = /^Confidence:\s*/i

// A model may label a lesson reply "teach" even when it carries the quick check
// and evidence task. Treat that reply as the start of the check.
function lessonPhase(meta: TeacherMeta): Phase | undefined {
  if (
    meta.phase === "teach" &&
    (meta.quickCheck || meta.checkTask) &&
    !meta.resultWord
  ) {
    return "check"
  }
  return meta.phase
}

export function getCheckProgress(turns: ChatTurn[]): CheckProgress {
  const closed: CheckProgress = {
    open: false,
    submitted: false,
    nodeIndex: null,
    answer: "",
    reasoning: "",
    stage: "closed",
    canSubmit: false,
  }

  // Find the most recent assistant reply that declared a phase.
  let lastPhaseIndex = -1
  let lastPhase: Phase | undefined
  for (let i = turns.length - 1; i >= 0; i--) {
    const turn = turns[i]
    if (turn.role === "assistant" && turn.meta && isPhase(lessonPhase(turn.meta))) {
      lastPhaseIndex = i
      lastPhase = lessonPhase(turn.meta)
      break
    }
  }
  if (lastPhaseIndex < 0 || !lastPhase || (lastPhase !== "check" && lastPhase !== "checking")) {
    return closed
  }

  // A lesson opens with a one-tap quick check. The evidence check starts only
  // after the learner picks one option.
  const phaseTurn = turns[lastPhaseIndex]
  if (
    lastPhase === "check" &&
    !isResultWord(phaseTurn.meta?.resultWord) &&
    phaseTurn.meta?.quickCheck &&
    typeof phaseTurn.meta.quickCheckChoice !== "number"
  ) {
    return closed
  }

  // The check starts at the most recent reply that gave the task.
  let start = -1
  let nodeIndex: number | null = null
  for (let i = lastPhaseIndex; i >= 0; i--) {
    const turn = turns[i]
    if (turn.role === "assistant" && turn.meta && lessonPhase(turn.meta) === "check") {
      start = i
      nodeIndex = typeof turn.meta.checkNode === "number" ? turn.meta.checkNode : null
      break
    }
  }
  if (start < 0) return closed

  const userTurns = turns
    .slice(start + 1)
    .filter((t) => t.role === "user" && !t.meta?.aside)
  const confidenceTurn = userTurns.find((t) => CONFIDENCE_TURN.test(t.content.trim()))
  const answers = userTurns.filter((t) => !CONFIDENCE_TURN.test(t.content.trim()))
  const answer = answers[0]?.content.trim() ?? ""
  const reasoning = answers[1]?.content.trim() ?? ""

  if (confidenceTurn) {
    return {
      open: false,
      submitted: true,
      nodeIndex,
      answer,
      reasoning,
      stage: "submitted",
      canSubmit: false,
    }
  }

  const stage: CheckProgress["stage"] = !answer
    ? "answer"
    : !reasoning
      ? "reasoning"
      : "confidence"

  return {
    open: true,
    submitted: false,
    nodeIndex,
    answer,
    reasoning,
    stage,
    canSubmit: stage === "confidence" && Boolean(answer && reasoning),
  }
}

export interface CheckSubmission {
  nodeIndex: number
  answer: string
  reasoning: string
  confidence: Confidence
  userText: string
}

// A check result needs an answer, own-words reasoning, and a valid confidence.
// Without a confidence pick this returns null, so the check cannot be skipped.
export function buildCheckSubmission(turns: ChatTurn[], confidence: unknown): CheckSubmission | null {
  if (!isConfidence(confidence)) return null
  const progress = getCheckProgress(turns)
  if (
    !progress.open ||
    progress.stage !== "confidence" ||
    !progress.canSubmit ||
    progress.nodeIndex === null ||
    !progress.answer ||
    !progress.reasoning
  ) {
    return null
  }
  return {
    nodeIndex: progress.nodeIndex,
    answer: progress.answer,
    reasoning: progress.reasoning,
    confidence,
    userText: `Confidence: ${confidence}`,
  }
}

export function appendEvidence(
  list: EvidenceRecord[],
  record: Omit<EvidenceRecord, "result">
): EvidenceRecord[] {
  return [...list, { ...record }]
}

export function attachEvidenceResult(
  list: EvidenceRecord[],
  nodeId: string,
  result: ResultWord | undefined
): EvidenceRecord[] {
  if (!isResultWord(result)) return list
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].nodeId === nodeId) {
      const next = list.map((item) => ({ ...item }))
      next[i].result = result
      return next
    }
  }
  return list
}

// The mastery map sent to the teacher on every request.
export function buildMasteryPayload(state: LessonState) {
  const currentIndex = currentCheckNodeIndex(state)
  return {
    nodes: state.nodes.map((node, index) => ({
      index,
      id: node.id,
      title: node.title,
      state: node.state,
      lastResult: node.lastResult ?? null,
      retries: node.retries,
      current: index === currentIndex,
    })),
    currentIndex,
    openItems: state.nodes
      .map((node, index) => ({ node, index }))
      .filter(({ node }) => node.state === "shaky")
      .map(({ index, node }) => ({ index, title: node.title, lastResult: node.lastResult ?? null })),
    mastered: state.mastered || (state.nodes.length > 0 && state.nodes.every((n) => n.state === "mastered")),
  }
}
