import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { LearningChat } from '@/components/learning-chat'
import { getSession, saveSession, type LearningSession } from '@/lib/sessions'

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
})
