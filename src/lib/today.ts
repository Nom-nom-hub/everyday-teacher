// The single best next thing to do on Learn, plus at most three plain items.
// Pure functions only.

import { collectOpenItems, isReturnDue } from "./revision"
import { cardKey, collectCards, type LearningSession, type ReviewState } from "./sessions"
import { officeHoursDueOccurrence, type OfficeHoursBooking } from "./office-hours"

export type TodayKind = "office_hours" | "cards" | "revision" | "node" | "none"

export interface TodayTopic {
  sessionId: string
  title: string
  nodeIndex: number
  nodeTotal: number
  href: string
}

export interface TodayPlan {
  kind: TodayKind
  line: string
  buttonLabel: string
  href: string
  items: string[]
}

// The most recently active topic that is still going: not mastered and with a
// node that is not mastered yet.
function currentTopic(sessions: LearningSession[], now: number): TodayTopic | null {
  const ordered = [...sessions].sort((a, b) => b.updatedAt - a.updatedAt)
  for (const session of ordered) {
    if (session.mastered || session.nodes.length === 0) continue
    const nodeIndex = session.nodes.findIndex((node) => node.state !== "mastered")
    if (nodeIndex < 0) continue
    const continueHref =
      isReturnDue(session, now) || (!session.mastered && !session.resumeDone)
        ? `/?session=${session.id}&continue=1`
        : `/?session=${session.id}`
    return {
      sessionId: session.id,
      title: session.title,
      nodeIndex,
      nodeTotal: session.nodes.length,
      href: continueHref,
    }
  }
  return null
}

export function buildTodayPlan(
  sessions: LearningSession[],
  reviewState: ReviewState,
  now = Date.now(),
  officeHours: OfficeHoursBooking | null = null
): TodayPlan {
  const dueCards = collectCards(sessions).filter((card) => {
    const entry = reviewState[cardKey(card)]
    return !entry || entry.dueAt <= now
  }).length
  const openItems = collectOpenItems(sessions)
  const topic = currentTopic(sessions, now)

  // Under the line: at most three plain items.
  const items: string[] = []
  if (dueCards > 0) items.push(`${dueCards} ${dueCards === 1 ? "card" : "cards"} due`)
  if (openItems.length > 0) {
    items.push(`${openItems.length} ${openItems.length === 1 ? "item" : "items"} to revise`)
  }
  if (topic) items.push(`${topic.title}, node ${topic.nodeIndex + 1} of ${topic.nodeTotal}`)

  // Office hours come first when the booked review is due. It waits if missed
  // and is handed to the learner only once for that weekly occurrence.
  if (officeHoursDueOccurrence(officeHours, now) !== null) {
    return {
      kind: "office_hours",
      line: "Your office hours review is ready.",
      buttonLabel: "Open review",
      href: "/?office=1",
      items: [],
    }
  }

  // One best next thing: due cards, then an open item, then the current node.
  if (dueCards > 0) {
    return {
      kind: "cards",
      line: "Review cards that are due.",
      buttonLabel: "Review cards",
      href: "/review#saved-cards",
      items,
    }
  }
  if (openItems.length > 0) {
    const item = openItems[0]
    return {
      kind: "revision",
      line: "Revise the idea that is not solid yet.",
      buttonLabel: "Revise this item",
      href: `/?session=${item.sessionId}&revise=${item.nodeIndex}`,
      items,
    }
  }
  if (topic) {
    return {
      kind: "node",
      line: `Continue ${topic.title}.`,
      buttonLabel: "Continue",
      href: topic.href,
      items,
    }
  }
  return { kind: "none", line: "", buttonLabel: "", href: "", items: [] }
}
