import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { LearningChat } from '@/components/learning-chat'
import { saveAIConfig } from '@/lib/ai/client-config'
import { MODEL_REFUSED_MESSAGE } from '@/lib/ai/models'
import { collectOpenItems } from '@/lib/revision'
import { getSession, loadSessions, saveSession, type LearningSession } from '@/lib/sessions'

vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: any) => (
    <a href={typeof href === 'string' ? href : '#'} {...props}>
      {children}
    </a>
  ),
}))

function savedSession(overrides: Partial<LearningSession> = {}): LearningSession {
  return {
    id: 's1',
    title: 'Learn budgeting',
    createdAt: 1,
    updatedAt: 1,
    messages: [
      { role: 'user', content: 'Teach me budgeting' },
      {
        role: 'assistant',
        content: 'Start with this task.',
        meta: { milestones: ['Tell a real amount from a label'], phase: 'check', checkNode: 0 },
      },
    ],
    nodes: [
      {
        id: 'n1',
        title: 'Tell a real amount from a label',
        state: 'learning',
        retries: 0,
      },
    ],
    evidence: [],
    task: null,
    cards: [],
    mastered: false,
    resumeDone: false,
    ...overrides,
  }
}

describe('LearningChat reload and resume', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    window.localStorage.clear()
    window.history.replaceState(null, '', '/')
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    window.localStorage.clear()
    window.history.replaceState(null, '', '/')
  })

  it('shows the saved conversation on reload without calling the advisor', async () => {
    saveSession(savedSession())
    window.history.replaceState(null, '', '/?session=s1')

    const first = render(<LearningChat />)
    expect(await screen.findAllByText('Start with this task.')).not.toHaveLength(0)
    await new Promise((resolve) => setTimeout(resolve, 30))

    expect(fetchMock).not.toHaveBeenCalled()
    expect(screen.queryByText(/Teacher is thinking|Picking up|Working…/)).toBeNull()
    first.unmount()

    // Reload: unmount and mount again with the same saved session.
    render(<LearningChat />)
    expect(await screen.findAllByText('Start with this task.')).not.toHaveLength(0)
    await new Promise((resolve) => setTimeout(resolve, 30))

    expect(fetchMock).not.toHaveBeenCalled()
    expect(screen.queryByText(/Teacher is thinking|Picking up|Working…/)).toBeNull()
  })

  it('runs the welcome-back recap only on Continue and only once per session', async () => {
    saveSession(savedSession())
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content:
                'Welcome back. We tracked your spending. Next, list your fixed costs.\n\n<!--meta {"phase":"check","checkNode":0}-->',
            },
          },
        ],
      }),
    })
    window.history.replaceState(null, '', '/?session=s1&continue=1')

    const first = render(<LearningChat />)
    expect(await screen.findAllByText(/Welcome back/)).not.toHaveLength(0)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(getSession('s1')?.resumeDone).toBe(true)
    expect(window.location.search).toBe('?session=s1')
    first.unmount()

    // A reload after the recap shows history only.
    window.history.replaceState(null, '', '/?session=s1')
    const second = render(<LearningChat />)
    expect(await screen.findAllByText(/Welcome back/)).not.toHaveLength(0)
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    second.unmount()

    // Pressing Continue again for the same session does not recap twice.
    window.history.replaceState(null, '', '/?session=s1&continue=1')
    render(<LearningChat />)
    expect(await screen.findAllByText(/Welcome back/)).not.toHaveLength(0)
    await waitFor(() => expect(window.location.search).toBe('?session=s1'))
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('shows the spaced return prompt on a later-day Continue and updates evidence with the answer', async () => {
    const old = Date.now() - 2 * 24 * 60 * 60 * 1000
    const past = 'Rent and my phone bill are fixed costs.'
    saveSession(
      savedSession({
        messages: [
          { role: 'user', content: 'Teach me budgeting' },
          {
            role: 'assistant',
            content: 'Plan and task.',
            meta: { milestones: ['Tell fixed costs'], phase: 'check', checkNode: 0 },
          },
          { role: 'user', content: past },
          { role: 'user', content: 'They repeat every month.' },
          { role: 'user', content: 'Confidence: Medium' },
          {
            role: 'assistant',
            content: '**Result: Solid** Good.',
            meta: {
              phase: 'result',
              checkNode: 0,
              resultWord: 'Solid',
              nodes: [{ index: 0, state: 'mastered' }],
            },
          },
        ],
        nodes: [
          { id: 'n1', title: 'Tell fixed costs', state: 'mastered', lastResult: 'Solid', retries: 0 },
        ],
        evidence: [
          {
            nodeId: 'n1',
            nodeTitle: 'Tell fixed costs',
            answer: past,
            reasoning: 'They repeat every month.',
            confidence: 'Medium',
            date: old,
            result: 'Solid',
          },
        ],
        returnDueAt: Date.now() - 1000,
      })
    )
    window.history.replaceState(null, '', '/?session=s1&continue=1')
    fetchMock.mockImplementation(async (_url: string, init: any) => {
      const body = JSON.parse(String(init?.body ?? '{}'))
      expect(body.revisionCase).toMatchObject({ nodeIndex: 0, kind: 'return' })
      return {
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content:
                  'Fresh return case: Which cost is fixed?\n<!--meta {"phase":"check","checkNode":0}-->',
              },
            },
          ],
        }),
      }
    })

    render(<LearningChat />)
    expect(await screen.findAllByText(new RegExp(past.slice(0, 18)))).not.toHaveLength(0)
    // The prompt appears once, in the chat transcript. The hint panel only
    // holds the input hint and repeats nothing.
    expect(screen.getAllByText('What would you change, and why?')).toHaveLength(1)
    expect(screen.getAllByText('Spaced return')).toHaveLength(1)
    expect(screen.queryByText(/Answer in the chat: what would you change/i)).toBeNull()
    expect(screen.getAllByText('Type your answer in the chat below.')).toHaveLength(1)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(window.location.search).toBe('?session=s1')
    expect(getSession('s1')?.flow).toMatchObject({ kind: 'return', stage: 'explain' })

    fireEvent.change(screen.getByLabelText('What do you want to learn?'), {
      target: { value: 'I would add that groceries change each week, so they are variable.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    expect(await screen.findByText(/Fresh return case: Which cost is fixed\?/)).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const after = getSession('s1')
    expect(after?.flow).toMatchObject({ kind: 'return', stage: 'case' })
    expect(after?.evidence).toHaveLength(2)
    expect(after?.evidence[1].answer).toContain('groceries change each week')
    expect(after?.returnDueAt).toBeGreaterThan(Date.now())
  })

  it('keeps an open item until the learner explains it and then handles a fresh case', async () => {
    const old = Date.now() - 3 * 24 * 60 * 60 * 1000
    saveSession(
      savedSession({
        messages: [
          { role: 'user', content: 'Teach me budgeting' },
          {
            role: 'assistant',
            content: 'Plan and task.',
            meta: { milestones: ['Tell fixed costs'], phase: 'check', checkNode: 0 },
          },
          { role: 'user', content: 'Rent is a cost.' },
          { role: 'user', content: 'It is paid once.' },
          { role: 'user', content: 'Confidence: Medium' },
          {
            role: 'assistant',
            content: '**Result: Not yet** Look again at fixed costs.',
            meta: {
              phase: 'result',
              checkNode: 0,
              resultWord: 'Not yet',
              nodes: [{ index: 0, state: 'shaky' }],
            },
          },
        ],
        nodes: [
          { id: 'n1', title: 'Tell fixed costs', state: 'shaky', lastResult: 'Not yet', retries: 1 },
        ],
        evidence: [
          {
            nodeId: 'n1',
            nodeTitle: 'Tell fixed costs',
            answer: 'Rent is a cost.',
            reasoning: 'It is paid once.',
            confidence: 'Medium',
            date: old,
            result: 'Not yet',
          },
        ],
        returnDueAt: Date.now() + 24 * 60 * 60 * 1000,
      })
    )
    expect(collectOpenItems(loadSessions())).toHaveLength(1)
    window.history.replaceState(null, '', '/?session=s1&revise=0')

    fetchMock.mockImplementation(async (_url: string, init: any) => {
      const body = JSON.parse(String(init?.body ?? '{}'))
      const reply = (content: string) => ({
        ok: true,
        json: async () => ({ choices: [{ message: { content } }] }),
      })
      if (body.revisionCase) {
        expect(body.revisionCase).toMatchObject({ nodeIndex: 0, kind: 'revision' })
        return reply(
          'Fresh case: Is rent a fixed or variable cost?\n<!--meta {"phase":"check","checkNode":0}-->'
        )
      }
      if (body.checkResult) {
        return reply(
          '**Result: Solid** You explained it and handled the fresh case.\n<!--meta {"phase":"result","checkNode":0,"resultWord":"Solid","nodes":[{"index":0,"state":"mastered"}]}-->'
        )
      }
      return reply('Thanks.\n<!--meta {"phase":"checking","checkNode":0}-->')
    })

    render(<LearningChat />)
    expect(await screen.findAllByText(/Let's revise/)).not.toHaveLength(0)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(window.location.search).toBe('?session=s1')

    const input = () => screen.getByLabelText('What do you want to learn?') as HTMLTextAreaElement

    // Step 1: explain in their own words. The item must stay open.
    fireEvent.change(input(), {
      target: { value: 'A fixed cost stays the same each month, like rent.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByText(/Fresh case: Is rent a fixed or variable cost\?/)).toBeTruthy()
    expect(getSession('s1')?.flow?.stage).toBe('case')
    expect(collectOpenItems(loadSessions())).toHaveLength(1)

    // Step 2: handle the fresh case: answer, reasoning, confidence.
    fireEvent.change(input(), {
      target: { value: 'Rent is a fixed cost because it repeats every month.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(input().placeholder).toBe('Explain your reasoning...'))
    fireEvent.change(input(), {
      target: { value: 'Because the same amount is due each month.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(input().disabled).toBe(true))
    fireEvent.click(screen.getByRole('button', { name: 'Medium' }))

    await waitFor(() => expect(getSession('s1')?.nodes[0].lastResult).toBe('Solid'))
    expect(getSession('s1')?.nodes[0].state).toBe('mastered')
    expect(getSession('s1')?.flow).toBeNull()
    expect(collectOpenItems(loadSessions())).toEqual([])
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('shows the refused-model line in the chat and keeps the typed message', async () => {
    saveAIConfig({
      apiKey: 'sk-test',
      baseUrl: 'https://www.freeai.com/api/v1',
      model: 'auto/reasoning:free',
    })
    fetchMock.mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ error: MODEL_REFUSED_MESSAGE, code: 'MODEL_REFUSED' }),
    })

    render(<LearningChat />)
    await screen.findByText('Try asking')
    const input = screen.getByLabelText('What do you want to learn?') as HTMLTextAreaElement
    fireEvent.change(input, { target: { value: 'Teach me how to make a budget' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe(MODEL_REFUSED_MESSAGE)
    )
    expect(screen.getAllByText(MODEL_REFUSED_MESSAGE)).toHaveLength(1)
    expect(input.value).toBe('Teach me how to make a budget')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(getSession('s1')).toBeNull()
  })

  it('builds a path from material, edits the outline, and starts a normal topic', async () => {
    saveAIConfig({
      apiKey: 'sk-test',
      baseUrl: 'https://www.freeai.com/api/v1',
      model: 'auto/coding:free',
    })
    const pathMeta =
      '<!--meta {"phase":"teach","pathPlan":{"title":"Budget Basics","nodes":[' +
      '{"title":"List income","goal":"Know what comes in.","task":"Write your monthly income."},' +
      '{"title":"List fixed costs","goal":"Spot fixed costs.","task":"Name two fixed costs."},' +
      '{"title":"List variable costs","goal":"Spot variable costs.","task":"Name two variable costs."},' +
      '{"title":"Find the gap","goal":"Compare in and out.","task":"Subtract costs from income."}' +
      ']},"nodes":[],"mastered":false}-->'
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: pathMeta } }] }),
    })

    render(<LearningChat />)
    fireEvent.click(screen.getByRole('button', { name: 'Build a path from my material' }))

    fireEvent.change(screen.getByLabelText('Source name (optional)'), { target: { value: 'Notes' } })
    fireEvent.change(screen.getByLabelText('Paste text'), {
      target: {
        value:
          'Income is money in. Fixed costs stay the same. Variable costs change. The gap is what is left.',
      },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add pasted text' }))
    expect((screen.getByRole('checkbox', { name: /Notes/ }) as HTMLInputElement).checked).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Build path' }))
    expect(await screen.findByText('Check your path outline')).toBeTruthy()
    expect(screen.getByText('Budget Basics')).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body ?? '{}'))
    expect(body.pathBuild).toBe(true)
    expect(body.sources).toHaveLength(1)

    const titleInputs = () => screen.getAllByLabelText(/^Node \d+ title$/) as HTMLInputElement[]

    // Rename node 1, move node 2 up, drop node 4.
    fireEvent.change(titleInputs()[0], { target: { value: 'List all income' } })
    fireEvent.click(screen.getByRole('button', { name: 'Move node 2 up' }))
    fireEvent.click(screen.getByRole('button', { name: 'Drop node 4' }))
    expect(titleInputs().map((i) => i.value)).toEqual([
      'List fixed costs',
      'List all income',
      'List variable costs',
    ])

    fireEvent.click(screen.getByRole('button', { name: 'Start this path' }))
    await waitFor(() => expect(loadSessions()).toHaveLength(1))
    const session = loadSessions()[0]
    expect(session.title).toBe('Budget Basics')
    expect(session.nodes.map((n) => n.title)).toEqual([
      'List fixed costs',
      'List all income',
      'List variable costs',
    ])
    expect(session.nodes[0].state).toBe('learning')
    expect(session.sources?.map((s) => s.name)).toEqual(['Notes'])
    expect(session.messages[0].meta).toMatchObject({ phase: 'check', checkNode: 0 })
    expect(session.messages[0].content).toContain('Name two fixed costs.')
    expect(screen.queryByText('Check your path outline')).toBeNull()
  })

  it('leaves everything as it was when the path outline is cancelled', () => {
    saveAIConfig({
      apiKey: 'sk-test',
      baseUrl: 'https://www.freeai.com/api/v1',
      model: 'auto/coding:free',
    })
    render(<LearningChat />)
    fireEvent.click(screen.getByRole('button', { name: 'Build a path from my material' }))
    fireEvent.change(screen.getByLabelText('Paste text'), {
      target: { value: 'Some source text for a path.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add pasted text' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog', { name: 'Build a path from my material' })).toBeNull()
    expect(loadSessions()).toHaveLength(0)
    expect(screen.queryByText('Pasted notes')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
