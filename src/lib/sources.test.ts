import { describe, it, expect, beforeEach } from 'vitest'
import {
  MAX_REQUEST_SOURCE_CHARS,
  MAX_REQUEST_TOTAL_CHARS,
  MAX_SOURCES,
  MAX_SOURCE_CHARS,
  addSourceToList,
  buildSourcesPayload,
  isSupportedSourceFile,
  makeSourceDoc,
  normalizeSources,
  removeSourceFromList,
  sourceFileKind,
} from '@/lib/sources'
import { getSession, saveSession, type LearningSession } from '@/lib/sessions'

function makeSession(overrides: Partial<LearningSession> = {}): LearningSession {
  return {
    id: 's1',
    title: 'Budgeting',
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

describe('learner sources', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('normalizes pasted or file text and rejects empty sources', () => {
    const doc = makeSourceDoc({
      id: 'src-1',
      name: '  notes.md  ',
      text: '  Fixed costs stay the same.\r\n\r\n\r\n\r\nRent is fixed.  ',
      addedAt: 100,
    })
    expect(doc).toEqual({
      id: 'src-1',
      name: 'notes.md',
      text: 'Fixed costs stay the same.\n\nRent is fixed.',
      addedAt: 100,
    })
    expect(makeSourceDoc({ text: '   \n  ' })).toBeNull()
    const unnamed = makeSourceDoc({ text: 'Pasted idea', addedAt: 5 })
    expect(unnamed?.name).toBe('Pasted notes')
  })

  it('caps stored text length and keeps the first sources up to the limit', () => {
    const long = makeSourceDoc({ text: 'a'.repeat(MAX_SOURCE_CHARS + 500) })
    expect(long?.text.length).toBe(MAX_SOURCE_CHARS)

    const many = Array.from({ length: MAX_SOURCES + 2 }, (_, index) =>
      makeSourceDoc({ id: `src-${index}`, name: `note-${index}.txt`, text: `text ${index}` })
    ).filter((doc): doc is NonNullable<typeof doc> => doc !== null)
    expect(normalizeSources(many)).toHaveLength(MAX_SOURCES)
    expect(normalizeSources([{ name: 'bad' }, null, 'nope', many[0]])).toEqual([many[0]])
  })

  it('accepts only .md, .txt, and .pdf files', () => {
    expect(sourceFileKind('notes.md')).toBe('md')
    expect(sourceFileKind('NOTES.TXT')).toBe('txt')
    expect(sourceFileKind('handout.pdf')).toBe('pdf')
    expect(isSupportedSourceFile('handout.pdf')).toBe(true)
    expect(isSupportedSourceFile('slides.pptx')).toBe(false)
    expect(isSupportedSourceFile('no-extension')).toBe(false)
  })

  it('adds and removes a source list without losing the rest', () => {
    const first = makeSourceDoc({ id: 'a', name: 'a.md', text: 'Alpha' })!
    const second = makeSourceDoc({ id: 'b', name: 'b.txt', text: 'Beta' })!
    let list = addSourceToList([], first)
    list = addSourceToList(list, second)
    expect(list.map((source) => source.id)).toEqual(['a', 'b'])
    expect(removeSourceFromList(list, 'a').map((source) => source.name)).toEqual(['b.txt'])
  })

  it('keeps sources in this browser with the session across save and load', () => {
    const doc = makeSourceDoc({
      id: 'src-budget',
      name: 'budget-notes.md',
      text: 'Rent is a fixed cost. Groceries are variable.',
      addedAt: 50,
    })!
    saveSession(makeSession({ sources: [doc] }))
    expect(getSession('s1')?.sources).toEqual([doc])

    saveSession(makeSession({ sources: [] }))
    expect(getSession('s1')?.sources).toEqual([])
  })

  it('trims source text to fit before sending it with a request', () => {
    const sources = [
      makeSourceDoc({ id: 'a', name: 'big.md', text: 'x'.repeat(8000) })!,
      makeSourceDoc({ id: 'b', name: 'second.txt', text: 'y'.repeat(8000) })!,
      makeSourceDoc({ id: 'c', name: 'third.txt', text: 'z'.repeat(8000) })!,
    ]
    const payload = buildSourcesPayload(sources)
    expect(payload[0].name).toBe('big.md')
    expect(payload[0].text.length).toBeLessThanOrEqual(MAX_REQUEST_SOURCE_CHARS)
    const total = payload.reduce((sum, source) => sum + source.text.length, 0)
    expect(total).toBeLessThanOrEqual(MAX_REQUEST_TOTAL_CHARS)
    expect(payload.length).toBeGreaterThanOrEqual(2)
    expect(payload[payload.length - 1].text.length).toBeGreaterThan(0)
  })
})
