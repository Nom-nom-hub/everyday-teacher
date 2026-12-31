// Learner's own source material. Stored in the browser with the session and
// trimmed before it is sent to the local teacher route.

export interface SourceDoc {
  id: string
  name: string
  text: string
  addedAt: number
}

export const MAX_SOURCES = 4
export const MAX_SOURCE_CHARS = 12000
export const MAX_REQUEST_SOURCE_CHARS = 4000
export const MAX_REQUEST_TOTAL_CHARS = 10000

const SUPPORTED_EXTENSIONS = ["md", "txt", "pdf"] as const
export type SourceFileKind = (typeof SUPPORTED_EXTENSIONS)[number]

export function sourceFileKind(name: string): SourceFileKind | null {
  const lower = name.trim().toLowerCase()
  const dot = lower.lastIndexOf(".")
  if (dot < 0) return null
  const ext = lower.slice(dot + 1)
  return (SUPPORTED_EXTENSIONS as readonly string[]).includes(ext) ? (ext as SourceFileKind) : null
}

export function isSupportedSourceFile(name: string): boolean {
  return sourceFileKind(name) !== null
}

export function normalizeSourceText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\u0000/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

function newSourceId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID()
  }
  return `src-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function makeSourceDoc(input: {
  name?: string
  text: string
  id?: string
  addedAt?: number
}): SourceDoc | null {
  const text = normalizeSourceText(typeof input.text === "string" ? input.text : "").slice(
    0,
    MAX_SOURCE_CHARS
  )
  if (!text) return null
  const rawName = typeof input.name === "string" ? input.name.trim() : ""
  const name = (rawName || "Pasted notes").slice(0, 120)
  return {
    id: input.id && input.id.trim() ? input.id.trim() : newSourceId(),
    name,
    text,
    addedAt:
      typeof input.addedAt === "number" && Number.isFinite(input.addedAt)
        ? input.addedAt
        : Date.now(),
  }
}

export function normalizeSources(input: unknown): SourceDoc[] {
  if (!Array.isArray(input)) return []
  const sources: SourceDoc[] = []
  for (const item of input) {
    if (!item || typeof item !== "object") continue
    const raw = item as Record<string, unknown>
    if (typeof raw.text !== "string") continue
    const doc = makeSourceDoc({
      name: typeof raw.name === "string" ? raw.name : undefined,
      text: raw.text,
      id: typeof raw.id === "string" ? raw.id : undefined,
      addedAt: typeof raw.addedAt === "number" ? raw.addedAt : undefined,
    })
    if (doc) sources.push(doc)
    if (sources.length >= MAX_SOURCES) break
  }
  return sources
}

export function addSourceToList(list: SourceDoc[], doc: SourceDoc): SourceDoc[] {
  return [...list, doc].slice(0, MAX_SOURCES)
}

export function removeSourceFromList(list: SourceDoc[], id: string): SourceDoc[] {
  return list.filter((source) => source.id !== id)
}

// Source text sent with each request, trimmed to fit the teacher's context.
export function buildSourcesPayload(sources: SourceDoc[]): { name: string; text: string }[] {
  let remaining = MAX_REQUEST_TOTAL_CHARS
  const payload: { name: string; text: string }[] = []
  for (const source of sources.slice(0, MAX_SOURCES)) {
    if (remaining <= 0) break
    const text = normalizeSourceText(source.text).slice(
      0,
      Math.min(MAX_REQUEST_SOURCE_CHARS, remaining)
    )
    if (!text) continue
    remaining -= text.length
    payload.push({ name: source.name.trim().slice(0, 120) || "Source", text })
  }
  return payload
}
