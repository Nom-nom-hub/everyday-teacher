import { describe, it, expect } from 'vitest'
import { buildProgress, topicCurrentNode, topicLongestShakyNode } from '@/lib/progress'
import { cardKey, type LearningSession } from '@/lib/sessions'

function makeSession(overrides: Partial<LearningSession> = {}): LearningSession {
  return {
    id: 's1',
    title: 'Budgeting',
    createdAt: 100,
    updatedAt: 1000,
    messages: [{ role: 'user', content: 'Teach me budgeting' }],
    nodes: [],
    evidence: [],
    task: null,
    cards: [],
    mastered: false,
    resumeDone: false,
    ...overrides,
  }
}

describe('progress counts', () => {
  const c1 = { q: 'Fixed cost?', a: 'Rent.' }
  const c2 = { q: 'Variable cost?', a: 'Food.' }
  const c3 = { q: 'Savings target?', a: '$500.' }

  const budgeting = makeSession({
    id: 's1',
    title: 'Budgeting',
    updatedAt: 1000,
    nodes: [
      { id: 'n1', title: 'Fixed costs', state: 'mastered', lastResult: 'Solid', retries: 0 },
      { id: 'n2', title: 'Variable costs', state: 'shaky', lastResult: 'Not yet', retries: 1 },
      { id: 'n3', title: 'Savings target', state: 'shaky', lastResult: 'Not yet', retries: 1 },
    ],
    evidence: [
      { nodeId: 'n2', answer: 'a', reasoning: 'r', confidence: 'Medium', date: 500, result: 'Not yet' },
      { nodeId: 'n3', answer: 'a', reasoning: 'r', confidence: 'Medium', date: 300, result: 'Not yet' },
    ],
    cards: [c1, c2],
  })
  const saving = makeSession({
    id: 's2',
    title: 'Saving',
    updatedAt: 2000,
    nodes: [{ id: 'n1', title: 'Emergency fund', state: 'learning', retries: 0 }],
    cards: [c3],
  })
  const reviewState = {
    [cardKey(c1)]: { box: 1, dueAt: 100 },
    [cardKey(c2)]: { box: 1, dueAt: 5000 },
  }

  it('sums topics, mastered nodes, open items, and cards due', () => {
    const view = buildProgress([budgeting, saving], reviewState, 1000)
    expect(view.summary).toEqual({
      topicsStarted: 2,
      nodesMastered: 1,
      openItems: 2,
      cardsDueToday: 2,
    })

    const first = view.topics.find((t) => t.id === 's1')!
    expect(first.nodesMastered).toBe(1)
    expect(first.nodesTotal).toBe(3)
    expect(first.openItems).toBe(2)
    expect(first.cardsDue).toBe(1)
    expect(first.lastSessionAt).toBe(1000)

    const second = view.topics.find((t) => t.id === 's2')!
    expect(second.nodesMastered).toBe(0)
    expect(second.nodesTotal).toBe(1)
    expect(second.openItems).toBe(0)
    expect(second.cardsDue).toBe(1)
  })

  it('names the current node and the node shaky longest', () => {
    expect(topicCurrentNode(budgeting)?.title).toBe('Variable costs')
    expect(topicLongestShakyNode(budgeting)?.title).toBe('Savings target')
    expect(topicLongestShakyNode(saving)).toBeNull()

    const view = buildProgress([budgeting, saving], reviewState, 1000)
    expect(view.topics[0].currentNodeTitle).toBe('Variable costs')
    expect(view.topics[0].longestShakyNodeTitle).toBe('Savings target')
    expect(view.topics[1].longestShakyNodeTitle).toBeNull()
  })
})
