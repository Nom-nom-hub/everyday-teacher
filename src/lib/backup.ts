// One-file backup for learning data. Export writes every topic and its review
// state; import validates the whole file before asking to add or replace.

import { isConfidence, isNodeState, isResultWord } from "./mastery"
import {
  cardKey,
  collectCards,
  normalizeSession,
  type LearningSession,
  type ReviewState,
} from "./sessions"

export const BACKUP_APP = "everyday-teacher"
export const BACKUP_VERSION = 1

export interface LearningBackup {
  app: typeof BACKUP_APP
  version: typeof BACKUP_VERSION
  exportedAt: number
  sessions: LearningSession[]
  reviewState: ReviewState
}

export type BackupParseResult =
  | { ok: true; backup: LearningBackup }
  | { ok: false; error: string }

export interface ImportTopic {
  id: string
  title: string
}

export interface ImportPlan {
  topicCount: number
  add: ImportTopic[]
  replace: ImportTopic[]
  reviewCardCount: number
}

export interface ImportResult {
  sessions: LearningSession[]
  reviewState: ReviewState
}

function cleanReviewState(input: ReviewState): ReviewState {
  const next: ReviewState = {}
  Object.entries(input).forEach(([key, value]) => {
    if (
      value &&
      typeof value.box === "number" &&
      Number.isFinite(value.box) &&
      typeof value.dueAt === "number" &&
      Number.isFinite(value.dueAt)
    ) {
      const entry: { box: number; dueAt: number; lastReviewedAt?: number } = {
        box: value.box,
        dueAt: value.dueAt,
      }
      if (typeof value.lastReviewedAt === "number" && Number.isFinite(value.lastReviewedAt)) {
        entry.lastReviewedAt = value.lastReviewedAt
      }
      next[key] = entry
    }
  })
  return next
}

export function buildBackup(
  sessions: LearningSession[],
  reviewState: ReviewState,
  now = Date.now()
): LearningBackup {
  const cleanSessions = sessions
    .map((session) => normalizeSession(session))
    .filter((session): session is LearningSession => session !== null)
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: now,
    sessions: cleanSessions,
    reviewState: cleanReviewState(reviewState),
  }
}

export function serializeBackup(backup: LearningBackup): string {
  return JSON.stringify(backup, null, 2)
}

export function backupFileName(now = Date.now()): string {
  const date = new Date(now)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `everyday-teacher-backup-${year}-${month}-${day}.json`
}

function validationError(detail: string): BackupParseResult {
  return { ok: false, error: `${detail} Nothing was changed.` }
}

function validateRawSession(raw: any, index: number): string | null {
  const label = `Topic ${index + 1}`
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return `${label} is damaged.`
  if (typeof raw.id !== "string" || !raw.id.trim()) return `${label} has no topic id.`
  if (typeof raw.title !== "string") return `${label} has no title.`
  if (!Array.isArray(raw.messages)) return `${label} has no messages.`
  for (const message of raw.messages) {
    if (
      !message ||
      typeof message !== "object" ||
      (message.role !== "user" && message.role !== "assistant") ||
      typeof message.content !== "string"
    ) {
      return `${label} has a damaged message.`
    }
  }
  for (const field of ["createdAt", "updatedAt"] as const) {
    if (raw[field] !== undefined && !(typeof raw[field] === "number" && Number.isFinite(raw[field]))) {
      return `${label} has a damaged ${field} date.`
    }
  }
  if (raw.nodes !== undefined) {
    if (!Array.isArray(raw.nodes)) return `${label} has a damaged node list.`
    for (const node of raw.nodes) {
      if (
        !node ||
        typeof node !== "object" ||
        typeof node.title !== "string" ||
        !node.title.trim() ||
        !isNodeState(node.state)
      ) {
        return `${label} has a damaged mastery node.`
      }
      if (node.lastResult !== undefined && !isResultWord(node.lastResult)) {
        return `${label} has a damaged mastery result.`
      }
      if (
        node.retries !== undefined &&
        !(typeof node.retries === "number" && Number.isInteger(node.retries) && node.retries >= 0)
      ) {
        return `${label} has a damaged retry count.`
      }
    }
  }
  if (raw.evidence !== undefined) {
    if (!Array.isArray(raw.evidence)) return `${label} has a damaged evidence list.`
    for (const record of raw.evidence) {
      if (
        !record ||
        typeof record !== "object" ||
        typeof record.nodeId !== "string" ||
        typeof record.answer !== "string" ||
        typeof record.reasoning !== "string" ||
        !isConfidence(record.confidence) ||
        !(typeof record.date === "number" && Number.isFinite(record.date))
      ) {
        return `${label} has a damaged evidence record.`
      }
      if (record.result !== undefined && !isResultWord(record.result)) {
        return `${label} has a damaged evidence result.`
      }
    }
  }
  if (raw.cards !== undefined) {
    if (!Array.isArray(raw.cards)) return `${label} has a damaged card list.`
    for (const card of raw.cards) {
      if (
        !card ||
        typeof card !== "object" ||
        typeof card.q !== "string" ||
        typeof card.a !== "string"
      ) {
        return `${label} has a damaged card.`
      }
    }
  }
  if (raw.sources !== undefined) {
    if (!Array.isArray(raw.sources)) return `${label} has a damaged source list.`
    for (const source of raw.sources) {
      if (
        !source ||
        typeof source !== "object" ||
        typeof source.text !== "string" ||
        !source.text.trim()
      ) {
        return `${label} has a damaged source.`
      }
    }
  }
  return null
}

function parseReviewState(raw: any): ReviewState | string {
  if (raw === undefined) return {}
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return "The file has a damaged review state."
  }
  const state: ReviewState = {}
  for (const [key, value] of Object.entries(raw)) {
    if (
      !value ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      typeof (value as any).box !== "number" ||
      !Number.isFinite((value as any).box) ||
      typeof (value as any).dueAt !== "number" ||
      !Number.isFinite((value as any).dueAt)
    ) {
      return "The file has a damaged review state."
    }
    const lastReviewedAt = (value as any).lastReviewedAt
    if (
      lastReviewedAt !== undefined &&
      (typeof lastReviewedAt !== "number" || !Number.isFinite(lastReviewedAt))
    ) {
      return "The file has a damaged review state."
    }
    const entry: { box: number; dueAt: number; lastReviewedAt?: number } = {
      box: (value as any).box,
      dueAt: (value as any).dueAt,
    }
    if (typeof lastReviewedAt === "number") entry.lastReviewedAt = lastReviewedAt
    state[key] = entry
  }
  return state
}

export function parseBackup(text: string): BackupParseResult {
  if (typeof text !== "string" || !text.trim()) {
    return validationError("The file is empty.")
  }
  let raw: any
  try {
    raw = JSON.parse(text)
  } catch {
    return validationError("This file is not valid JSON.")
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return validationError("This file is not an Everyday Teacher backup.")
  }
  if (raw.app !== BACKUP_APP) {
    return validationError("This file is not an Everyday Teacher backup.")
  }
  if (raw.version !== BACKUP_VERSION) {
    return validationError("This backup version is not supported.")
  }
  if (!Array.isArray(raw.sessions)) {
    return validationError("This backup has no topic list.")
  }

  const seenIds = new Set<string>()
  for (let index = 0; index < raw.sessions.length; index++) {
    const problem = validateRawSession(raw.sessions[index], index)
    if (problem) return validationError(problem)
    const id = raw.sessions[index].id.trim()
    if (seenIds.has(id)) {
      return validationError("This backup lists the same topic twice.")
    }
    seenIds.add(id)
  }

  const reviewState = parseReviewState(raw.reviewState)
  if (typeof reviewState === "string") return validationError(reviewState)

  const sessions: LearningSession[] = []
  for (const item of raw.sessions) {
    const session = normalizeSession(item)
    if (!session) return validationError("This backup has a damaged topic.")
    sessions.push(session)
  }

  const exportedAt =
    typeof raw.exportedAt === "number" && Number.isFinite(raw.exportedAt)
      ? raw.exportedAt
      : Date.now()

  return {
    ok: true,
    backup: {
      app: BACKUP_APP,
      version: BACKUP_VERSION,
      exportedAt,
      sessions,
      reviewState,
    },
  }
}

export function planImport(current: LearningSession[], backup: LearningBackup): ImportPlan {
  const existing = new Set(current.map((session) => session.id))
  const add: ImportTopic[] = []
  const replace: ImportTopic[] = []
  backup.sessions.forEach((session) => {
    const item = { id: session.id, title: session.title }
    if (existing.has(session.id)) replace.push(item)
    else add.push(item)
  })
  return {
    topicCount: backup.sessions.length,
    add,
    replace,
    reviewCardCount: Object.keys(backup.reviewState).length,
  }
}

export function applyImport(
  currentSessions: LearningSession[],
  currentReviewState: ReviewState,
  backup: LearningBackup
): ImportResult {
  const importedIds = new Set(backup.sessions.map((session) => session.id))
  const kept = currentSessions.filter((session) => !importedIds.has(session.id))
  const sessions = [...backup.sessions, ...kept]
    .map((session) => normalizeSession(session))
    .filter((session): session is LearningSession => session !== null)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 100)

  const mergedState: ReviewState = { ...currentReviewState, ...backup.reviewState }
  const validKeys = new Set(collectCards(sessions).map(cardKey))
  const reviewState: ReviewState = {}
  Object.entries(mergedState).forEach(([key, value]) => {
    if (validKeys.has(key)) reviewState[key] = value
  })

  return { sessions, reviewState }
}
