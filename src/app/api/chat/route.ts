import { NextResponse } from 'next/server'
import {
  freeAIChatCompletion,
  teachingModes,
  type TeachingMode,
  type FreeAIChatMessage,
} from '@/lib/ai/freeai-client'
import { MODEL_REFUSED_MESSAGE, isModelRefusal } from '@/lib/ai/models'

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
    const rawMessage = error?.message || 'AI request failed'
    console.error('Chat API error:', rawMessage)
    if (error?.code === 'MODEL_REFUSED' || error?.code === 'model_not_free' || isModelRefusal(rawMessage)) {
      return NextResponse.json({ error: MODEL_REFUSED_MESSAGE, code: 'MODEL_REFUSED' }, { status: 400 })
    }
    return NextResponse.json(
      { error: rawMessage },
      { status: rawMessage.includes('API key') ? 400 : 500 }
    )
  }
}
