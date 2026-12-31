// Spaced return and revision rules. Pure functions only.

import { isResultWord, type MasteryNode, type ResultWord } from "./mastery"
import type { LearningFlow, LearningSession } from "./sessions"

// A node with one of these last results stays open for revision.
export const OPEN_RESULT_WORDS = ["Nearly there", "Not yet", "Not sure", "A mix-up"] as const

export function isOpenResultWord(value: unknown): value is ResultWord {
  return typeof value === "string" && (OPEN_RESULT_WORDS as readonly string[]).includes(value)
}

// A return is due from the start of the day after the last answer.
export function nextReturnDueAt(timestamp = Date.now()): number {
  const day = new Date(timestamp)
  day.setHours(0, 0, 0, 0)
  day.setDate(day.getDate() + 1)
  return day.getTime()
}

export function isReturnDue(
  session: Pick<LearningSession, "returnDueAt">,
  now = Date.now()
): boolean {
  return typeof session.returnDueAt === "number" && now >= session.returnDueAt
}

// The teacher brings back the learner's own past answer, word for word,
// before any new teaching on that node.
export function buildReturnPrompt(pastAnswer: string): string {
  const quoted = pastAnswer.trim()
  return `You said before:\n\n"${quoted}"\n\nWhat would you change, and why?`
}

export function buildRevisionPrompt(nodeTitle: string): string {
  return `Let's revise **${nodeTitle.trim()}**.\n\nIn your own words, explain this idea and how you would use it.`
}

export function makeReturnFlow(
  nodeId: string,
  nodeTitle: string,
  pastAnswer: string,
  now = Date.now()
): LearningFlow {
  return {
    kind: "return",
    nodeId,
    nodeTitle,
    stage: "explain",
    pastAnswer,
    startedAt: now,
  }
}

export function makeRevisionFlow(
  nodeId: string,
  nodeTitle: string,
  now = Date.now()
): LearningFlow {
  return {
    kind: "revision",
    nodeId,
    nodeTitle,
    stage: "explain",
    startedAt: now,
  }
}

export interface OpenItem {
  sessionId: string
  sessionTitle: string
  nodeId: string
  nodeIndex: number
  nodeTitle: string
  lastResult: ResultWord
  date: number
}

function lastResultDate(session: LearningSession, node: MasteryNode): number {
  const withResult = session.evidence.filter(
    (record) => record.nodeId === node.id && isResultWord(record.result)
  )
  if (withResult.length > 0) return withResult[withResult.length - 1].date
  const anyForNode = session.evidence.filter((record) => record.nodeId === node.id)
  if (anyForNode.length > 0) return anyForNode[anyForNode.length - 1].date
  return session.updatedAt
}

// Only open nodes across all sessions. Mastered or solid nodes never appear.
export function collectOpenItems(sessions: LearningSession[]): OpenItem[] {
  const items: OpenItem[] = []
  sessions.forEach((session) => {
    session.nodes.forEach((node, nodeIndex) => {
      if (!isOpenResultWord(node.lastResult)) return
      items.push({
        sessionId: session.id,
        sessionTitle: session.title,
        nodeId: node.id,
        nodeIndex,
        nodeTitle: node.title,
        lastResult: node.lastResult,
        date: lastResultDate(session, node),
      })
    })
  })
  return items.sort((a, b) => b.date - a.date)
}
