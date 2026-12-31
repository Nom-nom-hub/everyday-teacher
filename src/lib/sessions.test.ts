import { describe, it, expect, beforeEach } from 'vitest'
import {
  loadSessions,
  saveSession,
  getSession,
  deleteSession,
  recordReview,
  getDueCards,
  loadReviewState,
  pruneReviewState,
  saveReviewState,
  cardKey,
  makeSessionTitle,
  nextReturnDueAt,
  type LearningSession,
} from '@/lib/sessions'

function makeSession(overrides: Partial<LearningSession> = {}): LearningSession {
  return {
    id: 's1',
    title: 'Learn budgeting',
    createdAt: 1,
    updatedAt: 1,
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

describe('learning sessions', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('saves and loads a session', () => {
    saveSession(makeSession())
    const sessions = loadSessions()
    expect(sessions).toHaveLength(1)
    expect(getSession('s1')?.title).toBe('Learn budgeting')
    expect(getSession('s1')?.nodes).toEqual([])
  })

  it('keeps nodes, evidence, task, and mastery state', () => {
    saveSession(
      makeSession({
        nodes: [
          { id: 'n1', title: 'Tell a real amount from a label', state: 'mastered', lastResult: 'Solid', retries: 0 },
          { id: 'n2', title: 'Sort costs into fixed and variable', state: 'shaky', lastResult: 'Not yet', retries: 1 },
        ],
        evidence: [
          {
            nodeId: 'n1',
            answer: 'A',
            reasoning: 'B',
            confidence: 'High',
            date: 123,
            result: 'Solid',
          },
        ],
        task: { text: 'Write your budget', done: true },
        cards: [{ q: 'What is a budget?', a: 'A plan for money' }],
        mastered: false,
      })
    )
    const session = getSession('s1')
    expect(session?.nodes).toHaveLength(2)
    expect(session?.nodes[0].state).toBe('mastered')
    expect(session?.evidence[0].answer).toBe('A')
    expect(session?.task?.done).toBe(true)
    expect(session?.cards).toHaveLength(1)
  })

  it('migrates an old plan/completed session into nodes', () => {
    window.localStorage.setItem(
      'everyday-teacher:sessions',
      JSON.stringify([
        {
          id: 'old',
          title: 'Old topic',
          createdAt: 1,
          updatedAt: 1,
          messages: [{ role: 'user', content: 'Hi' }],
          plan: ['One', 'Two', 'Three'],
          completed: [0],
          task: null,
          cards: [],
          mastered: false,
        },
      ])
    )
    const session = getSession('old')
    expect(session?.nodes.map((n) => n.state)).toEqual(['mastered', 'learning', 'not_started'])
  })

  it('discards damaged nodes and evidence but keeps the session', () => {
    window.localStorage.setItem(
      'everyday-teacher:sessions',
      JSON.stringify([
        {
          id: 'bad',
          title: 'Damaged',
          createdAt: 1,
          updatedAt: 1,
          messages: [{ role: 'user', content: 'Hi' }],
          nodes: [{ id: 'n1', title: 'Ok', state: 'bogus' }, { title: 'Good', state: 'learning' }],
          evidence: [{ nodeId: 'n1', answer: 'x', reasoning: 'y', confidence: 'Very' }],
        },
      ])
    )
    const session = getSession('bad')
    expect(session?.nodes).toHaveLength(1)
    expect(session?.nodes[0].title).toBe('Good')
    expect(session?.evidence).toEqual([])
  })

  it('keeps the resume-done flag across reloads', () => {
    saveSession(makeSession({ resumeDone: true }))
    expect(getSession('s1')?.resumeDone).toBe(true)
  })

  it('makes a long topic title end at a word boundary, not mid-word', () => {
    const longMessage =
      'Teach me how to make a monthly budget. I am a complete beginner and want to save for an apartment without cutting words.'
    const title = makeSessionTitle(longMessage)
    expect(title.length).toBeLessThanOrEqual(81)
    expect(title.endsWith('…')).toBe(true)
    const lastWord = title.slice(0, -1).split(' ').pop() ?? ''
    expect(lastWord).toMatch(/^[A-Za-z]+$/)

    const shortTitle = makeSessionTitle('  Teach me budgeting  ')
    expect(shortTitle).toBe('Teach me budgeting')
    expect(makeSessionTitle('   ')).toBe('New learning chat')
  })

  it('repairs an old 70-character title that was cut mid-word', () => {
    const full = 'Teach me how to make a monthly budget. I am a complete beginner and want to save for an apartment.'
    const oldCut = full.slice(0, 70)
    expect(oldCut.endsWith('wa')).toBe(true)
    window.localStorage.setItem(
      'everyday-teacher:sessions',
      JSON.stringify([
        {
          id: 'old-title',
          title: oldCut,
          createdAt: 1,
          updatedAt: 1,
          messages: [{ role: 'user', content: full }],
          nodes: [],
          evidence: [],
          task: null,
          cards: [],
          mastered: false,
        },
      ])
    )
    const repaired = getSession('old-title')?.title ?? ''
    expect(repaired.endsWith('wa')).toBe(false)
    expect(repaired.endsWith('…')).toBe(true)
    expect(repaired).toContain('beginner')
  })

  it('marks a return due from the day after the last answer and keeps flow state', () => {
    const answeredAt = new Date(2026, 11, 30, 10, 0).getTime()
    saveSession(
      makeSession({
        evidence: [
          {
            nodeId: 'n1',
            answer: 'Rent is fixed',
            reasoning: 'It repeats',
            confidence: 'Medium',
            date: answeredAt,
            result: 'Not yet',
          },
        ],
        flow: {
          kind: 'return',
          nodeId: 'n1',
          stage: 'explain',
          pastAnswer: 'Rent is fixed',
          startedAt: 5,
        },
      })
    )
    const session = getSession('s1')
    expect(session?.returnDueAt).toBe(nextReturnDueAt(answeredAt))
    expect(session?.flow?.kind).toBe('return')
    expect(session?.flow?.stage).toBe('explain')
  })

  it('deletes a session', () => {
    saveSession(makeSession())
    deleteSession('s1')
    expect(loadSessions()).toEqual([])
  })

  it('marks cards due for review and schedules them forward', () => {
    const card = { q: 'What is a budget?', a: 'A plan for money' }
    saveSession(makeSession({ cards: [card] }))
    expect(getDueCards(loadSessions())).toHaveLength(1)

    const state = recordReview(card, 'got')
    expect(Object.keys(state)).toHaveLength(1)
    expect(getDueCards(loadSessions())).toHaveLength(0)
  })

  it('brings "Again" cards back soon', () => {
    const card = { q: 'What is a budget?', a: 'A plan for money' }
    saveSession(makeSession({ cards: [card] }))
    const now = Date.now()
    const state = recordReview(card, 'again')
    const dueAt = state[cardKey(card)].dueAt
    expect(dueAt).toBeGreaterThan(now)
    expect(dueAt - now).toBeLessThanOrEqual(10 * 60 * 1000 + 1000)
    expect(getDueCards(loadSessions(), now + 11 * 60 * 1000)).toHaveLength(1)
  })

  it('drops review state and due cards when a session is deleted', () => {
    const card = { q: 'What is a budget?', a: 'A plan for money' }
    saveSession(makeSession({ id: 's1', cards: [card] }))
    recordReview(card, 'got')
    expect(Object.keys(loadReviewState())).toHaveLength(1)

    deleteSession('s1')
    expect(loadReviewState()).toEqual({})
    expect(getDueCards(loadSessions())).toHaveLength(0)
  })

  it('prunes orphan review state and keeps cards from live sessions', () => {
    const kept = { q: 'What is income?', a: 'Money you receive' }
    const orphan = { q: 'Old card?', a: 'From a deleted chat' }
    saveReviewState({
      [cardKey(kept)]: { box: 1, dueAt: Date.now() + 1000 },
      [cardKey(orphan)]: { box: 0, dueAt: Date.now() - 1000 },
    })
    saveSession(makeSession({ cards: [kept] }))
    const pruned = pruneReviewState(loadSessions())
    expect(Object.keys(pruned)).toEqual([cardKey(kept)])
  })

  it('keeps lesson meta on assistant turns', () => {
    saveSession(
      makeSession({
        messages: [
          { role: 'user', content: 'Hi' },
          {
            role: 'assistant',
            content: 'Hello',
            meta: { milestones: ['A'], completed: [], newCards: [{ q: 'Q', a: 'A' }] },
          },
        ],
      })
    )
    expect(getSession('s1')?.messages[1].meta?.milestones).toEqual(['A'])
  })
})
