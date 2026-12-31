import { describe, it, expect } from 'vitest'
import { buildTodayPlan } from '@/lib/today'
import { cardKey, type LearningSession, type ReviewState } from '@/lib/sessions'

function makeSession(overrides: Partial<LearningSession> = {}): LearningSession {
  return {
    id: 's1',
    title: 'Money basics',
    createdAt: 100,
    updatedAt: 1000,
    messages: [{ role: 'user', content: 'Teach me money basics' }],
    nodes: [
      { id: 'n1', title: 'Fixed costs', state: 'mastered', lastResult: 'Solid', retries: 0 },
      { id: 'n2', title: 'Variable costs', state: 'learning', retries: 0 },
      { id: 'n3', title: 'Savings', state: 'not_started', retries: 0 },
    ],
    evidence: [],
    task: null,
    cards: [],
    mastered: false,
    resumeDone: true,
    ...overrides,
  }
}

describe('Today: choosing the next thing', () => {
  const now = new Date(2026, 11, 31, 12, 0, 0).getTime()

  it('shows nothing when there is nothing to do', () => {
    const plan = buildTodayPlan([], {}, now)
    expect(plan.kind).toBe('none')
    expect(plan.line).toBe('')
    expect(plan.items).toEqual([])
    expect(plan.href).toBe('')
  })

  it('picks a due review card first, then an open item, then the current node', () => {
    const card = { q: 'What is a fixed cost?', a: 'A cost that stays the same.' }
    const card2 = { q: 'What is net pay?', a: 'Pay after deductions.' }
    const session = makeSession({
      cards: [card, card2],
      nodes: [
        { id: 'n1', title: 'Fixed costs', state: 'shaky', lastResult: 'Not yet', retries: 1 },
        { id: 'n2', title: 'Variable costs', state: 'learning', retries: 0 },
      ],
      evidence: [
        {
          nodeId: 'n1',
          nodeTitle: 'Fixed costs',
          answer: 'a',
          reasoning: 'r',
          confidence: 'Medium',
          date: now - 1000,
          result: 'Not yet',
        },
      ],
    })

    const plan = buildTodayPlan([session], {}, now)
    expect(plan.kind).toBe('cards')
    expect(plan.buttonLabel).toBe('Review cards')
    expect(plan.href).toBe('/review#saved-cards')
    expect(plan.items).toEqual([
      '2 cards due',
      '1 item to revise',
      'Money basics, node 1 of 2',
    ])
  })

  it('picks an open item when no card is due', () => {
    const card = { q: 'What is a fixed cost?', a: 'A cost that stays the same.' }
    const session = makeSession({
      id: 's7',
      cards: [card],
      nodes: [
        { id: 'n1', title: 'Fixed costs', state: 'shaky', lastResult: 'Nearly there', retries: 1 },
        { id: 'n2', title: 'Variable costs', state: 'learning', retries: 0 },
      ],
      evidence: [
        {
          nodeId: 'n1',
          nodeTitle: 'Fixed costs',
          answer: 'a',
          reasoning: 'r',
          confidence: 'Medium',
          date: now - 1000,
          result: 'Nearly there',
        },
      ],
    })
    const reviewState: ReviewState = {
      [cardKey(card)]: { box: 1, dueAt: now + 24 * 60 * 60 * 1000, lastReviewedAt: now - 500 },
    }

    const plan = buildTodayPlan([session], reviewState, now)
    expect(plan.kind).toBe('revision')
    expect(plan.buttonLabel).toBe('Revise this item')
    expect(plan.href).toBe('/?session=s7&revise=0')
    expect(plan.items).toEqual(['1 item to revise', 'Money basics, node 1 of 2'])
  })

  it('picks the current node of the most recently active topic when nothing is due or open', () => {
    const older = makeSession({
      id: 'old',
      title: 'Older topic',
      updatedAt: 500,
      nodes: [{ id: 'n1', title: 'One', state: 'learning', retries: 0 }],
    })
    const newer = makeSession({
      id: 'new',
      title: 'Money basics',
      updatedAt: 2000,
      nodes: [
        { id: 'n1', title: 'Fixed costs', state: 'mastered', lastResult: 'Solid', retries: 0 },
        { id: 'n2', title: 'Variable costs', state: 'learning', retries: 0 },
        { id: 'n3', title: 'Savings', state: 'not_started', retries: 0 },
        { id: 'n4', title: 'Debt', state: 'not_started', retries: 0 },
        { id: 'n5', title: 'Budget', state: 'not_started', retries: 0 },
      ],
    })
    const mastered = makeSession({
      id: 'done',
      title: 'Done topic',
      updatedAt: 3000,
      mastered: true,
      nodes: [{ id: 'n1', title: 'One', state: 'mastered', lastResult: 'Solid', retries: 0 }],
    })

    // A card that is not due yet does not count.
    const sessionWithCard = { ...newer, cards: [{ q: 'Q', a: 'A' }] }
    const reviewState: ReviewState = {
      [cardKey({ q: 'Q', a: 'A' })]: {
        box: 1,
        dueAt: now + 1000,
        lastReviewedAt: now - 1000,
      },
    }

    const plan = buildTodayPlan([older, sessionWithCard, mastered], reviewState, now)
    expect(plan.kind).toBe('node')
    expect(plan.line).toBe('Continue Money basics.')
    expect(plan.buttonLabel).toBe('Continue')
    expect(plan.href).toBe('/?session=new')
    expect(plan.items).toEqual(['Money basics, node 2 of 5'])
  })

  it('asks for a welcome-back recap when the topic has not had one yet', () => {
    const session = makeSession({ resumeDone: false })
    const plan = buildTodayPlan([session], {}, now)
    expect(plan.kind).toBe('node')
    expect(plan.href).toBe('/?session=s1&continue=1')
  })
})
