import { describe, it, expect, beforeEach } from 'vitest'
import {
  DEFAULT_AI_CONFIG,
  loadAIConfig,
  saveAIConfig,
} from '@/lib/ai/client-config'

const STORAGE_KEY = 'everyday-teacher:ai-config'

describe('AI settings', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('uses a free working model by default when only a key is stored', () => {
    expect(DEFAULT_AI_CONFIG.model).toBe('auto/coding:free')
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ apiKey: 'sk-test' }))

    const config = loadAIConfig()
    expect(config.apiKey).toBe('sk-test')
    expect(config.model).toBe('auto/coding:free')
    expect(config.baseUrl).toBe(DEFAULT_AI_CONFIG.baseUrl)
  })

  it('stores the chosen model with the rest of the settings', () => {
    saveAIConfig({
      apiKey: 'sk-test',
      baseUrl: 'https://www.freeai.com/api/v1',
      model: 'auto/reasoning:free',
    })

    expect(loadAIConfig()).toEqual({
      apiKey: 'sk-test',
      baseUrl: 'https://www.freeai.com/api/v1',
      model: 'auto/reasoning:free',
    })
  })

  it('moves the old refused default to the new default', () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        apiKey: 'sk-test',
        baseUrl: 'https://www.freeai.com/api/v1',
        model: 'gpt-3.5-turbo',
      })
    )

    expect(loadAIConfig().model).toBe('auto/coding:free')
  })
})
