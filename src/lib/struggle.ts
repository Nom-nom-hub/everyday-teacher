// Quiet, proactive support signals built only from saved data.
// No invented facts, no guesses, and only one card at a time.

import { ensureProgramDepartments, type ProgramCourse, type ProgramPlan } from "./program"
import type { LearningSession } from "./sessions"

export const STRUGGLE_QUIET_KEY = "everyday-teacher:struggle-quiet"
const MAX_QUIET = 40
const ADVISOR_HREF = "/my-learning?tab=advisor"

export type StruggleSignalKind =
  | "shaky_twice"
  | "check_failed_twice"
  | "inactive_7_days"
  | "opened_without_check"

export type StruggleAction =
  | { id: "reteach"; label: string; href: string }
  | { id: "quickcheck"; label: string; href: string }
  | { id: "advisor"; label: string; href: string }
  | { id: "cut_week"; label: string }

export interface StruggleSignal {
  key: string
  kind: StruggleSignalKind
  sessionId: string
  notice: string
  actions: StruggleAction[]
}

function safeNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

function programLessonFor(
  program: ProgramPlan,
  item: { nodeId?: string; nodeTitle?: string }
): { course: ProgramCourse; lessonIndex: number; lessonTitle: string } | null {
  const title = (item.nodeTitle ?? "").trim().toLowerCase()
  for (const course of program.courses) {
    if (course.status !== "ready" || (course.lessons?.length ?? 0) === 0) continue
    const lessons = course.lessons ?? []
    let index = -1
    if (title) {
      index = lessons.findIndex((lesson) => (lesson.title || "").trim().toLowerCase() === title)
    }
    if (index < 0 && item.nodeId) {
      index = lessons.findIndex((_, i) => item.nodeId === `${course.id}-l${i + 1}`)
    }
    if (index >= 0) {
      return {
        course,
        lessonIndex: index,
        lessonTitle: lessons[index].title || `Lesson ${index + 1}`,
      }
    }
  }
  return null
}

function topicNodeIndex(session: LearningSession, item: { nodeId?: string; nodeTitle?: string }): number {
  const title = (item.nodeTitle ?? "").trim().toLowerCase()
  return session.nodes.findIndex(
    (node) =>
      (item.nodeId && node.id === item.nodeId) ||
      (title && node.title.trim().toLowerCase() === title)
  )
}

function reteachAction(session: LearningSession, nodeIndex: number, programLesson?: { courseId: string; lessonIndex: number }): StruggleAction {
  const href = programLesson
    ? `/?session=${encodeURIComponent(session.id)}&course=${encodeURIComponent(programLesson.courseId)}&lesson=${programLesson.lessonIndex}&reteach=1`
    : `/?session=${encodeURIComponent(session.id)}&reteach=${nodeIndex}`
  return { id: "reteach", label: "Teach it another way", href }
}

function quickCheckAction(session: LearningSession, nodeIndex: number, programLesson?: { courseId: string; lessonIndex: number }): StruggleAction {
  const href = programLesson
    ? `/?session=${encodeURIComponent(session.id)}&course=${encodeURIComponent(programLesson.courseId)}&lesson=${programLesson.lessonIndex}&quickcheck=1`
    : `/?session=${encodeURIComponent(session.id)}&quickcheck=${nodeIndex}`
  return { id: "quickcheck", label: "Small check on this one thing", href }
}

function advisorAction(): StruggleAction {
  return { id: "advisor", label: "Ask the advisor", href: ADVISOR_HREF }
}

function normalizeQuiet(input: unknown): string[] {
  if (!Array.isArray(input)) return []
  return Array.from(
    new Set(
      input
        .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
        .map((item) => item.trim().slice(0, 220))
    )
  ).slice(0, MAX_QUIET)
}

export function loadQuietSignals(): string[] {
  if (typeof window === "undefined") return []
  try {
    const raw = window.localStorage.getItem(STRUGGLE_QUIET_KEY)
    if (!raw) return []
    return normalizeQuiet(JSON.parse(raw))
  } catch {
    return []
  }
}

export function quietStruggleSignal(key: string): string[] {
  const cleanKey = key.trim().slice(0, 220)
  if (!cleanKey) return []
  const next = [cleanKey, ...loadQuietSignals().filter((item) => item !== cleanKey)].slice(0, MAX_QUIET)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STRUGGLE_QUIET_KEY, JSON.stringify(next))
    } catch {
      // Storage may be full or disabled. The card stays quiet for this visit.
    }
  }
  return next
}

export function detectStruggleSignals(sessions: LearningSession[], now = Date.now()): StruggleSignal[] {
  const failedChecks: StruggleSignal[] = []
  const shakyNodes: StruggleSignal[] = []
  const openedWithoutCheck: StruggleSignal[] = []
  const inactive: StruggleSignal[] = []
  const seen = new Set<string>()

  const weekStart = new Date(now)
  weekStart.setHours(0, 0, 0, 0)
  weekStart.setDate(weekStart.getDate() - 6)
  const windowStart = weekStart.getTime()

  for (const session of sessions) {
    const program = session.program ? ensureProgramDepartments(session.program) : null

    // 1. The same evidence check failed twice and the latest result still did not hold.
    const groups = new Map<string, { nodeId: string; title: string; records: Array<{ result: string; date: number }> }>()
    for (const item of session.evidence ?? []) {
      if (!item || !item.result) continue
      const nodeId = (item.nodeId ?? "").trim()
      const nodeTitle = (item.nodeTitle ?? "").trim()
      const groupKey = `${nodeId}|${nodeTitle.toLowerCase()}`
      const existing = groups.get(groupKey)
      const date = safeNumber(item.date) ?? 0
      if (existing) {
        existing.records.push({ result: item.result, date })
        if (!existing.title && nodeTitle) existing.title = nodeTitle
      } else {
        groups.set(groupKey, {
          nodeId,
          title: nodeTitle,
          records: [{ result: item.result, date }],
        })
      }
    }
    for (const [groupKey, group] of groups) {
      const sorted = [...group.records].sort((a, b) => a.date - b.date)
      const latest = sorted[sorted.length - 1]
      const failedCount = sorted.filter((item) => item.result !== "Solid").length
      if (!latest || latest.result === "Solid" || failedCount < 2) continue
      const title =
        group.title ||
        session.nodes.find((node) => node.id === group.nodeId)?.title ||
        session.title ||
        "this check"
      const matched = program ? programLessonFor(program, { nodeId: group.nodeId, nodeTitle: group.title }) : null
      const nodeIndex = topicNodeIndex(session, { nodeId: group.nodeId, nodeTitle: group.title })
      const key = `check:${session.id}:${groupKey}:${failedCount}`
      if (seen.has(key)) continue
      seen.add(key)
      const target = matched
        ? { courseId: matched.course.id, lessonIndex: matched.lessonIndex }
        : undefined
      failedChecks.push({
        key,
        kind: "check_failed_twice",
        sessionId: session.id,
        notice: `Your last two checks on ${title} did not hold up.`,
        actions: [
          target
            ? reteachAction(session, matched!.lessonIndex, target)
            : reteachAction(session, Math.max(0, nodeIndex)),
          target
            ? quickCheckAction(session, matched!.lessonIndex, target)
            : quickCheckAction(session, Math.max(0, nodeIndex)),
          advisorAction(),
        ],
      })
    }

    // 2. The same mastery node went shaky twice.
    session.nodes.forEach((node, nodeIndex) => {
      if (node.state !== "shaky" || node.retries < 2) return
      const key = `shaky:${session.id}:${node.id}:${node.retries}`
      if (seen.has(key)) return
      seen.add(key)
      shakyNodes.push({
        key,
        kind: "shaky_twice",
        sessionId: session.id,
        notice: `Your last two checks on ${node.title} did not hold up.`,
        actions: [
          reteachAction(session, nodeIndex),
          quickCheckAction(session, nodeIndex),
          advisorAction(),
        ],
      })
    })

    // 3. A lesson was opened and left without any evidence check.
    if (program) {
      const opened = new Map<string, { course: ProgramCourse; lessonIndex: number; lessonTitle: string }>()
      for (const message of session.messages ?? []) {
        if (message.role !== "assistant") continue
        const marker = message.meta?.programLesson
        if (!marker) continue
        const course = program.courses.find((item) => item.id === marker.courseId)
        if (!course || course.status !== "ready") continue
        const lessons = course.lessons ?? []
        if (!Number.isInteger(marker.lessonIndex) || marker.lessonIndex < 0 || marker.lessonIndex >= lessons.length) {
          continue
        }
        opened.set(`${course.id}:${marker.lessonIndex}`, {
          course,
          lessonIndex: marker.lessonIndex,
          lessonTitle: lessons[marker.lessonIndex]?.title || `Lesson ${marker.lessonIndex + 1}`,
        })
      }
      for (const item of opened.values()) {
        const hasCheck = (session.evidence ?? []).some((record) => {
          const matched = programLessonFor(program, record)
          return matched?.course.id === item.course.id && matched.lessonIndex === item.lessonIndex
        })
        if (hasCheck) continue
        const key = `opened:${session.id}:${item.course.id}:${item.lessonIndex}`
        if (seen.has(key)) continue
        seen.add(key)
        const target = { courseId: item.course.id, lessonIndex: item.lessonIndex }
        openedWithoutCheck.push({
          key,
          kind: "opened_without_check",
          sessionId: session.id,
          notice: `You opened Lesson ${item.lessonIndex + 1} of ${item.course.title} but left before the check.`,
          actions: [
            reteachAction(session, item.lessonIndex, target),
            quickCheckAction(session, item.lessonIndex, target),
            advisorAction(),
          ],
        })
      }
    }

    // 4. No active day in the last 7 days while the program is running.
    if (program) {
      const started =
        (session.messages?.length ?? 0) > 0 ||
        (session.evidence?.length ?? 0) > 0 ||
        (session.nodes?.length ?? 0) > 0
      if (started) {
        const stamps: number[] = []
        const addStamp = (value: unknown) => {
          const stamp = safeNumber(value)
          if (stamp !== null && stamp > 0) stamps.push(stamp)
        }
        addStamp(session.updatedAt)
        addStamp(session.masteredAt)
        for (const record of session.evidence ?? []) addStamp(record.date)
        for (const defense of session.defenses ?? []) addStamp(defense.date)
        const latest = stamps.length > 0 ? Math.max(...stamps) : 0
        const activeInWindow = stamps.some((stamp) => stamp >= windowStart && stamp <= now)
        if (latest > 0 && !activeInWindow) {
          const subject = program.goal.subject.trim() || session.title || "your program"
          const key = `inactive:${session.id}:${latest}`
          if (!seen.has(key)) {
            seen.add(key)
            inactive.push({
              key,
              kind: "inactive_7_days",
              sessionId: session.id,
              notice: `No learning activity on ${subject} in the last 7 days.`,
              actions: [
                { id: "cut_week", label: "Cut this week down to one lesson" },
                advisorAction(),
              ],
            })
          }
        }
      }
    }
  }

  return [...failedChecks, ...shakyNodes, ...openedWithoutCheck, ...inactive]
}

// Show one quiet card only. Quiet signals stay hidden for that same state.
export function buildStruggleCard(
  sessions: LearningSession[],
  now = Date.now(),
  quiet: string[] = loadQuietSignals()
): StruggleSignal | null {
  const quietSet = new Set(normalizeQuiet(quiet))
  return detectStruggleSignals(sessions, now).find((signal) => !quietSet.has(signal.key)) ?? null
}
