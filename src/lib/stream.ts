// Streaming helpers: honest stage lines, stream parsing, and the visible part
// of a partial teacher reply.

// One short honest line at a time. No bare spinner, no fake percentage.
export const STAGE_LINES = {
  readingAnswer: "Reading your answer…",
  writingExplanation: "Writing the explanation…",
  checkingReasoning: "Checking your reasoning…",
  makingPath: "Making your path…",
} as const

export type StageKey = keyof typeof STAGE_LINES

// While no words have arrived, change the stage line as real time passes.
// At SLOW_AFTER_MS the Stop button appears and stays until text or the end.
export const SLOW_AFTER_MS = 10000
export const WAITING_LINES = [
  { afterMs: 2500, text: "Waiting for the model to answer…" },
  { afterMs: 6000, text: "The model is taking longer than usual…" },
  { afterMs: 10000, text: "No reply yet. You can stop and try again." },
] as const

export interface StreamEvent {
  delta?: string
  done?: boolean
  error?: string
  code?: string
}

// Read complete lines from an SSE-like stream. Returns the events and the
// unfinished text left for the next chunk.
export function readStreamLines(buffer: string): { events: StreamEvent[]; rest: string } {
  const events: StreamEvent[] = []
  const parts = buffer.split("\n")
  const rest = parts.pop() ?? ""
  for (const raw of parts) {
    const line = raw.trim()
    if (!line.startsWith("data:")) continue
    const jsonText = line.slice(5).trim()
    if (!jsonText) continue
    try {
      const parsed = JSON.parse(jsonText)
      if (parsed && typeof parsed === "object") events.push(parsed as StreamEvent)
    } catch {
      // Ignore a damaged line. A later delta still arrives.
    }
  }
  return { events, rest }
}

// What the learner can see while a reply streams: drop complete hidden meta
// comments and any cut-off comment still arriving at the end.
export function visibleStreamText(raw: string): string {
  return raw
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<!--[\s\S]*$/, "")
    .trimStart()
}
