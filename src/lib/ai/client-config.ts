// Browser-side AI settings. The user's own FreeAI API key is stored only in
// this browser (localStorage) and sent to the local server per request.
// It is never saved on disk and never sent to any third party except FreeAI.

import { DEFAULT_MODEL_ID, LEGACY_MODEL_ID } from "./models"

export interface AIConfig {
  apiKey: string
  baseUrl: string
  model: string
}

export type LearnerLevel = "beginner" | "intermediate" | "advanced"
export type LearnerStyle = "concise" | "balanced" | "detailed"

export interface LearnerProfile {
  level: LearnerLevel
  style: LearnerStyle
  goal: string
  // Browser read-aloud of teacher replies. Off until the learner turns it on.
  readAloud: boolean
}

export const DEFAULT_AI_CONFIG: AIConfig = {
  apiKey: "",
  baseUrl: "https://www.freeai.com/api/v1",
  model: DEFAULT_MODEL_ID,
}

export const DEFAULT_LEARNER_PROFILE: LearnerProfile = {
  level: "beginner",
  style: "balanced",
  goal: "",
  readAloud: false,
}

const STORAGE_KEY = "everyday-teacher:ai-config"
const PROFILE_KEY = "everyday-teacher:learner-profile"

export function loadAIConfig(): AIConfig {
  if (typeof window === "undefined") return { ...DEFAULT_AI_CONFIG }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULT_AI_CONFIG }
    const parsed = JSON.parse(raw)
    const storedModel = typeof parsed.model === "string" ? parsed.model.trim() : ""
    return {
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
      baseUrl: typeof parsed.baseUrl === "string" && parsed.baseUrl ? parsed.baseUrl : DEFAULT_AI_CONFIG.baseUrl,
      // The old default was refused by the provider. Move it to the new
      // default; keep any other saved choice so the user can see it.
      model:
        storedModel && storedModel !== LEGACY_MODEL_ID ? storedModel : DEFAULT_AI_CONFIG.model,
    }
  } catch {
    return { ...DEFAULT_AI_CONFIG }
  }
}

export function saveAIConfig(config: AIConfig): void {
  if (typeof window === "undefined") return
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config))
}

export function clearAIConfig(): void {
  if (typeof window === "undefined") return
  window.localStorage.removeItem(STORAGE_KEY)
}

export function hasAIKey(): boolean {
  return Boolean(loadAIConfig().apiKey)
}

export function loadLearnerProfile(): LearnerProfile {
  if (typeof window === "undefined") return { ...DEFAULT_LEARNER_PROFILE }
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY)
    if (!raw) return { ...DEFAULT_LEARNER_PROFILE }
    const parsed = JSON.parse(raw)
    return {
      level: ["beginner", "intermediate", "advanced"].includes(parsed.level)
        ? parsed.level
        : DEFAULT_LEARNER_PROFILE.level,
      style: ["concise", "balanced", "detailed"].includes(parsed.style)
        ? parsed.style
        : DEFAULT_LEARNER_PROFILE.style,
      goal: typeof parsed.goal === "string" ? parsed.goal : "",
      readAloud: parsed.readAloud === true,
    }
  } catch {
    return { ...DEFAULT_LEARNER_PROFILE }
  }
}

export function saveLearnerProfile(profile: LearnerProfile): void {
  if (typeof window === "undefined") return
  window.localStorage.setItem(PROFILE_KEY, JSON.stringify(profile))
}
