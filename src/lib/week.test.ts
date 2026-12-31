import { describe, it, expect } from 'vitest'
import { buildWeekSummary } from '@/lib/week'
import { cardKey, type LearningSession, type ReviewState } from '@/lib/sessions'

function makeSession(overrides: Partial<LearningSession> = {}): LearningSession {
  return {
    id: 's1',
    title: 'Money basics',
    createdAt: 1,
    updatedAt: 1,
    messages: [],
    nodes: [],
    evidence: [],
    task: null,
    cards: [],
    mastered: false,
    resumeDone: false,
    ...overrides,
  }
}

describe('Last 7 days counts', () => {
  const now = new Date(2026, 11, 31, 18, 0, 0).getTime()
  const day = (daysAgo: number, hour = 12) =>
    new Date(2026, 11, 31 - daysAgo, hour, 0, 0).getTime()

  it('reports an empty week when nothing was saved in the window', () => {
    const week = buildWeekSummary([], {}, now)
    expect(week).toEqual({
      answers: 0,
      nodesMastered: 0,
      cardsReviewed: 0,
      daysActive: 0,
      hasActivity: false,
    })

    // Activity older than the 7 local days is not counted.
    const old = makeSession({
      updatedAt: day(8),
      evidence: [
        { nodeId: 'n1', answer: 'a', reasoning: 'r', confidence: 'High', date: day(8), result: 'Solid' },
      ],
    })
    expect(buildWeekSummary([old], {}, now).hasActivity).toBe(false)
  })

  it('counts answers, mastered nodes, reviewed cards, and active days in the window', () => {
    const sessions = [
      makeSession({
        id: 's1',
        updatedAt: day(1),
        evidence: [
          // 3 days ago: one Solid, one not solid.
          {
            nodeId: 'n1',
            answer: 'a',
            reasoning: 'r',
            confidence: 'High',
            date: day(3),
            result: 'Solid',
          },
          {
            nodeId: 'n2',
            answer: 'a',
            reasoning: 'r',
            confidence: 'Medium',
            date: day(3),
            result: 'Not yet',
          },
          // Today: same node solid again must not count as a second node.
          {
            nodeId: 'n1',
            answer: 'a',
            reasoning: 'r',
            confidence: 'High',
            date: day(0),
            result: 'Solid',
          },
          // 8 days ago: outside the window.
          {
            nodeId: 'n3',
            answer: 'a',
            reasoning: 'r',
            confidence: 'High',
            date: day(8),
            result: 'Solid',
          },
        ],
      }),
      makeSession({
        id: 's2',
        updatedAt: day(6),
        evidence: [
          {
            nodeId: 'n1',
            answer: 'a',
            reasoning: 'r',
            confidence: 'High',
            date: day(6),
            result: 'Solid',
          },
        ],
      }),
    ]
    const reviewState: ReviewState = {
      [cardKey({ q: 'Q1', a: 'A1' })]: {
        box: 1,
        dueAt: day(0) + 1000,
        lastReviewedAt: day(2),
      },
      [cardKey({ q: 'Q2', a: 'A2' })]: {
        box: 1,
        dueAt: day(0) + 1000,
        // 7 days ago is outside the window.
        lastReviewedAt: day(7),
      },
    }

    const week = buildWeekSummary(sessions, reviewState, now)
    expect(week.answers).toBe(4)
    expect(week.nodesMastered).toBe(2)
    expect(week.cardsReviewed).toBe(1)
    // Active days: 1, 3, and 0 days ago, 6 days ago, and 2 days ago.
    expect(week.daysActive).toBe(5)
    expect(week.hasActivity).toBe(true)
  })

  it('counts a day with only a topic chat as a day you did something', () => {
    const session = makeSession({ updatedAt: day(1) })
    const week = buildWeekSummary([session], {}, now)
    expect(week.daysActive).toBe(1)
    expect(week.answers).toBe(0)
    expect(week.hasActivity).toBe(true)
  })
})
