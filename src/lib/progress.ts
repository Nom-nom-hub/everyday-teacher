// Plain counts and honest per-topic facts for the Progress page. Pure functions only.

import { masteredCount, type MasteryNode } from "./mastery"
import { milestoneAvailable, topicMasteredAt } from "./milestone"
import { collectOpenItems, isOpenResultWord } from "./revision"
import {
  cardKey,
  collectCards,
  type DefenseRecord,
  type Flashcard,
  type LearningSession,
  type ReviewState,
} from "./sessions"

export interface TopicProgress {
  id: string
  title: string
  nodesMastered: number
  nodesTotal: number
  openItems: number
  cardsDue: number
  lastSessionAt: number
  currentNodeTitle: string | null
  longestShakyNodeTitle: string | null
  mastered: boolean
  masteredAt: number | null
  milestoneReady: boolean
  defenses: DefenseRecord[]
}

export interface ProgressSummary {
  topicsStarted: number
  nodesMastered: number
  openItems: number
  cardsDueToday: number
}

export interface ProgressView {
  summary: ProgressSummary
  topics: TopicProgress[]
}

// The node the learner is working on now: the first node not yet mastered.
export function topicCurrentNode(session: LearningSession): MasteryNode | null {
  return session.nodes.find((node) => node.state !== "mastered") ?? null
}

function firstShakyDate(session: LearningSession, node: MasteryNode): number {
  const records = session.evidence.filter((record) => record.nodeId === node.id)
  const nonSolid = records.filter(
    (record) => record.result !== undefined && record.result !== "Solid"
  )
  const pool = nonSolid.length > 0 ? nonSolid : records
  if (pool.length > 0) return Math.min(...pool.map((record) => record.date))
  return session.updatedAt
}

// Among nodes in the shaky state, the one whose first non-solid result is oldest.
export function topicLongestShakyNode(session: LearningSession): MasteryNode | null {
  const shaky = session.nodes.filter((node) => node.state === "shaky")
  if (shaky.length === 0) return null
  return shaky.reduce((oldest, node) =>
    firstShakyDate(session, node) < firstShakyDate(session, oldest) ? node : oldest
  )
}

function isCardDue(card: Flashcard, state: ReviewState, now: number): boolean {
  const entry = state[cardKey(card)]
  return !entry || entry.dueAt <= now
}

export function buildProgress(
  sessions: LearningSession[],
  reviewState: ReviewState,
  now = Date.now()
): ProgressView {
  const dueKeys = new Set(
    collectCards(sessions)
      .filter((card) => isCardDue(card, reviewState, now))
      .map(cardKey)
  )

  const topics: TopicProgress[] = sessions.map((session) => {
    const dueInTopic = new Set(
      session.cards.filter((card) => dueKeys.has(cardKey(card))).map(cardKey)
    )
    const current = topicCurrentNode(session)
    const longestShaky = topicLongestShakyNode(session)
    return {
      id: session.id,
      title: session.title,
      nodesMastered: masteredCount(session.nodes),
      nodesTotal: session.nodes.length,
      openItems: session.nodes.filter((node) => isOpenResultWord(node.lastResult)).length,
      cardsDue: dueInTopic.size,
      lastSessionAt: session.updatedAt,
      currentNodeTitle: current ? current.title : null,
      longestShakyNodeTitle: longestShaky ? longestShaky.title : null,
      mastered: session.mastered,
      masteredAt: topicMasteredAt(session),
      milestoneReady: milestoneAvailable(session),
      defenses: session.defenses ?? [],
    }
  })

  const summary: ProgressSummary = {
    topicsStarted: sessions.length,
    nodesMastered: sessions.reduce((sum, session) => sum + masteredCount(session.nodes), 0),
    openItems: collectOpenItems(sessions).length,
    cardsDueToday: dueKeys.size,
  }

  return { summary, topics }
}
