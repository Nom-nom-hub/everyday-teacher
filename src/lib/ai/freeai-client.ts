/**
 * FreeAI API Client - OpenAI-compatible wrapper (server-side only).
 *
 * Self-hosted use: the API key normally comes from the user's browser settings
 * and is passed per request. FREEAI_API_KEY in the environment is an optional
 * fallback. Keys are never logged or stored on the server.
 */

import 'server-only'
import OpenAI from 'openai'
import {
  teachingModes,
  getTeachingModeSystemPrompt,
  getTeachingModeTemperature,
  getTeachingModeConfig,
  type FreeAIChatMessage,
  type FreeAIChatCompletionResponse,
  type PracticeScenarioResult,
  type TeachingMode,
} from './teaching-modes'
import { DEFAULT_MODEL_ID, MODEL_REFUSED_MESSAGE, isModelRefusal } from './models'

export { teachingModes, getTeachingModeSystemPrompt, getTeachingModeTemperature, getTeachingModeConfig }
export type { FreeAIChatMessage, FreeAIChatCompletionResponse, PracticeScenarioResult, TeachingMode }

const DEFAULT_BASE_URL = 'https://www.freeai.com/api/v1'
const DEFAULT_MODEL = DEFAULT_MODEL_ID

export interface FreeAIRequestConfig {
  apiKey?: string
  baseUrl?: string
  model?: string
}

const clientCache = new Map<string, OpenAI>()

function getClient(config: FreeAIRequestConfig = {}): OpenAI {
  const apiKey = config.apiKey || process.env.FREEAI_API_KEY
  if (!apiKey) {
    throw new Error('No FreeAI API key configured. Add your key in Settings.')
  }
  const baseURL = config.baseUrl || process.env.FREEAI_BASE_URL || DEFAULT_BASE_URL
  const cacheKey = `${apiKey}|${baseURL}`
  const cached = clientCache.get(cacheKey)
  if (cached) return cached
  const created = new OpenAI({ apiKey, baseURL })
  clientCache.set(cacheKey, created)
  return created
}

// Fast models still spend time on hidden reasoning tokens before any visible
// text. Turn that off unless the learner picked the reasoning model.
function reasoningControl(model: string): Record<string, unknown> {
  if (/reasoning/i.test(model)) return {}
  return { reasoning: { enabled: false }, reasoning_effort: 'none' }
}

export interface Exercise {
  id: number
  lessonId: number
  question: string
  type: string
  evaluationCriteria?: string
  correctAnswer?: string
  options?: string[]
}

// Send a chat completion request to FreeAI
export async function freeAIChatCompletion(
  messages: FreeAIChatMessage[],
  options: {
    model?: string
    temperature?: number
    maxTokens?: number
    teachingMode?: TeachingMode
    systemPromptOverride?: string
  } & FreeAIRequestConfig = {}
): Promise<FreeAIChatCompletionResponse> {
  const mode = options.teachingMode || 'standard'
  const model = options.model || process.env.FREEAI_MODEL || DEFAULT_MODEL
  const temperature =
    options.temperature !== undefined
      ? options.temperature
      : getTeachingModeTemperature(mode)

  const fullMessages: FreeAIChatMessage[] = [
    {
      role: 'system',
      content: options.systemPromptOverride || getTeachingModeSystemPrompt(mode),
    },
    ...messages,
  ]

  try {
    const response = await getClient(options).chat.completions.create({
      model,
      messages: fullMessages,
      temperature,
      max_tokens: options.maxTokens,
      stream: false,
      ...reasoningControl(model),
    } as any)

    const completion = response as any

    return {
      id: completion?.id || '',
      object: completion?.object || '',
      created: completion?.created || Date.now(),
      model: completion?.model || model,
      choices:
        completion?.choices?.map((c: any) => ({
          index: c.index,
          message: {
            role: c.message?.role || 'assistant',
            content: c.message?.content || '',
          },
          finish_reason: c.finish_reason || 'stop',
        })) || [],
      usage: completion?.usage || {
        prompt_tokens: 0,
        completion_tokens: 0,
        total_tokens: 0,
      },
    }
  } catch (error: any) {
    const rawMessage = error?.message || 'Unknown error'
    console.error('FreeAI API error:', rawMessage)
    if (error?.code === 'model_not_free' || isModelRefusal(String(rawMessage))) {
      const refusal = new Error(MODEL_REFUSED_MESSAGE) as Error & { code?: string }
      refusal.code = 'MODEL_REFUSED'
      throw refusal
    }
    throw new Error(`FreeAI API request failed: ${rawMessage}`)
  }
}

// Stream a chat completion from FreeAI. Yields small text deltas.
export async function* freeAIStreamChatCompletion(
  messages: FreeAIChatMessage[],
  options: {
    model?: string
    temperature?: number
    maxTokens?: number
    teachingMode?: TeachingMode
    systemPromptOverride?: string
  } & FreeAIRequestConfig = {}
): AsyncGenerator<string> {
  const mode = options.teachingMode || 'standard'
  const model = options.model || process.env.FREEAI_MODEL || DEFAULT_MODEL
  const temperature =
    options.temperature !== undefined
      ? options.temperature
      : getTeachingModeTemperature(mode)

  const fullMessages: FreeAIChatMessage[] = [
    {
      role: 'system',
      content: options.systemPromptOverride || getTeachingModeSystemPrompt(mode),
    },
    ...messages,
  ]

  try {
    const stream = await getClient(options).chat.completions.create({
      model,
      messages: fullMessages,
      temperature,
      max_tokens: options.maxTokens,
      stream: true,
      ...reasoningControl(model),
    } as any)

    for await (const chunk of stream as any) {
      const delta = chunk?.choices?.[0]?.delta?.content
      if (typeof delta === 'string' && delta) {
        // Yield visible text at once. Never wait for reasoning to finish.
        yield delta
      } else if (Array.isArray(delta)) {
        for (const part of delta) {
          if (part && part.type === 'text' && typeof part.text === 'string' && part.text) {
            yield part.text
          }
        }
      }
    }
  } catch (error: any) {
    const rawMessage = error?.message || 'Unknown error'
    console.error('FreeAI API stream error:', rawMessage)
    if (error?.code === 'model_not_free' || isModelRefusal(String(rawMessage))) {
      const refusal = new Error(MODEL_REFUSED_MESSAGE) as Error & { code?: string }
      refusal.code = 'MODEL_REFUSED'
      throw refusal
    }
    throw new Error(`FreeAI API request failed: ${rawMessage}`)
  }
}

// Evaluate an exercise answer using AI
export async function evaluateExerciseAnswer(
  exercise: Exercise,
  userAnswer: any,
  teachingMode: TeachingMode = 'standard',
  config: FreeAIRequestConfig = {}
): Promise<{
  score: number
  feedback: string
  passed: boolean
  misconceptions?: string[]
}> {
  const userMessage = `Evaluate the learner's answer to this exercise.

Exercise: ${exercise.question}
Exercise Type: ${exercise.type}
Evaluation Criteria: ${exercise.evaluationCriteria || 'Not specified'}

Learner's answer: ${JSON.stringify(userAnswer)}

Provide a score from 0-1, determine if they passed, and give specific feedback.
If there are misconceptions, list them.
Format as JSON: { score: number, feedback: string, passed: boolean, misconceptions?: string[] }`

  const response = await freeAIChatCompletion(
    [{ role: 'user', content: userMessage }],
    { teachingMode, ...config }
  )

  const rawContent = response.choices[0]?.message.content
  const content = typeof rawContent === 'string' ? rawContent : ''
  if (!content) {
    throw new Error('No response from FreeAI')
  }

  try {
    const parsed = JSON.parse(content)
    return {
      score: typeof parsed.score === 'number' ? parsed.score : 0,
      feedback: parsed.feedback || 'No feedback provided',
      passed: parsed.passed || false,
      misconceptions: parsed.misconceptions,
    }
  } catch {
    return {
      score: 0.5,
      feedback: content || 'No feedback provided',
      passed: false,
      misconceptions: [],
    }
  }
}

// Generate a practice scenario using AI
export async function generatePracticeScenario(
  lessonTitle: string,
  lessonContent: string,
  teachingMode: TeachingMode = 'standard',
  config: FreeAIRequestConfig = {}
): Promise<PracticeScenarioResult> {
  const userMessage = `Generate a practice scenario for this lesson.

Lesson: ${lessonTitle}
Content: ${lessonContent}

Create an engaging, realistic scenario that tests the learner's understanding.
The scenario should be practical and require applying the lesson concepts.

Format as JSON with:
- scenario: the scenario text
- question: the question to ask the learner
- options: array of multiple choice options (or null for non-multiple-choice)
- evaluation_criteria: how to evaluate the answer`

  const response = await freeAIChatCompletion(
    [{ role: 'user', content: userMessage }],
    { teachingMode, ...config }
  )

  const rawContent = response.choices[0]?.message.content
  const content = typeof rawContent === 'string' ? rawContent : ''
  if (!content) {
    throw new Error('No response from FreeAI')
  }

  try {
    const parsed = JSON.parse(content)
    return {
      scenario: parsed.scenario || 'Scenario generation failed',
      question: parsed.question || 'Question generation failed',
      options: parsed.options,
      evaluationCriteria: parsed.evaluation_criteria || 'Standard evaluation',
    }
  } catch {
    return {
      scenario: content,
      question: 'Practice scenario',
      evaluationCriteria: 'Standard evaluation',
    }
  }
}

// Validate that FreeAI is accessible
export async function verifyFreeAIConnection(config: FreeAIRequestConfig = {}): Promise<{
  success: boolean
  model: string
  responseTime: number
}> {
  const startTime = Date.now()
  try {
    const response = await freeAIChatCompletion(
      [{ role: 'user', content: 'Hello' }],
      { maxTokens: 5, teachingMode: 'standard', ...config }
    )
    return {
      success: true,
      model: response.model,
      responseTime: Date.now() - startTime,
    }
  } catch {
    return {
      success: false,
      model: config.model || process.env.FREEAI_MODEL || DEFAULT_MODEL,
      responseTime: Date.now() - startTime,
    }
  }
}
