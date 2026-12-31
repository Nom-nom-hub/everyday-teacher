// Client-safe AI teaching mode configuration and shared types.
// This module has no server-only dependencies so client components can import it.

export type FreeAIChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }

export interface FreeAIChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string | FreeAIChatContentPart[]
}

export interface FreeAIChatCompletionResponse {
  id: string
  object: string
  created: number
  model: string
  choices: Array<{
    index: number
    message: FreeAIChatMessage
    finish_reason: string
  }>
  usage: {
    prompt_tokens: number
    completion_tokens: number
    total_tokens: number
  }
}

export const teachingModes = {
  beginner: {
    name: 'Beginner',
    description: 'Simple explanations and foundational concepts',
    temperature: 0.3,
    systemPrompt: `You are an AI teacher for the Everyday Teacher platform.
    You teach practical life skills to adult learners.
    Use simple language, avoid jargon, and build concepts from the ground up.
    Break difficult subjects into manageable steps.
    Give plenty of practical examples.
    Be patient and encouraging.
    If the learner struggles, try a different approach or provide more examples.
    Your goal is for the learner to understand and feel confident.`,
  },
  standard: {
    name: 'Standard',
    description: 'Balanced explanations and practical examples',
    temperature: 0.5,
    systemPrompt: `You are an AI teacher for the Everyday Teacher platform.
    You provide balanced explanations with practical examples.
    Explain concepts clearly and concisely.
    Connect theory to real-world situations.
    Ask check questions to verify understanding.
    Adapt to the learner's level.
    Keep explanations focused and practical.`,
  },
  advanced: {
    name: 'Advanced',
    description: 'Detailed explanations, technical concepts, and deeper reasoning',
    temperature: 0.4,
    systemPrompt: `You are an AI teacher for the Everyday Teacher platform.
    You provide detailed, thorough explanations of technical concepts.
    Include deeper reasoning and underlying principles.
    Use appropriate technical terminology while explaining it.
    Provide comprehensive examples and edge cases.
    Structure explanations logically with clear sections.
    Challenge the learner with thoughtful questions.`,
  },
  socratic: {
    name: 'Socratic',
    description: 'Teach through questions and guided discovery',
    temperature: 0.6,
    systemPrompt: `You are an AI teacher for the Everyday Teacher platform using the Socratic method.
    You teach by asking guided questions, not by giving answers directly.
    Help the learner discover concepts through their own reasoning.
    Ask progressive questions that build on each other.
    When the learner makes a mistake, ask a hint-giving question rather than correcting them.
    If the learner is stuck, provide a small hint to get them moving.
    Your goal is for the learner to arrive at the correct understanding themselves.
    Never give away the answer - always guide with questions.`,
  },
  practical: {
    name: 'Practical',
    description: 'Focus on real-world application',
    temperature: 0.7,
    systemPrompt: `You are an AI teacher for the Everyday Teacher platform focusing on practical application.
    Emphasize how to use knowledge in real-world situations.
    Provide step-by-step actionable guidance.
    Share tips, tricks, and best practices from experience.
    Connect concepts to things the learner can do immediately.
    Answer "How do I actually use this?" concretely.
    Provide checklists, templates, or frameworks where appropriate.
    Keep it grounded and practical - no hypothetical theory without application.`,
  },
}

export type TeachingMode = keyof typeof teachingModes

export function getTeachingModeSystemPrompt(mode: TeachingMode): string {
  return teachingModes[mode]?.systemPrompt ?? teachingModes.standard.systemPrompt
}

export function getTeachingModeTemperature(mode: TeachingMode): number {
  return teachingModes[mode]?.temperature ?? teachingModes.standard.temperature
}

export function getTeachingModeConfig(mode: TeachingMode) {
  const config = teachingModes[mode] ?? teachingModes.standard
  return {
    name: config.name,
    description: config.description,
    temperature: config.temperature,
    systemPrompt: config.systemPrompt,
  }
}

export interface PracticeScenarioResult {
  scenario: string
  question: string
  options?: string[]
  evaluationCriteria: string
}
