import { NextResponse } from 'next/server'
import {
  freeAIChatCompletion,
  teachingModes,
  type TeachingMode,
  type FreeAIChatMessage,
} from '@/lib/ai/freeai-client'

function readAiConfig(input: any) {
  return {
    apiKey: typeof input?.apiKey === 'string' && input.apiKey.trim() ? input.apiKey.trim() : undefined,
    baseUrl: typeof input?.baseUrl === 'string' && input.baseUrl.trim() ? input.baseUrl.trim() : undefined,
    model: typeof input?.model === 'string' && input.model.trim() ? input.model.trim() : undefined,
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const messages: FreeAIChatMessage[] = Array.isArray(body?.messages) ? body.messages : []
    const mode: TeachingMode = body?.teachingMode && body.teachingMode in teachingModes
      ? body.teachingMode
      : 'standard'

    if (messages.length === 0) {
      return NextResponse.json({ error: 'No messages provided' }, { status: 400 })
    }

    const response = await freeAIChatCompletion(messages, {
      teachingMode: mode,
      systemPromptOverride: typeof body?.systemPrompt === 'string' ? body.systemPrompt : undefined,
      temperature: typeof body?.temperature === 'number' ? body.temperature : undefined,
      ...readAiConfig(body?.aiConfig),
    })

    return NextResponse.json(response)
  } catch (error: any) {
    console.error('Chat API error:', error?.message)
    return NextResponse.json(
      { error: error?.message || 'AI request failed' },
      { status: error?.message?.includes('API key') ? 400 : 500 }
    )
  }
}
