import { describe, it, expect } from 'vitest'
import {
  OPEN_RESULT_WORDS,
  buildReturnPrompt,
  buildRevisionPrompt,
  collectOpenItems,
  isOpenResultWord,
  isReturnDue,
  nextReturnDueAt,
} from '@/lib/revision'
import type { LearningSession } from '@/lib/sessions'

function makeSession(overrides: Partial<LearningSession> = {}): LearningSession {
  return {
    id: 's1',
    title: 'Budgeting',
    createdAt: 1,
    updatedAt: 1,
    messages: [],
    nodes: [],
    evidence: [],
    task: null,
    cards: [],
    mastered: false,
    resumeDone: false,
    returnDueAt: null,
    flow: null,
    ...overrides,
  }
}

describe('spaced return', () => {
  it('is due from the day after the last answer', () => {
    const answeredAt = new Date(2026, 11, 30, 15, 30).getTime()
    const dueAt = nextReturnDueAt(answeredAt)

    expect(new Date(dueAt).getDate()).toBe(31)
    expect(new Date(dueAt).getHours()).toBe(0)
    expect(isReturnDue({ returnDueAt: dueAt }, new Date(2026, 11, 30, 23, 59).getTime())).toBe(false)
    expect(isReturnDue({ returnDueAt: dueAt }, new Date(2026, 11, 31, 0, 0).getTime())).toBe(true)
    expect(isReturnDue({ returnDueAt: null }, Date.now())).toBe(false)
  })

  it('quotes the learner past answer and asks the exact return question', () => {
    const pastAnswer = 'Rent and my phone bill are fixed costs because they stay the same.'
    const prompt = buildReturnPrompt(pastAnswer)

    expect(prompt).toContain(`"${pastAnswer}"`)
    expect(prompt).toContain('What would you change, and why?')
  })

  it('builds a short revision prompt that names the node', () => {
    const prompt = buildRevisionPrompt('Tell fixed costs from variable costs')
    expect(prompt).toContain('Tell fixed costs from variable costs')
    expect(prompt).toContain('In your own words')
  })
})

describe('open items for revision', () => {
  it('accepts only the four open result words', () => {
    expect([...OPEN_RESULT_WORDS]).toEqual(['Nearly there', 'Not yet', 'Not sure', 'A mix-up'])
    expect(isOpenResultWord('Solid')).toBe(false)
    expect(isOpenResultWord('Nearly there')).toBe(true)
    expect(isOpenResultWord('85%')).toBe(false)
  })

  it('lists only open nodes, with last result word and date, never solid nodes', () => {
    const sessions = [
      makeSession({
        id: 's1',
        title: 'Budgeting',
        updatedAt: 500,
        nodes: [
          { id: 'n1', title: 'Fixed costs', state: 'mastered', lastResult: 'Solid', retries: 0 },
          { id: 'n2', title: 'Variable costs', state: 'shaky', lastResult: 'Not yet', retries: 1 },
          { id: 'n3', title: 'Savings target', state: 'shaky', lastResult: 'A mix-up', retries: 1 },
        ],
        evidence: [
          { nodeId: 'n1', answer: 'a', reasoning: 'b', confidence: 'High', date: 100, result: 'Solid' },
          { nodeId: 'n2', answer: 'a', reasoning: 'b', confidence: 'Low', date: 200, result: 'Nearly there' },
          { nodeId: 'n2', answer: 'a', reasoning: 'b', confidence: 'Medium', date: 300, result: 'Not yet' },
          // A return answer without a result must not replace the last result date.
          { nodeId: 'n2', answer: 'new words', reasoning: 'new words', confidence: 'Medium', date: 450 },
          { nodeId: 'n3', answer: 'a', reasoning: 'b', confidence: 'Low', date: 250, result: 'A mix-up' },
        ],
      }),
    ]

    const items = collectOpenItems(sessions)
    expect(items.map((item) => item.nodeTitle)).toEqual(['Variable costs', 'Savings target'])
    expect(items[0]).toMatchObject({
      sessionId: 's1',
      nodeIndex: 1,
      nodeTitle: 'Variable costs',
      lastResult: 'Not yet',
      date: 300,
    })
    expect(items[1].lastResult).toBe('A mix-up')

    // Once the node's last result is Solid, it leaves the list.
    sessions[0].nodes[1].lastResult = 'Solid'
    sessions[0].nodes[1].state = 'mastered'
    expect(collectOpenItems(sessions).map((item) => item.nodeTitle)).toEqual(['Savings target'])
  })
})
