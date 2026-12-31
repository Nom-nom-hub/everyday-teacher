// Shared model choices. The free routes are the only models we offer by
// default, so a fresh free key works without any extra setup.

export interface AIModelOption {
  id: string
  name: string
  hint: string
}

export const DEFAULT_MODEL_ID = "auto/chat:free"
export const LEGACY_MODEL_ID = "gpt-3.5-turbo"

export const AI_MODELS: AIModelOption[] = [
  {
    id: "auto/chat:free",
    name: "Fast replies",
    hint: "Default. Quickest answers for lessons and chat.",
  },
  {
    id: "auto/coding:free",
    name: "Balanced",
    hint: "Good for most learning chats.",
  },
  {
    id: "auto/reasoning:free",
    name: "Deeper thinking",
    hint: "More thought for harder questions.",
  },
]

export const MODEL_REFUSED_MESSAGE =
  "That model is not on your key. Pick another one in Settings."

export function isKnownModel(id: string): boolean {
  return AI_MODELS.some((model) => model.id === id)
}

export function modelName(id: string): string {
  return AI_MODELS.find((model) => model.id === id)?.name ?? "Saved model"
}

// Provider wording varies, but these point to the chosen model being refused
// rather than a bad key, a network drop, or a temporary server error.
export function isModelRefusal(message: string): boolean {
  const text = message || ""
  if (text.includes(MODEL_REFUSED_MESSAGE)) return true
  return /model_not_free|not on the free list|not on your key|not on this key|model[^.]{0,120}(not found|not available|does not exist|doesn't exist|unknown|invalid|unsupported|not supported|not allowed|not permitted|unavailable)/i.test(
    text
  )
}
