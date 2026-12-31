// Browser-side storage for learning chat sessions, mastery maps, evidence,
// flashcards, and review state. Everything stays in this browser (localStorage).

import {
  createNodes,
  emptyLessonState,
  isConfidence,
  isNodeState,
  isResultWord,
  type EvidenceRecord,
  type MasteryNode,
  type ResultWord,
  type TeacherMeta,
} from "./mastery"
import { nextReturnDueAt } from "./revision"
import { normalizeSources, type SourceDoc } from "./sources"
import { normalizeTopicMemory, type TopicMemory } from "./memory"
import type { ChatImage } from "./images"
import { normalizeProgram, type ProgramPlan } from "./program"

export { nextReturnDueAt }

export interface ChatTurn {
  role: "user" | "assistant"
  content: string
  meta?: TeacherMeta
  image?: ChatImage
}

export interface Flashcard {
  q: string
  a: string
}

export interface PracticeTask {
  text: string
  done: boolean
}

export interface LearningFlow {
  kind: "return" | "revision"
  nodeId: string
  nodeTitle?: string
  // explain: waiting for the learner's own-words explanation or change.
  // case: the explanation is saved and one fresh case is open for this node.
  stage: "explain" | "case"
  pastAnswer?: string
  explanation?: string
  startedAt: number
}

export interface MilestoneTask {
  nodeId: string
  nodeTitle: string
  task: string
}

export interface MilestoneState {
  stage: "tasks" | "defense"
  tasks: MilestoneTask[]
  answers: string[]
  defense?: string
  startedAt: number
}

export interface DefenseRecord {
  text: string
  outcome: ResultWord
  note: string
  passed: boolean
  date: number
  weakestNodeTitles: string[]
}

export interface TeachBackQuestion {
  question: string
  answer: string
}

export interface TeachBackState {
  nodeId: string
  nodeTitle: string
  stage: "asking" | "note"
  questionCount: number
  questions: TeachBackQuestion[]
  startedAt: number
  verdict?: "clear" | "weak"
  note?: string
  completedAt?: number
}

export interface LearningSession {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  messages: ChatTurn[]
  nodes: MasteryNode[]
  evidence: EvidenceRecord[]
  task: PracticeTask | null
  cards: Flashcard[]
  mastered: boolean
  // True after the welcome-back recap ran once from My Learning Continue.
  resumeDone: boolean
  // Start of the day after the last answer. Null until there is an answer.
  returnDueAt?: number | null
  // An in-progress spaced return or revision on one node.
  flow?: LearningFlow | null
  // Learner's own sources for this topic, kept in this browser.
  sources?: SourceDoc[]
  // Date the milestone defense passed. Null until a pass.
  masteredAt?: number | null
  // Every milestone defense attempt, kept so Progress can show it.
  defenses?: DefenseRecord[]
  // An in-progress milestone session (three tasks, then the defense).
  milestone?: MilestoneState | null
  // An in-progress teach-back on a mastered node.
  teachBack?: TeachBackState | null
  // True for a topic started from a built path, so the plan title stays.
  customTitle?: boolean
  // Short running memory of this topic, used in every later reply.
  memory?: TopicMemory
  // A full staged program of study, saved with stages, sources and placement.
  program?: ProgramPlan
}

// Topic title from the first learner message. Cut at a word boundary so a
// long title never ends mid-word; the card wraps it to two lines.
export function makeSessionTitle(text: string, maxLength = 80): string {
  const clean = text.replace(/\s+/g, " ").trim()
  if (!clean) return "New learning chat"
  if (clean.length <= maxLength) return clean
  const cut = clean.slice(0, maxLength + 1)
  const lastSpace = cut.lastIndexOf(" ")
  const base = lastSpace > 20 ? cut.slice(0, lastSpace) : clean.slice(0, maxLength)
  return `${base.replace(/[\s,.;:!?-]+$/, "")}…`
}

export interface ReviewState {
  [cardKey: string]: { box: number; dueAt: number; lastReviewedAt?: number }
}

const STORAGE_KEY = "everyday-teacher:sessions"
const REVIEW_KEY = "everyday-teacher:reviews"

export function cardKey(card: Flashcard): string {
  return `${card.q.trim().toLowerCase()}||${card.a.trim().toLowerCase()}`
}

function normalizeNodes(s: any, limit = 8): MasteryNode[] {
  if (Array.isArray(s.nodes)) {
    const nodes: MasteryNode[] = []
    s.nodes.forEach((n: any, index: number) => {
      if (!n || typeof n.title !== "string" || !n.title.trim()) return
      if (!isNodeState(n.state)) return
      const node: MasteryNode = {
        id: typeof n.id === "string" && n.id ? n.id : `n${index + 1}`,
        title: n.title.trim(),
        state: n.state,
        retries: typeof n.retries === "number" && Number.isInteger(n.retries) && n.retries >= 0 ? n.retries : 0,
      }
      if (isResultWord(n.lastResult)) node.lastResult = n.lastResult
      nodes.push(node)
    })
    if (nodes.length > 0) return nodes.slice(0, limit)
  }

  // Migrate older sessions that stored only a plan and completed indexes.
  if (Array.isArray(s.plan) && s.plan.some((x: any) => typeof x === "string" && x.trim())) {
    const completed: number[] = Array.isArray(s.completed)
      ? s.completed.filter((x: any) => Number.isInteger(x))
      : []
    const nodes = createNodes(s.plan)
    let firstOpenSet = false
    nodes.forEach((node, index) => {
      if (s.mastered || completed.includes(index)) {
        node.state = "mastered"
      } else if (!firstOpenSet) {
        node.state = "learning"
        firstOpenSet = true
      }
    })
    return nodes
  }

  return []
}

function normalizeEvidence(s: any): EvidenceRecord[] {
  if (!Array.isArray(s.evidence)) return []
  const list: EvidenceRecord[] = []
  for (const e of s.evidence) {
    if (!e || typeof e !== "object") continue
    if (typeof e.nodeId !== "string" || !e.nodeId) continue
    if (typeof e.answer !== "string" || typeof e.reasoning !== "string") continue
    if (!isConfidence(e.confidence)) continue
    const date = typeof e.date === "number" && Number.isFinite(e.date) ? e.date : Date.now()
    const record: EvidenceRecord = {
      nodeId: e.nodeId,
      answer: e.answer,
      reasoning: e.reasoning,
      confidence: e.confidence,
      date,
    }
    if (typeof e.nodeTitle === "string" && e.nodeTitle) record.nodeTitle = e.nodeTitle
    if (isResultWord(e.result)) record.result = e.result
    if (typeof e.process === "string" && e.process.trim()) record.process = e.process.trim()
    list.push(record)
  }
  return list
}

function normalizeFlow(input: any): LearningFlow | null {
  if (!input || typeof input !== "object") return null
  if (input.kind !== "return" && input.kind !== "revision") return null
  if (typeof input.nodeId !== "string" || !input.nodeId) return null
  if (input.stage !== "explain" && input.stage !== "case") return null
  const flow: LearningFlow = {
    kind: input.kind,
    nodeId: input.nodeId,
    stage: input.stage,
    startedAt:
      typeof input.startedAt === "number" && Number.isFinite(input.startedAt)
        ? input.startedAt
        : Date.now(),
  }
  if (typeof input.nodeTitle === "string" && input.nodeTitle) flow.nodeTitle = input.nodeTitle
  if (typeof input.pastAnswer === "string" && input.pastAnswer) flow.pastAnswer = input.pastAnswer
  if (input.stage === "case" && typeof input.explanation === "string" && input.explanation.trim()) {
    flow.explanation = input.explanation.trim()
  }
  return flow
}

export function normalizeDefenses(input: any): DefenseRecord[] {
  if (!Array.isArray(input)) return []
  const list: DefenseRecord[] = []
  for (const item of input) {
    if (!item || typeof item !== "object") continue
    if (typeof item.text !== "string" || typeof item.note !== "string") continue
    if (!isResultWord(item.outcome)) continue
    const date = typeof item.date === "number" && Number.isFinite(item.date) ? item.date : Date.now()
    list.push({
      text: item.text,
      outcome: item.outcome,
      note: item.note,
      passed: Boolean(item.passed),
      date,
      weakestNodeTitles: Array.isArray(item.weakestNodeTitles)
        ? item.weakestNodeTitles.filter((title: any) => typeof title === "string")
        : [],
    })
  }
  return list
}

function normalizeMilestone(input: any): MilestoneState | null {
  if (!input || typeof input !== "object") return null
  if (input.stage !== "tasks" && input.stage !== "defense") return null
  if (!Array.isArray(input.tasks) || input.tasks.length === 0) return null
  const tasks: MilestoneTask[] = []
  for (const task of input.tasks) {
    if (
      !task ||
      typeof task !== "object" ||
      typeof task.nodeId !== "string" ||
      typeof task.nodeTitle !== "string" ||
      typeof task.task !== "string" ||
      !task.task.trim()
    ) {
      return null
    }
    tasks.push({ nodeId: task.nodeId, nodeTitle: task.nodeTitle, task: task.task })
  }
  const answers = Array.isArray(input.answers)
    ? input.answers.filter((answer: any) => typeof answer === "string").slice(0, tasks.length)
    : []
  const state: MilestoneState = {
    stage: input.stage,
    tasks,
    answers,
    startedAt:
      typeof input.startedAt === "number" && Number.isFinite(input.startedAt)
        ? input.startedAt
        : Date.now(),
  }
  if (typeof input.defense === "string" && input.defense.trim()) state.defense = input.defense
  return state
}

function normalizeTeachBack(input: any): TeachBackState | null {
  if (!input || typeof input !== "object") return null
  if (typeof input.nodeId !== "string" || !input.nodeId) return null
  if (input.stage !== "asking" && input.stage !== "note") return null
  const questions: TeachBackQuestion[] = []
  if (Array.isArray(input.questions)) {
    for (const item of input.questions.slice(0, 3)) {
      if (!item || typeof item !== "object") continue
      if (typeof item.question !== "string" || typeof item.answer !== "string") continue
      questions.push({ question: item.question, answer: item.answer })
    }
  }
  const state: TeachBackState = {
    nodeId: input.nodeId,
    nodeTitle: typeof input.nodeTitle === "string" ? input.nodeTitle : "",
    stage: input.stage,
    questionCount:
      typeof input.questionCount === "number" &&
      Number.isInteger(input.questionCount) &&
      input.questionCount >= 0 &&
      input.questionCount <= 3
        ? input.questionCount
        : questions.length,
    questions,
    startedAt:
      typeof input.startedAt === "number" && Number.isFinite(input.startedAt)
        ? input.startedAt
        : Date.now(),
  }
  if (input.verdict === "clear" || input.verdict === "weak") state.verdict = input.verdict
  if (typeof input.note === "string" && input.note.trim()) state.note = input.note
  if (typeof input.completedAt === "number" && Number.isFinite(input.completedAt)) {
    state.completedAt = input.completedAt
  }
  return state
}

export function normalizeSession(s: any): LearningSession | null {
  if (!s || typeof s.id !== "string" || typeof s.title !== "string" || !Array.isArray(s.messages)) {
    return null
  }
  const messages: ChatTurn[] = s.messages
    .filter(
      (m: any) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string"
    )
    .map((m: any) => {
      const turn: ChatTurn = { role: m.role, content: m.content }
      if (m.meta && typeof m.meta === "object") turn.meta = m.meta
      if (
        m.image &&
        typeof m.image === "object" &&
        typeof m.image.dataUrl === "string" &&
        m.image.dataUrl.startsWith("data:image/") &&
        typeof m.image.name === "string"
      ) {
        turn.image = { dataUrl: m.image.dataUrl, name: m.image.name.slice(0, 120) }
      }
      return turn
    })
  let title = s.title
  const firstUser = messages.find((m) => m.role === "user")
  // Repair titles that older versions cut mid-word at 70 characters.
  if (firstUser && title.length === 70 && firstUser.content.startsWith(title)) {
    title = makeSessionTitle(firstUser.content)
  }
  const evidence = normalizeEvidence(s)
  const program = normalizeProgram(s.program)
  let returnDueAt: number | null =
    typeof s.returnDueAt === "number" && Number.isFinite(s.returnDueAt) ? s.returnDueAt : null
  if (returnDueAt === null && evidence.length > 0) {
    const lastAnswer = Math.max(...evidence.map((record) => record.date))
    returnDueAt = nextReturnDueAt(lastAnswer)
  }
  return {
    id: s.id,
    title,
    createdAt: typeof s.createdAt === "number" ? s.createdAt : Date.now(),
    updatedAt: typeof s.updatedAt === "number" ? s.updatedAt : Date.now(),
    messages,
    nodes: normalizeNodes(s, program ? 12 : 8),
    evidence,
    task:
      s.task && typeof s.task.text === "string"
        ? { text: s.task.text, done: Boolean(s.task.done) }
        : null,
    cards: Array.isArray(s.cards)
      ? s.cards.filter((c: any) => c && typeof c.q === "string" && typeof c.a === "string")
      : [],
    mastered: Boolean(s.mastered),
    resumeDone: Boolean(s.resumeDone),
    returnDueAt,
    flow: normalizeFlow(s.flow),
    sources: normalizeSources(s.sources),
    masteredAt:
      typeof s.masteredAt === "number" && Number.isFinite(s.masteredAt) ? s.masteredAt : null,
    defenses: normalizeDefenses(s.defenses),
    milestone: normalizeMilestone(s.milestone),
    teachBack: normalizeTeachBack(s.teachBack),
    ...(s.customTitle === true ? { customTitle: true } : {}),
    ...(normalizeTopicMemory(s.memory) ? { memory: normalizeTopicMemory(s.memory)! } : {}),
    ...(program ? { program } : {}),
  }
}

export function loadSessions(): LearningSession[] {
  if (typeof window === "undefined") return []
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const normalized = parsed
      .map(normalizeSession)
      .filter((s: LearningSession | null): s is LearningSession => s !== null)
      .sort((a: LearningSession, b: LearningSession) => b.updatedAt - a.updatedAt)
    // Existing saved programs get their departments filled in on next open,
    // and saved back, without losing lessons, plan or pace.
    const missingDepartment = parsed.some((item: any) =>
      Array.isArray(item?.program?.courses)
        ? item.program.courses.some((course: any) => !course?.department)
        : false
    )
    if (missingDepartment) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized))
    }
    return normalized
  } catch {
    return []
  }
}

export function getSession(id: string): LearningSession | null {
  return loadSessions().find((s) => s.id === id) || null
}

export function saveSession(session: LearningSession): void {
  if (typeof window === "undefined") return
  const sessions = loadSessions()
  const rest = sessions.filter((s) => s.id !== session.id)
  const next = [session, ...rest].slice(0, 100)
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  window.dispatchEvent(new Event("everyday-teacher:sessions-changed"))
}

export function deleteSession(id: string): void {
  if (typeof window === "undefined") return
  const sessions = loadSessions().filter((s) => s.id !== id)
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions))
  pruneReviewState(sessions)
  window.dispatchEvent(new Event("everyday-teacher:sessions-changed"))
}

// Write a full set of sessions and review state at once (used after import).
export function writeLearningState(sessions: LearningSession[], reviewState: ReviewState): void {
  if (typeof window === "undefined") return
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions))
  window.localStorage.setItem(REVIEW_KEY, JSON.stringify(reviewState))
  window.dispatchEvent(new Event("everyday-teacher:sessions-changed"))
}

export function newSessionId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID()
  }
  return `s-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export { emptyLessonState }

// ---- Spaced review ----

const REVIEW_INTERVAL_DAYS = [1, 3, 7, 14, 30]
const DAY_MS = 24 * 60 * 60 * 1000
// "Again" cards come back soon so the learner can try them in a later review.
const AGAIN_DELAY_MS = 10 * 60 * 1000

export function loadReviewState(): ReviewState {
  if (typeof window === "undefined") return {}
  try {
    const raw = window.localStorage.getItem(REVIEW_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === "object" ? parsed : {}
  } catch {
    return {}
  }
}

export function saveReviewState(state: ReviewState): void {
  if (typeof window === "undefined") return
  window.localStorage.setItem(REVIEW_KEY, JSON.stringify(state))
}

export function recordReview(card: Flashcard, result: "got" | "again", state: ReviewState = loadReviewState()): ReviewState {
  const key = cardKey(card)
  const prev = state[key]
  const now = Date.now()
  let box = 0
  let intervalDays = 1

  let dueAt: number
  if (result === "got") {
    box = Math.min((prev?.box ?? 0) + 1, REVIEW_INTERVAL_DAYS.length)
    intervalDays = REVIEW_INTERVAL_DAYS[box - 1] ?? 30
    dueAt = now + intervalDays * DAY_MS
  } else {
    box = 0
    dueAt = now + AGAIN_DELAY_MS
  }

  const next: ReviewState = {
    ...state,
    [key]: { box, dueAt, lastReviewedAt: now },
  }
  saveReviewState(next)
  return next
}

export function collectCards(sessions: LearningSession[]): Flashcard[] {
  const seen = new Set<string>()
  const cards: Flashcard[] = []
  sessions.forEach((s) => {
    s.cards.forEach((c) => {
      const key = cardKey(c)
      if (!seen.has(key)) {
        seen.add(key)
        cards.push(c)
      }
    })
  })
  return cards
}

// Remove review progress for cards that no longer exist (for example, after a
// session is deleted) so deleted cards never appear or keep a next-due date.
export function pruneReviewState(sessions: LearningSession[]): ReviewState {
  const state = loadReviewState()
  const validKeys = new Set(collectCards(sessions).map(cardKey))
  let changed = false
  const next: ReviewState = {}
  Object.keys(state).forEach((key) => {
    if (validKeys.has(key)) {
      next[key] = state[key]
    } else {
      changed = true
    }
  })
  if (changed) saveReviewState(next)
  return next
}

export function getDueCards(sessions: LearningSession[], now = Date.now()) {
  const state = loadReviewState()
  return collectCards(sessions).filter((card) => {
    const entry = state[cardKey(card)]
    return !entry || entry.dueAt <= now
  })
}
