import type { Flashcard } from "./sessions"
import { isValidLessonDiagram, isValidQuickCheck } from "./lesson"
import {
  MAX_NODES,
  RESULT_WORDS,
  isNextMoveId,
  isNodeState,
  isPhase,
  isResultWord,
  type NextMoveId,
  type NodeUpdate,
  type ResultWord,
  type TeacherMeta,
} from "./mastery"

export type { TeacherMeta } from "./mastery"

// Parses the hidden lesson state block the teacher appends to each reply:
// <!--meta {"milestones":["..."],"nodes":[...],"phase":"check","checkNode":0,...}-->
// The parser is strict about values and forgiving about damage: a broken,
// unknown, or cut-off block is removed from the text and never throws or wipes
// the saved map.

export interface ParsedReply {
  text: string
  meta: TeacherMeta
}

// Accept any HTML comment marker. The teacher normally writes <!--meta {...}-->,
// but models sometimes drop the word "meta". Both are handled.
const META_MARKER = /<!--/g

function parseJsonLoose(raw: string): unknown {
  let text = raw.trim()
  if (text.startsWith("```")) {
    text = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim()
  }
  try {
    return JSON.parse(text)
  } catch {
    // Sometimes a model adds a trailing fence or stray newline. Try the largest
    // {...} part before giving up.
    const first = text.indexOf("{")
    const last = text.lastIndexOf("}")
    if (first >= 0 && last > first) {
      try {
        return JSON.parse(text.slice(first, last + 1))
      } catch {
        return null
      }
    }
    return null
  }
}

function readNodeUpdates(input: unknown): NodeUpdate[] | undefined {
  if (!Array.isArray(input)) return undefined
  const updates: NodeUpdate[] = []
  for (const item of input) {
    if (!item || typeof item !== "object") continue
    const value = item as Record<string, unknown>
    if (typeof value.index !== "number" || !Number.isInteger(value.index) || value.index < 0) continue
    const update: NodeUpdate = { index: value.index }
    if (isNodeState(value.state)) update.state = value.state
    if (isResultWord(value.result)) update.result = value.result
    // Skip updates with no usable state or result.
    if (update.state || update.result) updates.push(update)
  }
  return updates
}

function readMetaObject(parsed: unknown, meta: TeacherMeta): void {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return
  const obj = parsed as Record<string, unknown>

  if (Array.isArray(obj.milestones)) {
    const milestones = obj.milestones
      .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
      .map((x) => x.trim())
      .slice(0, MAX_NODES)
    if (milestones.length > 0) meta.milestones = milestones
  }

  const nodes = readNodeUpdates(obj.nodes)
  if (nodes && nodes.length > 0) meta.nodes = nodes

  if (isPhase(obj.phase)) meta.phase = obj.phase

  if (typeof obj.checkNode === "number" && Number.isInteger(obj.checkNode) && obj.checkNode >= 0) {
    meta.checkNode = obj.checkNode
  }

  if (isResultWord(obj.resultWord)) meta.resultWord = obj.resultWord

  if (Array.isArray(obj.nextMoves)) {
    const seen = new Set<NextMoveId>()
    const moves: NextMoveId[] = []
    for (const id of obj.nextMoves) {
      if (isNextMoveId(id) && !seen.has(id)) {
        seen.add(id)
        moves.push(id)
      }
    }
    if (moves.length > 0) meta.nextMoves = moves
  }

  if (isNextMoveId(obj.recommendedMove)) meta.recommendedMove = obj.recommendedMove

  if (typeof obj.recommendedReason === "string") {
    meta.recommendedReason = obj.recommendedReason.trim().slice(0, 240)
  }

  if (typeof obj.practiceTask === "string") {
    meta.practiceTask = obj.practiceTask.trim()
  }

  if (Array.isArray(obj.flashcards)) {
    const cards: Flashcard[] = []
    for (const c of obj.flashcards) {
      if (!c || typeof c !== "object") continue
      const card = c as Record<string, unknown>
      if (typeof card.q === "string" && card.q.trim() && typeof card.a === "string" && card.a.trim()) {
        cards.push({ q: card.q.trim(), a: card.a.trim() })
      }
    }
    if (cards.length > 0) meta.newCards = cards
  }

  if (typeof obj.mastered === "boolean") meta.mastered = obj.mastered

  if (Array.isArray(obj.milestoneTasks)) {
    const tasks: { nodeIndex: number; task: string }[] = []
    for (const item of obj.milestoneTasks) {
      if (!item || typeof item !== "object") continue
      const raw = item as Record<string, unknown>
      if (
        typeof raw.nodeIndex === "number" &&
        Number.isInteger(raw.nodeIndex) &&
        raw.nodeIndex >= 0 &&
        typeof raw.task === "string" &&
        raw.task.trim()
      ) {
        tasks.push({ nodeIndex: raw.nodeIndex, task: raw.task.trim().slice(0, 500) })
      }
    }
    if (tasks.length > 0) meta.milestoneTasks = tasks
  }

  if (Array.isArray(obj.weakestNodes)) {
    const weakest: number[] = []
    for (const value of obj.weakestNodes) {
      if (
        typeof value === "number" &&
        Number.isInteger(value) &&
        value >= 0 &&
        !weakest.includes(value)
      ) {
        weakest.push(value)
      }
    }
    if (weakest.length > 0) meta.weakestNodes = weakest
  }

  if (typeof obj.teachBackClear === "boolean") meta.teachBackClear = obj.teachBackClear

  if (typeof obj.aside === "boolean") meta.aside = obj.aside

  if (typeof obj.checkTask === "string" && obj.checkTask.trim()) {
    meta.checkTask = obj.checkTask.trim().slice(0, 600)
  }

  if (isValidLessonDiagram(obj.diagram)) {
    const items = (obj.diagram as any).items
      .filter((item: any) => item && typeof item.label === "string" && item.label.trim())
      .slice(0, 5)
      .map((item: any) => ({
        label: item.label.trim().slice(0, 80),
        ...(typeof item.detail === "string" && item.detail.trim()
          ? { detail: item.detail.trim().slice(0, 120) }
          : {}),
      }))
    if (items.length >= 2) {
      meta.diagram = {
        kind: (obj.diagram as any).kind,
        title: (obj.diagram as any).title.trim().slice(0, 80),
        items,
      }
    }
  }

  if (isValidQuickCheck(obj.quickCheck)) {
    const raw = obj.quickCheck as any
    const options = (raw.options as unknown[])
      .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
      .map((x) => x.trim().slice(0, 120))
    if (options.length >= 2 && options.length <= 3 && raw.answer < options.length) {
      const quickCheck: {
        question: string
        options: string[]
        answer: number
        feedback?: string
      } = {
        question: raw.question.trim().slice(0, 200),
        options,
        answer: raw.answer,
      }
      if (typeof raw.feedback === "string" && raw.feedback.trim()) {
        quickCheck.feedback = raw.feedback.trim().slice(0, 240)
      }
      meta.quickCheck = quickCheck
    }
  }

  if (
    typeof obj.quickCheckChoice === "number" &&
    Number.isInteger(obj.quickCheckChoice) &&
    obj.quickCheckChoice >= 0
  ) {
    meta.quickCheckChoice = obj.quickCheckChoice
  }

  if (obj.reteach && typeof obj.reteach === "object" && !Array.isArray(obj.reteach)) {
    const raw = obj.reteach as Record<string, unknown>
    if (
      typeof raw.nodeIndex === "number" &&
      Number.isInteger(raw.nodeIndex) &&
      raw.nodeIndex >= 0 &&
      typeof raw.round === "number" &&
      Number.isInteger(raw.round) &&
      raw.round >= 1
    ) {
      meta.reteach = { nodeIndex: raw.nodeIndex, round: raw.round }
    }
  }

  if (Array.isArray(obj.splitTitles)) {
    const titles = obj.splitTitles
      .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
      .map((x) => x.trim().slice(0, 160))
    if (titles.length === 2) meta.splitTitles = titles
  }

  if (obj.pathPlan && typeof obj.pathPlan === "object" && !Array.isArray(obj.pathPlan)) {
    const rawPlan = obj.pathPlan as Record<string, unknown>
    const title = typeof rawPlan.title === "string" ? rawPlan.title.trim().slice(0, 160) : ""
    const nodes: { title: string; goal: string; task: string }[] = []
    if (Array.isArray(rawPlan.nodes)) {
      for (const item of rawPlan.nodes) {
        if (nodes.length >= MAX_NODES) break
        if (!item || typeof item !== "object") continue
        const rawNode = item as Record<string, unknown>
        const nodeTitle = typeof rawNode.title === "string" ? rawNode.title.trim().slice(0, 160) : ""
        if (!nodeTitle) continue
        nodes.push({
          title: nodeTitle,
          goal: typeof rawNode.goal === "string" ? rawNode.goal.trim().slice(0, 240) : "",
          task: typeof rawNode.task === "string" ? rawNode.task.trim().slice(0, 500) : "",
        })
      }
    }
    const thinNote =
      typeof rawPlan.thinNote === "string" ? rawPlan.thinNote.trim().slice(0, 400) : ""
    if (nodes.length > 0 || thinNote) {
      const plan: { title: string; nodes: typeof nodes; thinNote?: string } = { title, nodes }
      if (thinNote) plan.thinNote = thinNote
      meta.pathPlan = plan
    }
  }

  // Legacy fields
  if (Array.isArray(obj.completed)) {
    const completed = obj.completed.filter(
      (x): x is number => typeof x === "number" && Number.isInteger(x) && x >= 0
    )
    if (completed.length > 0) meta.completed = completed
  }
}

export function splitTeacherReply(raw: string): ParsedReply {
  const source = typeof raw === "string" ? raw : ""
  const meta: TeacherMeta = {}
  let text = ""
  let cursor = 0
  let match: RegExpExecArray | null

  META_MARKER.lastIndex = 0
  while ((match = META_MARKER.exec(source)) !== null) {
    // Keep the visible text before this marker.
    text += source.slice(cursor, match.index)
    const afterMarker = match.index + match[0].length
    const closeIndex = source.indexOf("-->", afterMarker)

    if (closeIndex === -1) {
      // Cut-off block: drop the rest of the reply and keep what came before.
      cursor = source.length
      break
    }

    const jsonText = source
      .slice(afterMarker, closeIndex)
      .replace(/^\s*meta\b/i, "")
      .trim()
    const parsed = parseJsonLoose(jsonText)
    if (parsed) readMetaObject(parsed, meta)

    cursor = closeIndex + 3
    META_MARKER.lastIndex = cursor
  }

  if (cursor < source.length) {
    text += source.slice(cursor)
  }

  const cleanText = text.trim()

  // Fallback: if the model forgot the hidden block but opened the reply with
  // the required result line, still record the result and phase.
  if (!meta.resultWord) {
    const firstLine = cleanText.split(/\r?\n/)[0] ?? ""
    const match = /^\s*\*\*Result:\s*(.+?)\*\*\s*$/.exec(firstLine) ?? /^\s*Result:\s*(.+?)\s*$/i.exec(firstLine)
    if (match) {
      const word = RESULT_WORDS.find((w) => w.toLowerCase() === match[1].trim().toLowerCase()) as
        | ResultWord
        | undefined
      if (word) {
        meta.resultWord = word
        if (!meta.phase) meta.phase = "result"
      }
    }
  }

  return { text: cleanText, meta }
}
