import { describe, it, expect } from 'vitest'
import {
  buildPathFirstTurn,
  canStartPath,
  dropPathNode,
  extractPathPlanFromRaw,
  movePathNode,
  planTitle,
  planToNodes,
  renamePathNode,
} from '@/lib/path-builder'
import { deriveState, type PathPlan } from '@/lib/mastery'

function makePlan(): PathPlan {
  return {
    title: 'Budget Basics',
    nodes: [
      { title: 'List income', goal: 'Know what comes in.', task: 'Write your monthly income.' },
      { title: 'List fixed costs', goal: 'Spot fixed costs.', task: 'Name two fixed costs.' },
      { title: 'List variable costs', goal: 'Spot variable costs.', task: 'Name two variable costs.' },
      { title: 'Find the gap', goal: 'Compare in and out.', task: 'Subtract costs from income.' },
    ],
  }
}

describe('path outline edits before start', () => {
  it('renames a node without touching the others', () => {
    const plan = renamePathNode(makePlan(), 1, 'List rent and bills')
    expect(plan.nodes.map((n) => n.title)).toEqual([
      'List income',
      'List rent and bills',
      'List variable costs',
      'Find the gap',
    ])
    expect(plan.nodes[1].goal).toBe('Spot fixed costs.')
  })

  it('drops a node and keeps the order of the rest', () => {
    const plan = dropPathNode(makePlan(), 2)
    expect(plan.nodes.map((n) => n.title)).toEqual(['List income', 'List fixed costs', 'Find the gap'])
  })

  it('moves a node up and down, and ignores moves past the ends', () => {
    const up = movePathNode(makePlan(), 2, -1)
    expect(up.nodes.map((n) => n.title)).toEqual([
      'List income',
      'List variable costs',
      'List fixed costs',
      'Find the gap',
    ])
    const down = movePathNode(up, 1, 1)
    expect(down.nodes.map((n) => n.title)).toEqual([
      'List income',
      'List fixed costs',
      'List variable costs',
      'Find the gap',
    ])
    expect(movePathNode(makePlan(), 0, -1).nodes.map((n) => n.title)).toEqual(
      makePlan().nodes.map((n) => n.title)
    )
    expect(movePathNode(makePlan(), 3, 1).nodes.map((n) => n.title)).toEqual(
      makePlan().nodes.map((n) => n.title)
    )
  })

  it('needs at least one node and a title on every node before start', () => {
    expect(canStartPath(makePlan())).toBe(true)
    expect(canStartPath(renamePathNode(makePlan(), 0, '   '))).toBe(false)
    const empty = makePlan()
    empty.nodes = []
    expect(canStartPath(empty)).toBe(false)
  })

  it('turns the edited outline into a normal topic start', () => {
    let plan = renamePathNode(makePlan(), 0, 'List all income')
    plan = movePathNode(plan, 1, -1)
    plan = dropPathNode(plan, 3)
    const nodes = planToNodes(plan)
    expect(nodes.map((n) => n.title)).toEqual(['List fixed costs', 'List all income', 'List variable costs'])
    expect(nodes.every((n) => n.state === 'not_started' && n.retries === 0)).toBe(true)

    const firstTurn = buildPathFirstTurn(plan)
    expect(firstTurn.role).toBe('assistant')
    expect(firstTurn.content).toContain('List fixed costs')
    expect(firstTurn.content).toContain('Name two fixed costs.')
    const state = deriveState([firstTurn])
    expect(state.nodes.map((n) => n.title)).toEqual(nodes.map((n) => n.title))
    expect(state.nodes[0].state).toBe('learning')
    expect(state.phase).toBe('check')
    expect(state.checkNode).toBe(0)
    expect(planTitle(makePlan())).toBe('Budget Basics')
    expect(planTitle({ ...makePlan(), title: '  ' })).toBe('My material')
  })

  it('reads a path plan from bare JSON when the model drops the comment wrapper', () => {
    const raw = JSON.stringify({
      phase: 'teach',
      pathPlan: {
        title: 'Budget Basics',
        nodes: [
          { title: 'List income', goal: 'Know what comes in.', task: 'Write your income.' },
          { title: 'List costs', goal: 'Spot costs.', task: 'Name two costs.' },
        ],
        thinNote: 'The material does not cover saving.',
      },
      nodes: [],
      mastered: false,
    })
    const plan = extractPathPlanFromRaw(raw)
    expect(plan?.title).toBe('Budget Basics')
    expect(plan?.nodes).toHaveLength(2)
    expect(plan?.thinNote).toBe('The material does not cover saving.')
    expect(extractPathPlanFromRaw('no plan here')).toBeNull()
  })
})
