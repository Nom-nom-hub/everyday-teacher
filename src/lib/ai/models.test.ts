import { describe, it, expect } from 'vitest'
import {
  AI_MODELS,
  DEFAULT_MODEL_ID,
  MODEL_REFUSED_MESSAGE,
  isKnownModel,
  isModelRefusal,
  modelName,
} from '@/lib/ai/models'

describe('model choices', () => {
  it('offers plain names with a working free default', () => {
    expect(DEFAULT_MODEL_ID).toBe('auto/chat:free')
    expect(AI_MODELS[0]).toMatchObject({ id: 'auto/chat:free', name: 'Fast replies' })
    expect(AI_MODELS.map((model) => model.name)).toEqual(['Fast replies', 'Balanced', 'Deeper thinking'])
    expect(isKnownModel(DEFAULT_MODEL_ID)).toBe(true)
    expect(isKnownModel('gpt-3.5-turbo')).toBe(false)
    expect(modelName(DEFAULT_MODEL_ID)).toBe('Fast replies')
  })

  it('recognises provider model refusals but not other failures', () => {
    expect(
      isModelRefusal('400 gpt-3.5-turbo is not on the free list. Use auto/coding:free.')
    ).toBe(true)
    expect(isModelRefusal('model_not_free')).toBe(true)
    expect(isModelRefusal('The model does not exist')).toBe(true)
    expect(isModelRefusal('Incorrect API key provided')).toBe(false)
    expect(isModelRefusal('Connection timed out')).toBe(false)
    expect(MODEL_REFUSED_MESSAGE).toBe(
      'That model is not on your key. Pick another one in Settings.'
    )
  })
})
