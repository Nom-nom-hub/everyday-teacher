import { describe, it, expect, beforeEach } from 'vitest'
import {
  buildBackup,
  parseBackup,
  serializeBackup,
  planImport,
  applyImport,
  backupFileName,
  BACKUP_APP,
  BACKUP_VERSION,
} from '@/lib/backup'
import {
  loadSessions,
  loadReviewState,
  saveSession,
  saveReviewState,
  writeLearningState,
  cardKey,
  type LearningSession,
} from '@/lib/sessions'

function makeSession(overrides: Partial<LearningSession> = {}): LearningSession {
  return {
    id: 's1',
    title: 'Budgeting',
    createdAt: 100,
    updatedAt: 500,
    messages: [
      { role: 'user', content: 'Teach me budgeting' },
      { role: 'assistant', content: 'Start here.', meta: { milestones: ['Fixed costs'], phase: 'teach' } },
    ],
    nodes: [],
    evidence: [],
    task: null,
    cards: [],
    mastered: false,
    resumeDone: false,
    ...overrides,
  }
}

function fullSession(overrides: Partial<LearningSession> = {}): LearningSession {
  return makeSession({
    id: 's1',
    title: 'Budgeting',
    nodes: [
      { id: 'n1', title: 'Fixed costs', state: 'mastered', lastResult: 'Solid', retries: 0 },
      { id: 'n2', title: 'Variable costs', state: 'shaky', lastResult: 'Not yet', retries: 1 },
      { id: 'n3', title: 'Savings target', state: 'learning', retries: 0 },
    ],
    evidence: [
      {
        nodeId: 'n1',
        nodeTitle: 'Fixed costs',
        answer: 'Rent stays the same.',
        reasoning: 'Same amount each month.',
        confidence: 'High',
        date: 200,
        result: 'Solid',
      },
      {
        nodeId: 'n2',
        answer: 'Gas changes.',
        reasoning: 'I buy more some weeks.',
        confidence: 'Medium',
        date: 300,
        result: 'Not yet',
      },
    ],
    cards: [{ q: 'Is rent fixed?', a: 'Yes, fixed.' }],
    sources: [{ id: 'src1', name: 'notes.txt', text: 'Rent is $1200.', addedAt: 150 }],
    mastered: false,
    resumeDone: true,
    ...overrides,
  })
}

describe('learning backup', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('round-trips topics, mastery state, evidence, cards, sources, and review state', () => {
    const session = fullSession()
    const reviewState = { [cardKey(session.cards[0])]: { box: 2, dueAt: 999 } }

    const backup = buildBackup([session], reviewState, 1000)
    expect(backup.app).toBe(BACKUP_APP)
    expect(backup.version).toBe(BACKUP_VERSION)
    expect(backup.exportedAt).toBe(1000)
    expect(backupFileName(new Date(2026, 11, 31, 12).getTime())).toBe(
      'everyday-teacher-backup-2026-12-31.json'
    )

    const text = serializeBackup(backup)
    expect(text).not.toContain('apiKey')

    const parsed = parseBackup(text)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) throw new Error('backup should parse')

    const other = makeSession({ id: 's2', title: 'Saving' })
    const plan = planImport([other], parsed.backup)
    expect(plan.add).toEqual([{ id: 's1', title: 'Budgeting' }])
    expect(plan.replace).toEqual([])
    expect(plan.topicCount).toBe(1)

    const imported = applyImport([other], {}, parsed.backup)
    expect(imported.sessions.map((s) => s.id).sort()).toEqual(['s1', 's2'])
    const restored = imported.sessions.find((s) => s.id === 's1')!
    expect(restored.nodes.map((n) => [n.title, n.state, n.lastResult])).toEqual([
      ['Fixed costs', 'mastered', 'Solid'],
      ['Variable costs', 'shaky', 'Not yet'],
      ['Savings target', 'learning', undefined],
    ])
    expect(restored.evidence.map((e) => e.answer)).toEqual([
      'Rent stays the same.',
      'Gas changes.',
    ])
    expect(restored.cards).toEqual(session.cards)
    expect(restored.sources).toEqual(session.sources)
    expect(imported.reviewState[cardKey(session.cards[0])]).toEqual({ box: 2, dueAt: 999 })
  })

  it('restores data after the browser is cleared', () => {
    const session = fullSession()
    const reviewState = { [cardKey(session.cards[0])]: { box: 2, dueAt: 999 } }
    saveSession(session)
    saveReviewState(reviewState)

    const exported = serializeBackup(buildBackup(loadSessions(), loadReviewState(), 1000))
    window.localStorage.clear()
    expect(loadSessions()).toEqual([])

    const parsed = parseBackup(exported)
    if (!parsed.ok) throw new Error('backup should parse')
    const next = applyImport(loadSessions(), loadReviewState(), parsed.backup)
    writeLearningState(next.sessions, next.reviewState)

    const restored = loadSessions()
    expect(restored).toHaveLength(1)
    expect(restored[0].title).toBe('Budgeting')
    expect(restored[0].nodes[0].state).toBe('mastered')
    expect(restored[0].evidence[1].answer).toBe('Gas changes.')
    expect(restored[0].cards).toEqual(session.cards)
    expect(restored[0].sources?.[0].name).toBe('notes.txt')
    expect(loadReviewState()[cardKey(session.cards[0])]).toEqual({ box: 2, dueAt: 999 })
  })

  it('shows adds and replaces, and leaves topics outside the file alone', () => {
    const session = fullSession()
    const other = makeSession({ id: 's2', title: 'Saving' })
    const updated = { ...session, title: 'Budgeting updated', updatedAt: 700 }
    const fresh = makeSession({ id: 's3', title: 'New topic', updatedAt: 800 })
    const backup = buildBackup([updated, fresh], {})

    const plan = planImport([session, other], backup)
    expect(plan.replace).toEqual([{ id: 's1', title: 'Budgeting updated' }])
    expect(plan.add).toEqual([{ id: 's3', title: 'New topic' }])

    const applied = applyImport([session, other], {}, backup)
    expect(applied.sessions.find((s) => s.id === 's1')?.title).toBe('Budgeting updated')
    expect(applied.sessions.find((s) => s.id === 's2')?.title).toBe('Saving')
    expect(applied.sessions.find((s) => s.id === 's3')?.title).toBe('New topic')
  })

  it('leaves saved data intact when a file is corrupt', () => {
    const session = fullSession()
    const reviewState = { [cardKey(session.cards[0])]: { box: 2, dueAt: 999 } }
    saveSession(session)
    saveReviewState(reviewState)

    const beforeSessions = JSON.stringify(loadSessions())
    const beforeReview = JSON.stringify(loadReviewState())
    const damagedNode = {
      ...session,
      id: 'bad-node',
      nodes: [{ id: 'n1', title: 'Broken', state: 'bogus', retries: 0 }],
    }
    const damagedEvidence = {
      ...session,
      id: 'bad-evidence',
      evidence: [{ nodeId: 'n1', answer: 'a', reasoning: 'r', confidence: 'Very high', date: 1 }],
    }
    const brokenFiles = [
      '',
      '{not json',
      '[]',
      JSON.stringify({ app: 'other-app', version: 1, sessions: [] }),
      JSON.stringify({ app: BACKUP_APP, version: 99, sessions: [] }),
      JSON.stringify({ app: BACKUP_APP, version: BACKUP_VERSION }),
      JSON.stringify({ app: BACKUP_APP, version: BACKUP_VERSION, sessions: [{ id: 'bad' }] }),
      JSON.stringify({ app: BACKUP_APP, version: BACKUP_VERSION, sessions: [damagedNode] }),
      JSON.stringify({ app: BACKUP_APP, version: BACKUP_VERSION, sessions: [damagedEvidence] }),
      JSON.stringify({ app: BACKUP_APP, version: BACKUP_VERSION, sessions: [session, { ...session }] }),
      JSON.stringify({
        app: BACKUP_APP,
        version: BACKUP_VERSION,
        sessions: [],
        reviewState: { bad: { box: 'x', dueAt: 1 } },
      }),
    ]

    for (const text of brokenFiles) {
      const parsed = parseBackup(text)
      expect(parsed.ok).toBe(false)
      if (!parsed.ok) expect(parsed.error.length).toBeGreaterThan(0)
      expect(JSON.stringify(loadSessions())).toBe(beforeSessions)
      expect(JSON.stringify(loadReviewState())).toBe(beforeReview)
    }
  })

  it('keeps milestone mastery dates and defense records in backups', () => {
    const session = fullSession({
      mastered: true,
      masteredAt: 5000,
      defenses: [
        {
          text: 'A budget is a plan for money in and out.',
          outcome: 'Solid',
          note: 'Clear and complete.',
          passed: true,
          date: 5000,
          weakestNodeTitles: [],
        },
      ],
    })
    const parsed = parseBackup(serializeBackup(buildBackup([session], {}, 5000)))
    if (!parsed.ok) throw new Error('backup should parse')
    const restored = parsed.backup.sessions[0]
    expect(restored.mastered).toBe(true)
    expect(restored.masteredAt).toBe(5000)
    expect(restored.defenses?.[0]).toMatchObject({
      text: 'A budget is a plan for money in and out.',
      outcome: 'Solid',
      passed: true,
      date: 5000,
    })
  })
})
