// Personal learning record built only from saved learner data.
import type { CourseStatus } from "./course"
import { isResultWord, type ResultWord } from "./mastery"
import { ensureProgramDepartments, inferDepartment } from "./program"
import type { LearningSession } from "./sessions"

export const RECORD_NOT_ACCREDITED_LINE =
  "This is your personal learning record from Everyday Teacher. It is not an accredited qualification or degree."

export interface RecordResultEntry {
  lessonTitle: string
  result: ResultWord
  date: number
}

export interface RecordEvidenceEntry {
  lessonTitle: string
  result?: ResultWord
  passed: boolean
  date: number
  confidence: string
}

export interface RecordCourseEntry {
  courseId: string
  title: string
  department: string
  level: string
  status: CourseStatus
  lessonTotal: number
  lessonsRead: number
  finished: boolean
  results: RecordResultEntry[]
  evidence: RecordEvidenceEntry[]
}

export interface RecordProgramEntry {
  sessionId: string
  title: string
  subject: string
  targetLevel: string
  why: string
  pace: number
  startedAt: number
  updatedAt: number
  courses: RecordCourseEntry[]
  lessonsRead: number
  checksPassed: number
}

export interface LearningRecordTotals {
  coursesFinished: number
  lessonsRead: number
  checksPassed: number
  activeDays: number
}

export interface LearningRecord {
  programs: RecordProgramEntry[]
  totals: LearningRecordTotals
  hasActivity: boolean
  generatedAt: number
}

export interface RecordExportBlock {
  heading: string
  lines: string[]
}

export interface RecordExportModel {
  title: string
  disclaimer: string
  madeOn: string
  madeAt: number
  blocks: RecordExportBlock[]
}

export function formatRecordDate(timestamp: number): string {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })
}

function dayKey(timestamp: number): string {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ""
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
}

function displayProgramTitle(text: string): string {
  // Keep the program name and capitalisation the same as the catalog department.
  return text ? inferDepartment(text) : text
}

export function buildLearningRecord(sessions: LearningSession[], now = Date.now()): LearningRecord {
  const programs: RecordProgramEntry[] = []
  const activeDays = new Set<string>()
  let coursesFinished = 0
  let lessonsReadTotal = 0
  let checksPassedTotal = 0

  for (const session of sessions) {
    if (!session.program) continue
    const program = ensureProgramDepartments(session.program)
    const order = program.order.length
      ? [
          ...program.order
            .map((id) => program.courses.find((course) => course.id === id))
            .filter(Boolean),
          ...program.courses.filter((course) => !program.order.includes(course.id)),
        ]
      : program.courses

    const readByCourse = new Map<string, Set<number>>()
    for (const turn of session.messages) {
      const marker = turn.role === "assistant" ? turn.meta?.programLesson : undefined
      if (!marker || !program.courses.some((course) => course.id === marker.courseId)) continue
      if (!Number.isInteger(marker.lessonIndex) || marker.lessonIndex < 0) continue
      const set = readByCourse.get(marker.courseId) ?? new Set<number>()
      set.add(marker.lessonIndex)
      readByCourse.set(marker.courseId, set)
    }

    const evidence = session.evidence ?? []
    const usedEvidence = new Set<number>()

    function evidenceForCourse(courseId: string, lessonTitles: string[]) {
      const rows: { index: number; lessonIndex: number; entry: RecordEvidenceEntry }[] = []
      evidence.forEach((item, index) => {
        if (usedEvidence.has(index)) return
        const lessonIndex = lessonTitles.findIndex(
          (title) => title.trim().toLowerCase() === (item.nodeTitle ?? "").trim().toLowerCase()
        )
        const idMatch = item.nodeId.match(new RegExp(`^${courseId}-l(\\d+)$`))
        const matchedIndex = idMatch ? Number(idMatch[1]) - 1 : lessonIndex
        if (matchedIndex < 0) return
        const result = isResultWord(item.result) ? item.result : undefined
        rows.push({
          index,
          lessonIndex: matchedIndex,
          entry: {
            lessonTitle: lessonTitles[matchedIndex] || item.nodeTitle || "Lesson",
            ...(result ? { result } : {}),
            passed: result === "Solid",
            date: item.date,
            confidence: item.confidence,
          },
        })
      })
      return rows
    }

    const activeCourses: RecordCourseEntry[] = []
    let programLessonsRead = 0
    let programChecksPassed = 0

    for (const course of order) {
      if (!course) continue
      const lessons = course.lessons ?? []
      const lessonTitles = lessons.map((lesson, index) => lesson.title || `Lesson ${index + 1}`)
      // Use module titles as a fallback when a lesson body is not written yet.
      const titlesForMatching = lessonTitles.length ? lessonTitles : course.modules
      const evidenceRows = evidenceForCourse(course.id, titlesForMatching)
      const readSet = new Set(readByCourse.get(course.id) ?? [])
      for (const row of evidenceRows) {
        if (row.lessonIndex >= 0) readSet.add(row.lessonIndex)
      }
      if (readSet.size === 0 && evidenceRows.length === 0) continue
      for (const row of evidenceRows) usedEvidence.add(row.index)

      const results: RecordResultEntry[] = evidenceRows
        .filter((row) => row.entry.result)
        .map((row) => ({
          lessonTitle: row.entry.lessonTitle,
          result: row.entry.result as ResultWord,
          date: row.entry.date,
        }))
      const courseEvidence = evidenceRows.map((row) => row.entry)
      const passedInCourse = courseEvidence.filter((item) => item.passed).length
      const lessonTotal = lessons.length || course.modules.length
      const everyLessonSolid =
        lessonTotal > 0 &&
        readSet.size >= lessonTotal &&
        Array.from({ length: lessonTotal }, (_, index) => index).every((index) =>
          courseEvidence.some(
            (item) => item.passed && item.lessonTitle === titlesForMatching[index]
          )
        )
      if (everyLessonSolid) coursesFinished++
      programLessonsRead += readSet.size
      programChecksPassed += passedInCourse
      for (const item of courseEvidence) {
        activeDays.add(dayKey(item.date))
      }
      activeCourses.push({
        courseId: course.id,
        title: course.title,
        department: (course.department || inferDepartment(program.goal.subject, course.title)).trim(),
        level: course.level,
        status: course.status ?? "not_written",
        lessonTotal,
        lessonsRead: readSet.size,
        finished: everyLessonSolid,
        results,
        evidence: courseEvidence,
      })
    }

    if (activeCourses.length === 0) continue

    activeDays.add(dayKey(session.updatedAt))
    if (session.masteredAt) activeDays.add(dayKey(session.masteredAt))
    for (const defense of session.defenses ?? []) activeDays.add(dayKey(defense.date))

    lessonsReadTotal += programLessonsRead
    checksPassedTotal += programChecksPassed
    programs.push({
      sessionId: session.id,
      title: displayProgramTitle(program.goal.subject || session.title),
      subject: program.goal.subject,
      targetLevel: program.goal.targetLevel,
      why: program.goal.why,
      pace: program.pace,
      startedAt: program.createdAt,
      updatedAt: session.updatedAt,
      courses: activeCourses,
      lessonsRead: programLessonsRead,
      checksPassed: programChecksPassed,
    })
  }

  return {
    programs,
    totals: {
      coursesFinished,
      lessonsRead: lessonsReadTotal,
      checksPassed: checksPassedTotal,
      activeDays: activeDays.size,
    },
    hasActivity: programs.length > 0,
    generatedAt: now,
  }
}

export function buildRecordExport(record: LearningRecord, madeAt = Date.now()): RecordExportModel {
  const madeOn = formatRecordDate(madeAt)
  const blocks: RecordExportBlock[] = []
  if (!record.hasActivity) {
    blocks.push({ heading: "Record", lines: ["Nothing recorded yet."] })
  } else {
    blocks.push({
      heading: "Totals",
      lines: [
        `Courses finished: ${record.totals.coursesFinished}`,
        `Lessons read: ${record.totals.lessonsRead}`,
        `Checks passed: ${record.totals.checksPassed}`,
        `Active days: ${record.totals.activeDays}`,
      ],
    })
    for (const program of record.programs) {
      const lines: string[] = [
        `Goal: ${program.why || program.title} · target ${program.targetLevel}`,
        `Started: ${formatRecordDate(program.startedAt)} · Last active: ${formatRecordDate(program.updatedAt)}`,
      ]
      for (const course of program.courses) {
        lines.push(
          `${course.title} (${course.level}) — ${course.lessonsRead} of ${course.lessonTotal} lessons read`
        )
        for (const result of course.results) {
          lines.push(`Mastery result: ${result.result} — ${result.lessonTitle} — ${formatRecordDate(result.date)}`)
        }
        for (const evidence of course.evidence.filter((item) => item.passed)) {
          lines.push(`Evidence check passed: ${evidence.lessonTitle} — ${formatRecordDate(evidence.date)}`)
        }
      }
      blocks.push({ heading: program.title, lines })
    }
  }
  return {
    title: "Learning Record",
    disclaimer: RECORD_NOT_ACCREDITED_LINE,
    madeOn,
    madeAt,
    blocks,
  }
}

export function recordExportText(record: LearningRecord, madeAt = Date.now()): string {
  const model = buildRecordExport(record, madeAt)
  return [
    model.title,
    model.disclaimer,
    `Made on ${model.madeOn}.`,
    ...model.blocks.flatMap((block) => [block.heading, ...block.lines]),
  ].join("\n")
}
