// Short browser-only memory for the path advisor. It remembers saved goals,
// decisions the learner took, and notes about their situation. It never stores
// or invents progress: progress always comes from the learning record.

export interface AdvisorGoalSnapshot {
  sessionId: string
  title: string
  wording: string
  targetLevel: string
}

export interface AdvisorDecision {
  text: string
  date: number
}

export interface AdvisorMemory {
  goals: AdvisorGoalSnapshot[]
  decisions: AdvisorDecision[]
  situation: string[]
  updatedAt: number
}

export const ADVISOR_MEMORY_KEY = "everyday-teacher:advisor-memory"

function clean(value: unknown, max = 300): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : ""
}

export function emptyAdvisorMemory(): AdvisorMemory {
  return { goals: [], decisions: [], situation: [], updatedAt: 0 }
}

export function normalizeAdvisorMemory(input: any): AdvisorMemory {
  if (!input || typeof input !== "object") return emptyAdvisorMemory()
  const goals: AdvisorGoalSnapshot[] = Array.isArray(input.goals)
    ? input.goals
        .map((item: any) => ({
          sessionId: clean(item?.sessionId, 80),
          title: clean(item?.title, 160),
          wording: clean(item?.wording, 300),
          targetLevel: clean(item?.targetLevel, 40) || "advanced",
        }))
        .filter((item: AdvisorGoalSnapshot) => item.sessionId && item.title)
        .slice(0, 6)
    : []
  const decisions: AdvisorDecision[] = Array.isArray(input.decisions)
    ? input.decisions
        .map((item: any) => ({
          text: clean(typeof item === "string" ? item : item?.text, 220),
          date: typeof item?.date === "number" && Number.isFinite(item.date) ? item.date : 0,
        }))
        .filter((item: AdvisorDecision) => item.text)
        .slice(0, 8)
    : []
  const facts: string[] = Array.isArray(input.situation)
    ? input.situation.flatMap((item: any) => extractSituationFacts(clean(item, 400)))
    : []
  const byLowerCase = new Map<string, string>()
  for (const fact of facts) {
    if (!byLowerCase.has(fact.toLowerCase())) byLowerCase.set(fact.toLowerCase(), fact)
  }
  const situation: string[] = Array.from(byLowerCase.values()).slice(0, 6)
  return {
    goals,
    decisions,
    situation,
    updatedAt: typeof input.updatedAt === "number" && Number.isFinite(input.updatedAt) ? input.updatedAt : 0,
  }
}

export function loadAdvisorMemory(): AdvisorMemory {
  if (typeof window === "undefined") return emptyAdvisorMemory()
  try {
    const raw = window.localStorage.getItem(ADVISOR_MEMORY_KEY)
    if (!raw) return emptyAdvisorMemory()
    return normalizeAdvisorMemory(JSON.parse(raw))
  } catch {
    return emptyAdvisorMemory()
  }
}

export function saveAdvisorMemory(memory: AdvisorMemory): AdvisorMemory {
  const next = { ...normalizeAdvisorMemory(memory), updatedAt: Date.now() }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(ADVISOR_MEMORY_KEY, JSON.stringify(next))
    } catch {
      // Storage may be full or disabled. The advisor still works for this visit.
    }
  }
  return next
}

export function syncAdvisorGoals(
  memory: AdvisorMemory,
  goals: Array<{ sessionId: string; title: string; wording: string; targetLevel: string }>
): AdvisorMemory {
  const snapshots = goals
    .map((goal) => ({
      sessionId: clean(goal.sessionId, 80),
      title: clean(goal.title, 160),
      wording: clean(goal.wording, 300),
      targetLevel: clean(goal.targetLevel, 40) || "advanced",
    }))
    .filter((goal) => goal.sessionId && goal.title)
    .slice(0, 6)
  const same =
    snapshots.length === memory.goals.length &&
    snapshots.every(
      (goal, index) =>
        goal.sessionId === memory.goals[index]?.sessionId &&
        goal.title === memory.goals[index]?.title &&
        goal.wording === memory.goals[index]?.wording &&
        goal.targetLevel === memory.goals[index]?.targetLevel
    )
  if (same) return memory
  return { ...memory, goals: snapshots }
}

const SITUATION_PATTERN =
  /\b(deadline|exam|test|job|work|shift|busy|schedule|weekend|evening|morning|hours?\s+(?:a|per|each)\s+week|per\s+week|minutes?\s+(?:a|per)\s+day|time\s+per\s+week|free\s+time|full[- ]time|part[- ]time)\b/i

const QUESTION_START =
  /^(what|how|am|is|are|was|were|should|can|could|do|does|did|why|when|where|which|will|would|who|whom|whose)\b/i

// Pull the facts the learner stated about their situation, in their own words.
// A bare question states no fact, so it returns an empty list.
export function extractSituationFacts(text: string): string[] {
  const value = clean(text, 400)
  if (!value) return []
  const facts: string[] = []
  const sentences = value
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean)
  for (const sentence of sentences) {
    if (sentence.endsWith("?")) continue
    const noEnd = sentence.replace(/[.!?]+$/, "").trim()
    if (!noEnd || QUESTION_START.test(noEnd)) continue
    const clauses = noEnd
      .split(/\s*,?\s+(?:and|but)\s+|;\s*|,\s+/i)
      .map((clause) => clause.replace(/[.!?]+$/, "").trim())
      .filter(Boolean)
    for (const clause of clauses) {
      if (!clause || QUESTION_START.test(clause)) continue
      if (!SITUATION_PATTERN.test(clause)) continue
      const fact = clause.charAt(0).toUpperCase() + clause.slice(1)
      if (!facts.some((item) => item.toLowerCase() === fact.toLowerCase())) facts.push(fact)
    }
  }
  return facts
}

export function extractSituationFact(text: string): string | null {
  return extractSituationFacts(text)[0] ?? null
}

export function rememberSituation(memory: AdvisorMemory, text: string): AdvisorMemory {
  const facts = extractSituationFacts(text)
  if (facts.length === 0) return memory
  const existing = new Set(memory.situation.map((item) => item.toLowerCase()))
  const fresh = facts.filter((fact) => !existing.has(fact.toLowerCase()))
  if (fresh.length === 0) return memory
  return { ...memory, situation: [...fresh, ...memory.situation].slice(0, 6) }
}

export function rememberDecision(memory: AdvisorMemory, text: string, now = Date.now()): AdvisorMemory {
  const value = clean(text, 220)
  if (!value) return memory
  if (memory.decisions[0]?.text.toLowerCase() === value.toLowerCase()) return memory
  const next = [{ text: value, date: now }, ...memory.decisions.filter((item) => item.text.toLowerCase() !== value.toLowerCase())]
  return { ...memory, decisions: next.slice(0, 8) }
}

export function clearAdvisorMemory(): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.removeItem(ADVISOR_MEMORY_KEY)
  } catch {
    // Nothing to clear.
  }
}
