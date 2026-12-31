import { describe, it, expect } from 'vitest'
import { splitTeacherReply } from '@/lib/learning-meta'

describe('splitTeacherReply', () => {
  it('removes the hidden meta comment and returns lesson state', () => {
    const raw =
      'Here is the lesson.\n\n<!--meta {"milestones":["Income","Fixed costs"],"completed":[0],"practiceTask":"List your costs.","flashcards":[{"q":"What is income?","a":"Money you receive"}],"mastered":false}-->'
    const { text, meta } = splitTeacherReply(raw)
    expect(text).toBe('Here is the lesson.')
    expect(meta.milestones).toEqual(['Income', 'Fixed costs'])
    expect(meta.completed).toEqual([0])
    expect(meta.practiceTask).toBe('List your costs.')
    expect(meta.newCards).toHaveLength(1)
    expect(meta.mastered).toBe(false)
  })

  it('parses the newer mastery fields', () => {
    const raw =
      '**Result: Solid**\n\nNice work.\n\n<!--meta {"nodes":[{"index":0,"state":"mastered","result":"Solid"}],"phase":"result","checkNode":0,"resultWord":"Solid","nextMoves":["next_node"],"recommendedMove":"next_node","recommendedReason":"You are ready."}-->'
    const { text, meta } = splitTeacherReply(raw)
    expect(text).toBe('**Result: Solid**\n\nNice work.')
    expect(meta.nodes).toEqual([{ index: 0, state: 'mastered', result: 'Solid' }])
    expect(meta.phase).toBe('result')
    expect(meta.checkNode).toBe(0)
    expect(meta.resultWord).toBe('Solid')
    expect(meta.nextMoves).toEqual(['next_node'])
    expect(meta.recommendedMove).toBe('next_node')
    expect(meta.recommendedReason).toBe('You are ready.')
  })

  it('returns plain text when no meta block exists', () => {
    const { text, meta } = splitTeacherReply('Just teaching.')
    expect(text).toBe('Just teaching.')
    expect(meta).toEqual({})
  })

  it('ignores broken meta JSON without throwing', () => {
    const { text, meta } = splitTeacherReply('Hello\n<!--meta {broken}-->')
    expect(text).toBe('Hello')
    expect(meta).toEqual({})
  })

  it('drops a cut-off meta block and keeps the text before it', () => {
    const { text, meta } = splitTeacherReply(
      'Here is the task.\n\n<!--meta {"phase":"check","checkNode":0,"nodes":[{"index":0'
    )
    expect(text).toBe('Here is the task.')
    expect(meta).toEqual({})
  })

  it('ignores invalid field values and unknown fields', () => {
    const raw =
      'Ok\n<!--meta {"phase":"dance","resultWord":"Excellent","checkNode":-2,"nextMoves":["next_node","fly_away"],"recommendedMove":"fly_away","nodes":[{"index":0,"state":"great"},{"index":1,"state":"shaky"}],"unknown":123}-->'
    const { text, meta } = splitTeacherReply(raw)
    expect(text).toBe('Ok')
    expect(meta.phase).toBeUndefined()
    expect(meta.resultWord).toBeUndefined()
    expect(meta.checkNode).toBeUndefined()
    expect(meta.nextMoves).toEqual(['next_node'])
    expect(meta.recommendedMove).toBeUndefined()
    expect(meta.nodes).toEqual([{ index: 1, state: 'shaky' }])
  })

  it('keeps the valid block when one block is malformed and another is good', () => {
    const raw =
      'Hi\n<!--meta not json-->text\n<!--meta {"phase":"check","checkNode":1}-->'
    const { text, meta } = splitTeacherReply(raw)
    expect(text).toBe('Hi\ntext')
    expect(meta.phase).toBe('check')
    expect(meta.checkNode).toBe(1)
  })

  it('recovers the result from the first line when the meta block is missing', () => {
    const { text, meta } = splitTeacherReply('**Result: Not yet**\n\nYou almost had it.')
    expect(text).toBe('**Result: Not yet**\n\nYou almost had it.')
    expect(meta.resultWord).toBe('Not yet')
    expect(meta.phase).toBe('result')
  })

  it('does not invent a result for normal teaching text', () => {
    const { meta } = splitTeacherReply('A result can be good or bad.\n\n**Result: Great**')
    expect(meta.resultWord).toBeUndefined()
    expect(meta.phase).toBeUndefined()
  })

  it('parses a hidden block even when the model drops the word meta', () => {
    const { text, meta } = splitTeacherReply(
      'Hi\n<!--{"phase":"check","checkNode":1,"nodes":[{"index":1,"state":"learning"}]}-->'
    )
    expect(text).toBe('Hi')
    expect(meta.phase).toBe('check')
    expect(meta.checkNode).toBe(1)
    expect(meta.nodes).toEqual([{ index: 1, state: 'learning' }])
  })

  it('strips an unknown HTML comment from the visible text', () => {
    const { text, meta } = splitTeacherReply('Hello\n<!-- just a note -->\nWorld')
    expect(text).toBe('Hello\n\nWorld')
    expect(meta).toEqual({})
  })

  it('handles a meta block wrapped in a code fence', () => {
    const raw = 'Hi\n<!--meta ```json\n{"phase":"teach"}\n```-->'
    const { text, meta } = splitTeacherReply(raw)
    expect(text).toBe('Hi')
    expect(meta.phase).toBe('teach')
  })

  it('parses milestone tasks, weakest nodes, and teach-back verdicts', () => {
    const prep = splitTeacherReply(
      '<!--meta {"phase":"teach","milestoneTasks":[{"nodeIndex":0,"task":"Task one"},{"nodeIndex":2,"task":"Task three"}]}-->'
    )
    expect(prep.text).toBe('')
    expect(prep.meta.milestoneTasks).toEqual([
      { nodeIndex: 0, task: 'Task one' },
      { nodeIndex: 2, task: 'Task three' },
    ])

    const defense = splitTeacherReply(
      '**Result: Not yet**\n\nSome gap.\n<!--meta {"phase":"result","resultWord":"Not yet","weakestNodes":[2,2,-1,"x"]}-->'
    )
    expect(defense.meta.resultWord).toBe('Not yet')
    expect(defense.meta.weakestNodes).toEqual([2])

    const teachBack = splitTeacherReply(
      'Clear enough.\n<!--meta {"phase":"teach","teachBackClear":false}-->'
    )
    expect(teachBack.meta.teachBackClear).toBe(false)
  })
})
