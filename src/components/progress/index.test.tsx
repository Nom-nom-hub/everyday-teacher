import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { ProgressDashboard } from '@/components/progress'
import { saveSession, type LearningSession } from '@/lib/sessions'

vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: any) => (
    <a href={typeof href === 'string' ? href : '#'} {...props}>
      {children}
    </a>
  ),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/progress',
}))

function makeSession(overrides: Partial<LearningSession> = {}): LearningSession {
  return {
    id: 's1',
    title: 'Money basics',
    createdAt: 1,
    updatedAt: 1,
    messages: [{ role: 'user', content: 'Teach me money basics' }],
    nodes: [],
    evidence: [],
    task: null,
    cards: [],
    mastered: false,
    resumeDone: false,
    ...overrides,
  }
}

describe('Progress: Last 7 days', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  afterEach(() => {
    cleanup()
    window.localStorage.clear()
  })

  it('shows the empty week line and no zeros grid when there is no activity', async () => {
    render(<ProgressDashboard />)
    expect(await screen.findByText('No activity in the last 7 days')).toBeTruthy()
    expect(screen.queryByText('Answers given')).toBeNull()
    expect(screen.queryByText('Days you did something')).toBeNull()
  })

  it('shows plain counts when there is activity in the week', async () => {
    const now = Date.now()
    saveSession(
      makeSession({
        updatedAt: now,
        evidence: [
          {
            nodeId: 'n1',
            answer: 'a',
            reasoning: 'r',
            confidence: 'High',
            date: now,
            result: 'Solid',
          },
        ],
      })
    )
    render(<ProgressDashboard />)
    expect(await screen.findByText('Answers given')).toBeTruthy()
    expect(screen.getByText('Days you did something')).toBeTruthy()
    expect(screen.queryByText('No activity in the last 7 days')).toBeNull()
  })
})
