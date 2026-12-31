// Plain counts for the last 7 local calendar days, from saved data only.
// Nothing is estimated.

import type { LearningSession, ReviewState } from "./sessions"

export interface WeekSummary {
  answers: number
  nodesMastered: number
  cardsReviewed: number
  daysActive: number
  hasActivity: boolean
}

function dayKey(ms: number): string {
  const date = new Date(ms)
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

// Today plus the 6 days before it. Counts:
// - answers given: saved evidence records in the window
// - nodes mastered: distinct nodes with a Solid evidence result in the window
// - cards reviewed: saved cards with a review date in the window
// - days you did something: distinct local days with an answer, review, or
//   topic activity in the window
export function buildWeekSummary(
  sessions: LearningSession[],
  reviewState: ReviewState,
  now = Date.now()
): WeekSummary {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - 6)
  const startMs = start.getTime()
  const inWindow = (ms: number) =>
    typeof ms === "number" && Number.isFinite(ms) && ms >= startMs && ms <= now

  let answers = 0
  const masteredNodes = new Set<string>()
  const days = new Set<string>()

  for (const session of sessions) {
    if (inWindow(session.updatedAt)) days.add(dayKey(session.updatedAt))
    if (typeof session.masteredAt === "number" && inWindow(session.masteredAt)) {
      days.add(dayKey(session.masteredAt))
    }
    for (const defense of session.defenses ?? []) {
      if (inWindow(defense.date)) days.add(dayKey(defense.date))
    }
    for (const record of session.evidence) {
      if (!inWindow(record.date)) continue
      answers += 1
      days.add(dayKey(record.date))
      if (record.result === "Solid") masteredNodes.add(`${session.id}:${record.nodeId}`)
    }
  }

  let cardsReviewed = 0
  for (const entry of Object.values(reviewState)) {
    if (!entry || typeof entry.lastReviewedAt !== "number") continue
    if (!inWindow(entry.lastReviewedAt)) continue
    cardsReviewed += 1
    days.add(dayKey(entry.lastReviewedAt))
  }

  const daysActive = days.size
  const nodesMastered = masteredNodes.size
  return {
    answers,
    nodesMastered,
    cardsReviewed,
    daysActive,
    hasActivity: answers > 0 || nodesMastered > 0 || cardsReviewed > 0 || daysActive > 0,
  }
}
