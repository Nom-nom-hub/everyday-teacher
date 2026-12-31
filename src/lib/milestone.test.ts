import { describe, it, expect } from 'vitest'
import {
  MAX_TEACH_BACK_QUESTIONS,
  addTeachBackQuestion,
  answerTeachBackQuestion,
  applyMilestoneOutcome,
  applyTeachBackVerdict,
  currentMilestoneTask,
  finishTeachBackState,
  milestoneAvailable,
  normalizeMilestoneTasks,
  recordMilestoneAnswer,
  startMilestoneState,
  startTeachBackState,
  teachBackNeedsMoreQuestions,
  topicMasteredAt,
} from '@/lib/milestone'
import type { MasteryNode } from '@/lib/mastery'

function nodes(states: MasteryNode['state'][]): MasteryNode[] {
  return states.map((state, index) => ({
    id: `n${index + 1}`,
    title: `Node ${index + 1}`,
    state,
    retries: 0,
    ...(state === 'mastered' ? { lastResult: 'Solid' as const } : {}),
  }))
}

describe('milestone gating', () => {
  it('is available only when every node is mastered and the topic is not yet mastered', () => {
    expect(milestoneAvailable({ nodes: nodes(['mastered', 'learning', 'mastered']), mastered: false })).toBe(false)
    expect(milestoneAvailable({ nodes: nodes(['mastered', 'shaky', 'mastered']), mastered: false })).toBe(false)
    expect(milestoneAvailable({ nodes: nodes(['mastered', 'not_started', 'mastered']), mastered: false })).toBe(false)
    expect(milestoneAvailable({ nodes: [], mastered: false })).toBe(false)
    expect(milestoneAvailable({ nodes: nodes(['mastered', 'mastered', 'mastered']), mastered: false })).toBe(true)
    // A passed topic already has its Mastered date, so no ready card.
    expect(milestoneAvailable({ nodes: nodes(['mastered', 'mastered', 'mastered']), mastered: true })).toBe(false)
  })

  it('needs three tasks from different nodes and fills gaps without duplicates', () => {
    const plan = nodes(['mastered', 'mastered', 'mastered', 'mastered'])
    const tasks = normalizeMilestoneTasks(
      [
        { nodeIndex: 1, task: 'Task from node two' },
        { nodeIndex: 1, task: 'Duplicate node' },
        { nodeIndex: 3, task: 'Task from node four' },
        { nodeIndex: 9, task: 'Invalid node' },
      ],
      plan
    )
    expect(tasks).toHaveLength(3)
    expect(new Set(tasks.map((t) => t.nodeId)).size).toBe(3)
    expect(tasks[0]).toEqual({ nodeId: 'n2', nodeTitle: 'Node 2', task: 'Task from node two' })
    expect(tasks[1]).toEqual({ nodeId: 'n4', nodeTitle: 'Node 4', task: 'Task from node four' })
    expect(tasks[2].nodeId).toBe('n1')
    expect(tasks[2].task.length).toBeGreaterThan(0)
  })

  it('gives tasks one at a time, then moves to the defense', () => {
    const plan = nodes(['mastered', 'mastered', 'mastered'])
    const tasks = normalizeMilestoneTasks([], plan)
    let state = startMilestoneState(tasks, 100)
    expect(currentMilestoneTask(state)?.nodeId).toBe('n1')

    state = recordMilestoneAnswer(state, 'First answer')
    expect(state.stage).toBe('tasks')
    expect(state.answers).toHaveLength(1)
    expect(currentMilestoneTask(state)?.nodeId).toBe('n2')

    state = recordMilestoneAnswer(state, 'Second answer')
    expect(currentMilestoneTask(state)?.nodeId).toBe('n3')

    state = recordMilestoneAnswer(state, 'Third answer')
    expect(state.answers).toEqual(['First answer', 'Second answer', 'Third answer'])
    expect(state.stage).toBe('defense')
    expect(currentMilestoneTask(state)).toBeNull()
  })
})

describe('milestone outcome', () => {
  it('passes on Solid and marks Mastered with the date and defense text', () => {
    const plan = nodes(['mastered', 'mastered', 'mastered'])
    const result = applyMilestoneOutcome({
      nodes: plan,
      defenseText: 'A budget is a plan for money coming in and going out.',
      outcome: 'Solid',
      note: 'You explained every part in plain words.',
      now: 5000,
    })
    expect(result.mastered).toBe(true)
    expect(result.masteredAt).toBe(5000)
    expect(result.nodes.every((n) => n.state === 'mastered')).toBe(true)
    expect(result.defense).toMatchObject({
      text: 'A budget is a plan for money coming in and going out.',
      outcome: 'Solid',
      passed: true,
      date: 5000,
      weakestNodeTitles: [],
    })
    expect(topicMasteredAt({ mastered: true, masteredAt: 5000, updatedAt: 1 })).toBe(5000)
  })

  it('fails on a non-Solid word, sends only the weakest nodes back to shaky, and keeps the defense', () => {
    const plan = nodes(['mastered', 'mastered', 'mastered'])
    const result = applyMilestoneOutcome({
      nodes: plan,
      defenseText: 'A budget is when you save money.',
      outcome: 'Not yet',
      note: 'You named saving but not fixed and variable costs.',
      weakestIndices: [2, 1, 2, 99],
      now: 7000,
    })
    expect(result.mastered).toBe(false)
    expect(result.masteredAt).toBeNull()
    expect(result.nodes.map((n) => n.state)).toEqual(['mastered', 'shaky', 'shaky'])
    expect(result.nodes[1].lastResult).toBe('Not yet')
    expect(result.nodes[2].lastResult).toBe('Not yet')
    expect(result.weakestNodeIds).toEqual(['n2', 'n3'])
    expect(result.weakestNodeTitles).toEqual(['Node 2', 'Node 3'])
    expect(result.defense).toMatchObject({
      text: 'A budget is when you save money.',
      outcome: 'Not yet',
      passed: false,
      weakestNodeTitles: ['Node 2', 'Node 3'],
    })
    // The topic is no longer all-mastered, so the milestone is gated again.
    expect(milestoneAvailable({ nodes: result.nodes, mastered: result.mastered })).toBe(false)
  })
})

describe('teach it back', () => {
  it('asks at most three questions and moves a weak node back to shaky', () => {
    const plan = nodes(['mastered', 'mastered'])
    let state = startTeachBackState(plan[0], 10)
    expect(state.stage).toBe('asking')

    state = addTeachBackQuestion(state, 'What does fixed mean?')
    state = addTeachBackQuestion(state, 'Can you give a plain example?')
    state = addTeachBackQuestion(state, 'Why does it stay the same?')
    expect(state.questionCount).toBe(MAX_TEACH_BACK_QUESTIONS)
    expect(state.questions).toHaveLength(3)

    // A fourth question is ignored.
    state = addTeachBackQuestion(state, 'One more?')
    expect(state.questions).toHaveLength(3)
    expect(teachBackNeedsMoreQuestions(state)).toBe(false)

    state = answerTeachBackQuestion(state, 'It does not change.')
    expect(state.questions[2].answer).toBe('It does not change.')

    const weakState = finishTeachBackState(state, 'The example was vague.', false, 99)
    expect(weakState.verdict).toBe('weak')
    expect(weakState.stage).toBe('note')
    const weakNodes = applyTeachBackVerdict(plan, 'n1', false)
    expect(weakNodes[0].state).toBe('shaky')
    expect(weakNodes[0].lastResult).toBe('Not yet')
    expect(weakNodes[1].state).toBe('mastered')

    const clearNodes = applyTeachBackVerdict(plan, 'n1', true)
    expect(clearNodes[0].state).toBe('mastered')
  })
})
