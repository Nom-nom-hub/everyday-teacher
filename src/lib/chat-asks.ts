// Small chat helpers: free-form asks inside a lesson, vague-answer ask-backs,
// and the two-ask limit before the teacher moves to a smaller step.

import type { ChatTurn } from "@/lib/sessions"

export const MAX_ASK_BACKS = 2

// A learner can ask a question or ask for help at any point in the lesson.
// This is intentionally simple and readable, not a classifier.
const ASK_PATTERNS = [
  /\?\s*$/,
  /^\s*(why|how|what|when|where|who|which|can|could|would|should|do|does|did|is|are|will|explain|tell|show|give|help)\b/i,
  /\b(another example|give me an example|give an example|example of|simpler|simplify|easier|plain words|show me|why|how|what about|what does|what is|explain again|say that again|confused|don'?t understand|do not understand|not sure why|meaning)\b/i,
]

export function isFreeFormAsk(text: string): boolean {
  const clean = text.replace(/\s+/g, " ").trim()
  if (!clean) return false
  return ASK_PATTERNS.some((pattern) => pattern.test(clean))
}

const VAGUE_WORDS =
  /^(idk|i don'?t know|dunno|no idea|not sure|guess|maybe|whatever|huh|skip|no|yes|ok|okay|nothing|nothing yet)[.!?]*$/i

export function isVagueAnswer(text: string): boolean {
  const clean = text.replace(/\s+/g, " ").trim()
  if (!clean) return true
  if (VAGUE_WORDS.test(clean)) return true
  // Punctuation or noise only.
  if (!/[a-z0-9]/i.test(clean)) return true
  if (/^(.)\1{3,}$/i.test(clean.replace(/\s+/g, ""))) return true
  // Off-topic filler: a pasted URL only.
  if (/^https?:\/\/\S+$/i.test(clean)) return true
  const words = clean.split(" ").filter(Boolean)
  if (words.length <= 2) return true
  if (words.length <= 4 && /\b(idk|guess|guessing|dunno|maybe|think|unsure)\b/i.test(clean)) {
    return true
  }
  return false
}

export type AskBackAction = "ask_back" | "smaller_step"

// Count ask-backs that are still in a row for this check. A real answer
// (a user turn that is not an aside) resets the count.
export function askBackCount(turns: ChatTurn[], nodeIndex: number): number {
  let count = 0
  for (let i = turns.length - 1; i >= 0; i--) {
    const turn = turns[i]
    if (turn.role === "user") {
      if (turn.meta?.aside) continue
      break
    }
    if (
      turn.role === "assistant" &&
      turn.meta?.askBack &&
      turn.meta.askBack.nodeIndex === nodeIndex
    ) {
      count++
      continue
    }
    if (turn.role === "assistant" && turn.meta?.aside) continue
    if (turn.role === "assistant" && turn.meta?.phase === "check") break
  }
  return count
}

export function nextAskBackAction(turns: ChatTurn[], nodeIndex: number): AskBackAction {
  return askBackCount(turns, nodeIndex) >= MAX_ASK_BACKS ? "smaller_step" : "ask_back"
}
