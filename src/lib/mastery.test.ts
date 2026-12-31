import { describe, it, expect } from 'vitest'
import {
  RESULT_WORDS,
  appendEvidence,
  attachEvidenceResult,
  buildCheckSubmission,
  buildMasteryPayload,
  createNodes,
  deriveState,
  emptyLessonState,
  getCheckProgress,
  getNextMoveOptions,
  mergeMeta,
  type EvidenceRecord,
  type LessonState,
} from '@/lib/mastery'
import { splitTeacherReply } from '@/lib/learning-meta'
import type { ChatTurn } from '@/lib/sessions'

function stateWithPlan(titles: string[]): LessonState {
  return mergeMeta(emptyLessonState(), { milestones: titles, phase: 'teach' })
}

describe('mastery map', () => {
  it('creates one node per milestone and never recreates or renames them', () => {
    const state = stateWithPlan(['Tell a real amount from a label', 'Sort costs into fixed and variable'])
    expect(state.nodes.map((n) => n.title)).toEqual([
      'Tell a real amount from a label',
      'Sort costs into fixed and variable',
    ])
    expect(state.nodes.map((n) => n.id)).toEqual(['n1', 'n2'])
    expect(state.nodes[0].state).toBe('learning')

    const later = mergeMeta(state, {
      milestones: ['New name one', 'New name two'],
      phase: 'teach',
    })
    expect(later.nodes.map((n) => n.title)).toEqual(state.nodes.map((n) => n.title))
    expect(later.nodes.map((n) => n.id)).toEqual(['n1', 'n2'])
  })

  it('caps the plan at 8 nodes and skips empty titles', () => {
    const nodes = createNodes(['', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'])
    expect(nodes).toHaveLength(8)
    expect(nodes.map((n) => n.title)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'])
  })

  it('never moves a node state backwards', () => {
    let state = stateWithPlan(['Node one', 'Node two'])

    // A non-solid result makes the node shaky.
    state = mergeMeta(state, {
      phase: 'result',
      checkNode: 0,
      resultWord: 'Not yet',
      nodes: [{ index: 0, state: 'shaky' }],
    })
    expect(state.nodes[0].state).toBe('shaky')
    expect(state.nodes[0].retries).toBe(1)

    // Trying to send it back to learning does nothing.
    state = mergeMeta(state, { phase: 'teach', nodes: [{ index: 0, state: 'learning' }] })
    expect(state.nodes[0].state).toBe('shaky')

    // Trying to send it to not_started does nothing.
    state = mergeMeta(state, { phase: 'teach', nodes: [{ index: 0, state: 'not_started' }] })
    expect(state.nodes[0].state).toBe('shaky')

    // A solid result moves it to mastered.
    state = mergeMeta(state, {
      phase: 'result',
      checkNode: 0,
      resultWord: 'Solid',
      nodes: [{ index: 0, state: 'mastered' }],
    })
    expect(state.nodes[0].state).toBe('mastered')
    expect(state.nodes[0].retries).toBe(1)

    // A later shaky or learning update cannot take mastery away.
    state = mergeMeta(state, { phase: 'result', checkNode: 0, resultWord: 'A mix-up' })
    expect(state.nodes[0].state).toBe('mastered')
    state = mergeMeta(state, { phase: 'teach', nodes: [{ index: 0, state: 'learning' }] })
    expect(state.nodes[0].state).toBe('mastered')
  })

  it('marks the first open node as learning and readies the milestone when all are solid', () => {
    let state = stateWithPlan(['One', 'Two'])
    expect(state.nodes[1].state).toBe('not_started')
    state = mergeMeta(state, { phase: 'result', checkNode: 0, resultWord: 'Solid' })
    expect(state.nodes[0].state).toBe('mastered')
    expect(state.nodes[1].state).toBe('learning')
    state = mergeMeta(state, { phase: 'result', checkNode: 1, resultWord: 'Solid' })
    expect(state.nodes[1].state).toBe('mastered')
    // All nodes mastered readies the milestone; only a passed defense marks the topic mastered.
    expect(state.mastered).toBe(false)
  })

  it('counts retries on non-solid results and hides try_again after two tries', () => {
    let state = stateWithPlan(['One', 'Two'])
    state = mergeMeta(state, { phase: 'result', checkNode: 0, resultWord: 'Not yet' })
    expect(state.nodes[0].retries).toBe(1)
    state = mergeMeta(state, { phase: 'result', checkNode: 0, resultWord: 'A mix-up' })
    expect(state.nodes[0].retries).toBe(2)
    const { moves } = getNextMoveOptions(state)
    expect(moves.some((m) => m.id === 'try_again')).toBe(false)
  })
})

describe('result words', () => {
  it('accepts only the five plain words', () => {
    expect(RESULT_WORDS).toEqual(['Solid', 'Nearly there', 'Not yet', 'Not sure', 'A mix-up'])
    for (const word of RESULT_WORDS) {
      const { meta } = splitTeacherReply(`Result\n<!--meta {"phase":"result","resultWord":"${word}"}-->`)
      expect(meta.resultWord).toBe(word)
    }
    for (const bad of ['Great', 'Correct', '85%', 'Pass', '']) {
      const { meta } = splitTeacherReply(`Result\n<!--meta {"phase":"result","resultWord":"${bad}"}-->`)
      expect(meta.resultWord).toBeUndefined()
    }
  })

  it('ignores an invalid result word when merging state', () => {
    let state = stateWithPlan(['One'])
    const result = splitTeacherReply('x\n<!--meta {"phase":"result","checkNode":0,"resultWord":"Perfect"}-->')
    state = mergeMeta(state, result.meta)
    expect(state.nodes[0].state).toBe('learning')
    expect(state.nodes[0].lastResult).toBeUndefined()
    expect(state.resultWord).toBeNull()
  })

  it('recommends next_node for Solid and drops try_again', () => {
    let state = stateWithPlan(['One', 'Two'])
    state = mergeMeta(state, {
      phase: 'result',
      checkNode: 0,
      resultWord: 'Solid',
      nextMoves: ['try_again', 'next_node'],
      recommendedMove: 'next_node',
      recommendedReason: 'You can do this now.',
    })
    const { moves, recommendedReason } = getNextMoveOptions(state)
    expect(moves.map((m) => m.id)).toEqual(['next_node'])
    expect(moves[0].recommended).toBe(true)
    expect(recommendedReason).toBe('You can do this now.')
  })
})

describe('evidence check', () => {
  const taskTurn: ChatTurn = {
    role: 'assistant',
    content: 'What is 2 + 2?',
    meta: { phase: 'check', checkNode: 0 },
  }

  it('cannot be submitted without an answer, reasoning, and a valid confidence', () => {
    // Task only.
    expect(getCheckProgress([taskTurn]).stage).toBe('answer')
    expect(buildCheckSubmission([taskTurn], 'High')).toBeNull()

    // Answer only, no reasoning.
    const withAnswer: ChatTurn[] = [taskTurn, { role: 'user', content: '4' }]
    expect(getCheckProgress(withAnswer).stage).toBe('reasoning')
    expect(buildCheckSubmission(withAnswer, 'High')).toBeNull()

    // Answer and reasoning, no confidence.
    const answered: ChatTurn[] = [...withAnswer, { role: 'user', content: 'Because two plus two is four' }]
    expect(getCheckProgress(answered).stage).toBe('confidence')
    expect(getCheckProgress(answered).canSubmit).toBe(true)
    expect(buildCheckSubmission(answered, undefined)).toBeNull()
    expect(buildCheckSubmission(answered, '')).toBeNull()
    expect(buildCheckSubmission(answered, 'Very sure')).toBeNull()

    // Valid confidence makes the submission.
    const submission = buildCheckSubmission(answered, 'Not sure')
    expect(submission).not.toBeNull()
    expect(submission?.confidence).toBe('Not sure')
    expect(submission?.answer).toBe('4')
    expect(submission?.reasoning).toBe('Because two plus two is four')

    // After the confidence turn is added, the check is no longer open.
    const withConfidence: ChatTurn[] = [...answered, { role: 'user', content: 'Confidence: Not sure' }]
    expect(getCheckProgress(withConfidence).open).toBe(false)
    expect(getCheckProgress(withConfidence).submitted).toBe(true)
  })

  it('stays open after neutral acknowledgements and closes after a result', () => {
    let turns: ChatTurn[] = [
      taskTurn,
      { role: 'user', content: '4' },
      { role: 'assistant', content: 'Thanks. Now tell me your reasoning.', meta: { phase: 'checking', checkNode: 0 } },
      { role: 'user', content: 'Two plus two makes four.' },
      { role: 'assistant', content: 'Thanks. Pick your confidence.', meta: { phase: 'checking', checkNode: 0 } },
    ]
    const progress = getCheckProgress(turns)
    expect(progress.open).toBe(true)
    expect(progress.stage).toBe('confidence')

    turns = [
      ...turns,
      { role: 'user', content: 'Confidence: Medium' },
      { role: 'assistant', content: '**Result: Solid** ...', meta: { phase: 'result', checkNode: 0, resultWord: 'Solid' } },
    ]
    expect(getCheckProgress(turns).open).toBe(false)
  })

  it('ignores a leftover quick check on a checking or result reply', () => {
    const lessonTurn: ChatTurn = {
      role: 'assistant',
      content: 'Lesson',
      meta: {
        phase: 'check',
        checkNode: 0,
        quickCheck: { question: '1 + 1?', options: ['1', '2'], answer: 1, feedback: 'Two.' },
        quickCheckChoice: 1,
      },
    }
    const turns: ChatTurn[] = [
      lessonTurn,
      { role: 'user', content: '2' },
      {
        role: 'assistant',
        content: 'Now explain your reasoning.',
        meta: {
          phase: 'checking',
          checkNode: 0,
          quickCheck: { question: '1 + 1?', options: ['1', '2'], answer: 1, feedback: 'Two.' },
        },
      },
      { role: 'user', content: 'One plus one is two.' },
    ]
    expect(getCheckProgress(turns).stage).toBe('confidence')
    const withResult: ChatTurn[] = [
      ...turns,
      { role: 'user', content: 'Confidence: High' },
      {
        role: 'assistant',
        content: '**Result: Solid**',
        meta: {
          phase: 'result',
          checkNode: 0,
          resultWord: 'Solid',
          quickCheck: { question: '1 + 1?', options: ['1', '2'], answer: 1, feedback: 'Two.' },
        },
      },
    ]
    expect(getCheckProgress(withResult).open).toBe(false)
  })
})

describe('Regenerate keeps the first answer', () => {
  it('keeps the evidence when the result reply is replaced', () => {
    const turns: ChatTurn[] = [
      { role: 'user', content: 'Teach me adding' },
      {
        role: 'assistant',
        content: 'Plan and task...',
        meta: { milestones: ['Add small numbers'], phase: 'check', checkNode: 0 },
      },
      { role: 'user', content: '4' },
      { role: 'user', content: 'I counted up from two' },
    ]
    let evidence: EvidenceRecord[] = appendEvidence([], {
      nodeId: 'n1',
      nodeTitle: 'Add small numbers',
      answer: '4',
      reasoning: 'I counted up from two',
      confidence: 'High',
      date: 1700000000000,
    })
    const firstResult: ChatTurn = {
      role: 'assistant',
      content: '**Result: Not yet** ...',
      meta: { phase: 'result', checkNode: 0, resultWord: 'Not yet', nodes: [{ index: 0, state: 'shaky' }] },
    }
    const afterFirst = [...turns, { role: 'user' as const, content: 'Confidence: High' }, firstResult]
    evidence = attachEvidenceResult(evidence, 'n1', 'Not yet')
    expect(evidence[0].result).toBe('Not yet')

    // Regenerate: drop the last assistant reply and add a new one.
    const history = afterFirst.slice(0, -1)
    const baseState = deriveState(history)
    expect(baseState.nodes[0].state).toBe('learning')
    expect(baseState.nodes[0].retries).toBe(0)

    const secondResult: ChatTurn = {
      role: 'assistant',
      content: '**Result: Solid** ...',
      meta: { phase: 'result', checkNode: 0, resultWord: 'Solid', nodes: [{ index: 0, state: 'mastered' }] },
    }
    const rebuilt = deriveState([...history, secondResult])
    expect(rebuilt.nodes[0].state).toBe('mastered')
    expect(rebuilt.nodes[0].retries).toBe(0)

    evidence = attachEvidenceResult(evidence, 'n1', 'Solid')
    expect(evidence).toHaveLength(1)
    expect(evidence[0].answer).toBe('4')
    expect(evidence[0].reasoning).toBe('I counted up from two')
    expect(evidence[0].confidence).toBe('High')
    expect(evidence[0].date).toBe(1700000000000)
    expect(evidence[0].result).toBe('Solid')
  })
})

describe('mastery payload', () => {
  it('sends node states, last results, open items, and the current node', () => {
    let state = stateWithPlan(['One', 'Two'])
    state = mergeMeta(state, {
      phase: 'result',
      checkNode: 0,
      resultWord: 'Not yet',
      nodes: [{ index: 0, state: 'shaky', result: 'Not yet' }],
    })
    const payload = buildMasteryPayload(state)
    expect(payload.nodes).toHaveLength(2)
    expect(payload.nodes[0]).toMatchObject({
      index: 0,
      title: 'One',
      state: 'shaky',
      lastResult: 'Not yet',
      current: true,
    })
    expect(payload.openItems).toEqual([{ index: 0, title: 'One', lastResult: 'Not yet' }])
  })
})
