// The path advisor: goals, one next step, prerequisite gaps, office-hours
// reviews, and the grounded context for questions. Pure rules only.
// Progress always comes from the saved record, never from memory.

import { inferDepartment, ensureProgramDepartments, type ProgramCourse, type ProgramPlan } from "./program"
import { collectOpenItems } from "./revision"
import { milestoneAvailable } from "./milestone"
import { buildLearningRecord, formatRecordDate, type LearningRecord } from "./record"
import type { LearningSession } from "./sessions"
import type { AdvisorMemory } from "./advisor-memory"
import type { OfficeHoursBooking } from "./office-hours"

export interface AdvisorGoal {
  sessionId: string
  programId: string
  title: string
  wording: string
  targetLevel: string
  coursesFinished: number
  coursesTotal: number
  lessonsRead: number
  lessonsTotal: number
  progressLine: string
}

export interface AdvisorGap {
  key: string
  sessionId: string
  needsCourseId: string
  needsCourseTitle: string
  neededBy: string[]
  lessonIndex: number
  lessonNumber: number
  lessonTitle: string
  href: string
}

export interface AdvisorNextStep {
  kind: "revise" | "milestone" | "lesson" | "write" | "wait" | "start" | "done"
  title: string
  why: string
  href: string | null
  buttonLabel: string
  sessionId?: string
  courseId?: string
  lessonIndex?: number
}

export function programDisplayName(program: ProgramPlan, fallback = "Program"): string {
  const subject = program.goal.subject.trim() || fallback
  return inferDepartment(subject)
}

function orderedCourses(program: ProgramPlan): ProgramCourse[] {
  const order = program.order.length
    ? [
        ...program.order
          .map((id) => program.courses.find((course) => course.id === id))
          .filter((course): course is ProgramCourse => Boolean(course)),
        ...program.courses.filter((course) => !program.order.includes(course.id)),
      ]
    : program.courses
  return order
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function lessonIndexForEvidence(
  course: ProgramCourse,
  item: { nodeId: string; nodeTitle?: string }
): number {
  const lessons = course.lessons ?? []
  if (lessons.length === 0) return -1
  const title = (item.nodeTitle ?? "").trim().toLowerCase()
  if (title) {
    const byTitle = lessons.findIndex((lesson) => (lesson.title || "").trim().toLowerCase() === title)
    if (byTitle >= 0) return byTitle
  }
  const idMatch = item.nodeId.match(new RegExp(`^${escapeRegExp(course.id)}-l(\\d+)$`))
  if (idMatch) {
    const index = Number(idMatch[1]) - 1
    if (index >= 0 && index < lessons.length) return index
  }
  return -1
}

// Lessons the learner has actually passed an evidence check for (Solid).
function passedLessonsByCourse(session: LearningSession, program: ProgramPlan): Map<string, Set<number>> {
  const passed = new Map<string, Set<number>>()
  for (const course of program.courses) {
    const set = new Set<number>()
    for (const item of session.evidence ?? []) {
      if (item.result !== "Solid") continue
      const index = lessonIndexForEvidence(course, item)
      if (index >= 0) set.add(index)
    }
    passed.set(course.id, set)
  }
  return passed
}

export function buildAdvisorGoals(sessions: LearningSession[], record: LearningRecord): AdvisorGoal[] {
  const goals: AdvisorGoal[] = []
  const recordBySession = new Map(record.programs.map((program) => [program.sessionId, program]))
  for (const session of sessions) {
    if (!session.program) continue
    const program = ensureProgramDepartments(session.program)
    const recordProgram = recordBySession.get(session.id)
    const writtenLessons = program.courses.reduce((sum, course) => sum + (course.lessons?.length ?? 0), 0)
    const lessonsRead = recordProgram?.lessonsRead ?? 0
    const coursesFinished = recordProgram?.courses.filter((course) => course.finished).length ?? 0
    const title = programDisplayName(program, session.title)
    const coursesTotal = program.courses.length
    goals.push({
      sessionId: session.id,
      programId: program.id,
      title,
      wording: program.goal.why.trim() || program.goal.subject.trim() || title,
      targetLevel: program.goal.targetLevel,
      coursesFinished,
      coursesTotal,
      lessonsRead,
      lessonsTotal: writtenLessons,
      progressLine: `${coursesFinished} of ${coursesTotal} ${
        coursesTotal === 1 ? "course" : "courses"
      } finished · ${lessonsRead} of ${writtenLessons} written ${
        writtenLessons === 1 ? "lesson" : "lessons"
      } read`,
    })
  }
  return goals
}

// Prerequisite gaps: compare each written course's prerequisite courses with
// the lessons the learner has actually passed. Only real gaps are returned;
// the gap names the first lesson that fills it.
export function detectPrerequisiteGaps(sessions: LearningSession[]): AdvisorGap[] {
  const gaps = new Map<string, AdvisorGap>()
  for (const session of sessions) {
    if (!session.program) continue
    const program = ensureProgramDepartments(session.program)
    const passed = passedLessonsByCourse(session, program)
    const courses = orderedCourses(program)
    for (const course of courses) {
      if (course.status !== "ready" || (course.lessons?.length ?? 0) === 0) continue
      for (const ref of course.prerequisites) {
        const prereq = courses.find(
          (item) => item.id === ref || item.title.trim().toLowerCase() === ref.trim().toLowerCase()
        )
        if (!prereq || prereq.id === course.id) continue
        // A not-written prerequisite cannot fill a gap with a lesson yet.
        if (prereq.status !== "ready" || (prereq.lessons?.length ?? 0) === 0) continue
        const prereqLessons = prereq.lessons ?? []
        const passedSet = passed.get(prereq.id) ?? new Set<number>()
        const missingIndex = prereqLessons.findIndex((_, index) => !passedSet.has(index))
        if (missingIndex < 0) continue
        const key = `${session.id}:${prereq.id}:${missingIndex}`
        const lesson = prereqLessons[missingIndex]
        const existing = gaps.get(key)
        if (existing) {
          if (!existing.neededBy.includes(course.title)) existing.neededBy.push(course.title)
          continue
        }
        gaps.set(key, {
          key,
          sessionId: session.id,
          needsCourseId: prereq.id,
          needsCourseTitle: prereq.title,
          neededBy: [course.title],
          lessonIndex: missingIndex,
          lessonNumber: missingIndex + 1,
          lessonTitle: lesson.title || `Lesson ${missingIndex + 1}`,
          href: `/?session=${encodeURIComponent(session.id)}&course=${encodeURIComponent(prereq.id)}&lesson=${missingIndex}`,
        })
      }
    }
  }
  return Array.from(gaps.values())
}

function latestProgramShaky(
  session: LearningSession,
  program: ProgramPlan
): { course: ProgramCourse; lessonIndex: number; lessonTitle: string; result: string } | null {
  let best: { course: ProgramCourse; lessonIndex: number; lessonTitle: string; result: string; date: number } | null =
    null
  for (const course of orderedCourses(program)) {
    if (course.status !== "ready" || (course.lessons?.length ?? 0) === 0) continue
    for (const item of session.evidence ?? []) {
      if (typeof item.result !== "string" || item.result === "Solid") continue
      const index = lessonIndexForEvidence(course, item)
      if (index < 0) continue
      if (!best || item.date > best.date) {
        const lesson = (course.lessons ?? [])[index]
        best = {
          course,
          lessonIndex: index,
          lessonTitle: lesson?.title || `Lesson ${index + 1}`,
          result: item.result,
          date: item.date,
        }
      }
    }
  }
  return best
}

// Exactly one clear next step, taken from the real record.
export function buildAdvisorNextStep(
  sessions: LearningSession[],
  record: LearningRecord,
  now = Date.now()
): AdvisorNextStep {
  // 1. A shaky item from Review comes back first.
  const openItems = collectOpenItems(sessions)
  if (openItems.length > 0) {
    const item = openItems[0]
    return {
      kind: "revise",
      title: `Go back to ${item.nodeTitle}`,
      why: `It went ${item.lastResult.toLowerCase()} on your last check.`,
      href: `/?session=${encodeURIComponent(item.sessionId)}&revise=${item.nodeIndex}`,
      buttonLabel: "Open revision",
      sessionId: item.sessionId,
    }
  }

  // 2. A ready milestone defense is worth booking now.
  for (const session of sessions) {
    if (session.mastered || !milestoneAvailable(session)) continue
    return {
      kind: "milestone",
      title: "Book the milestone defense",
      why: `All ${session.nodes.length} ${session.nodes.length === 1 ? "node is" : "nodes are"} mastered.`,
      href: `/?session=${encodeURIComponent(session.id)}&milestone=1`,
      buttonLabel: "Open milestone",
      sessionId: session.id,
    }
  }

  // 3. Follow the active course in a saved program.
  const seenSessions = new Set<string>()
  const programSessions = [
    ...sessions.filter((session) => session.program),
    ...sessions.filter((session) => !session.program),
  ]
  for (const session of programSessions) {
    if (!session.program || seenSessions.has(session.id)) continue
    seenSessions.add(session.id)
    const program = ensureProgramDepartments(session.program)
    const passed = passedLessonsByCourse(session, program)
    const courses = orderedCourses(program)
    if (courses.length === 0) continue
    const programTitle = programDisplayName(program, session.title)

    const shaky = latestProgramShaky(session, program)
    if (shaky && shaky.course.status === "ready") {
      return {
        kind: "revise",
        title: `Go back to ${shaky.lessonTitle}`,
        why: `Your last evidence check on it was ${shaky.result}.`,
        href: `/?session=${encodeURIComponent(session.id)}&course=${encodeURIComponent(
          shaky.course.id
        )}&lesson=${shaky.lessonIndex}`,
        buttonLabel: "Open lesson",
        sessionId: session.id,
        courseId: shaky.course.id,
        lessonIndex: shaky.lessonIndex,
      }
    }

    const startId = program.activeCourseId ?? program.placement.result?.startCourseId ?? courses[0].id
    const activeIndex = Math.max(
      0,
      courses.findIndex((course) => course.id === startId)
    )
    const order = [...courses.slice(activeIndex), ...courses.slice(0, activeIndex)]

    for (const course of order) {
      const lessons = course.lessons ?? []
      if (course.status === "ready" && lessons.length > 0) {
        const passedSet = passed.get(course.id) ?? new Set<number>()
        const nextIndex = lessons.findIndex((_, index) => !passedSet.has(index))
        if (nextIndex >= 0) {
          const dependent = courses.find(
            (other) => other.id !== course.id && other.prerequisites.includes(course.id)
          )
          const shakyResult = (session.evidence ?? []).find((item) => {
            if (item.result === "Solid" || !item.result) return false
            return lessonIndexForEvidence(course, item) === nextIndex
          })?.result
          const why = shakyResult
            ? `Your last evidence check on it was ${shakyResult}.`
            : dependent
              ? `It unblocks ${dependent.title}.`
              : `It is the next lesson in ${course.title}.`
          return {
            kind: "lesson",
            title: `Read Lesson ${nextIndex + 1} of ${course.title}`,
            why,
            href: `/?session=${encodeURIComponent(session.id)}&course=${encodeURIComponent(
              course.id
            )}&lesson=${nextIndex}`,
            buttonLabel: `Open Lesson ${nextIndex + 1}`,
            sessionId: session.id,
            courseId: course.id,
            lessonIndex: nextIndex,
          }
        }
        continue
      }
      if (course.status === "writing") {
        return {
          kind: "wait",
          title: `Writing ${course.title}`,
          why: "The course writer is still working on it.",
          href: null,
          buttonLabel: "",
          sessionId: session.id,
          courseId: course.id,
        }
      }
      const thin = course.status === "thin"
      return {
        kind: "write",
        title: thin ? `Add more depth to ${course.title}` : `Write ${course.title}`,
        why: thin
          ? "Its lessons are thin and need more depth before you can read them."
          : `It is the next course in ${programTitle} and not written yet.`,
        href: null,
        buttonLabel: thin ? "Ask for more depth" : "Write this course",
        sessionId: session.id,
        courseId: course.id,
      }
    }

    return {
      kind: "done",
      title: "Every course is finished",
      why: `Your record shows every lesson passed in ${programTitle}.`,
      href: "/my-learning",
      buttonLabel: "Open Record",
      sessionId: session.id,
    }
  }

  // 4. A topic outside a program can still continue.
  const topic = [...sessions]
    .filter((session) => !session.program && !session.mastered)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .find((session) => session.nodes.some((node) => node.state !== "mastered"))
  if (topic) {
    const nodeIndex = topic.nodes.findIndex((node) => node.state !== "mastered")
    const node = topic.nodes[nodeIndex]
    return {
      kind: "lesson",
      title: `Continue ${node.title}`,
      why: `It is the next lesson in ${topic.title}.`,
      href: `/?session=${encodeURIComponent(topic.id)}`,
      buttonLabel: "Continue",
      sessionId: topic.id,
      lessonIndex: nodeIndex,
    }
  }

  return {
    kind: "start",
    title: "Start your first course",
    why: "Tell the teacher what you want to learn.",
    href: "/",
    buttonLabel: "Start learning",
  }
}

export interface OfficeHoursReview {
  periodLabel: string
  did: string[]
  shaky: string[]
  next: string[]
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]

// The real seven-day window a weekly review covers, named in plain words.
export function officeHoursWeekWindow(now = Date.now()): { start: number; end: number; label: string } {
  const end = new Date(now)
  const start = new Date(now)
  start.setDate(start.getDate() - 7)
  const startDay = start.getDate()
  const endDay = end.getDate()
  const startMonth = MONTHS[start.getMonth()]
  const endMonth = MONTHS[end.getMonth()]
  let range: string
  if (start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth()) {
    range = `${startDay}-${endDay} ${endMonth}`
  } else if (start.getFullYear() === end.getFullYear()) {
    range = `${startDay} ${startMonth}-${endDay} ${endMonth}`
  } else {
    range = `${startDay} ${startMonth} ${start.getFullYear()}-${endDay} ${endMonth} ${end.getFullYear()}`
  }
  return { start: start.getTime(), end: end.getTime(), label: `This week, ${range}` }
}

// A short review from the real record. It covers only the named week:
// seven days up to and including now.
export function buildOfficeHoursReview(
  sessions: LearningSession[],
  booking: OfficeHoursBooking | null,
  now = Date.now()
): OfficeHoursReview {
  const record = buildLearningRecord(sessions, now)
  const week = officeHoursWeekWindow(now)
  const periodLabel = week.label
  const did: string[] = []
  const shaky: string[] = []
  const seenDid = new Set<string>()
  const seenShaky = new Set<string>()

  for (const program of record.programs) {
    for (const course of program.courses) {
      for (const item of course.evidence) {
        if (item.date < week.start || item.date > week.end) continue
        if (item.passed) {
          const line = `Passed an evidence check on ${item.lessonTitle}.`
          if (!seenDid.has(line)) {
            seenDid.add(line)
            did.push(line)
          }
        } else if (item.result) {
          const line = `${item.lessonTitle} went ${item.result.toLowerCase()}.`
          if (!seenShaky.has(line)) {
            seenShaky.add(line)
            shaky.push(line)
          }
        }
      }
    }
  }

  for (const item of collectOpenItems(sessions)) {
    if (item.date < week.start || item.date > week.end) continue
    const line = `${item.nodeTitle} went ${item.lastResult.toLowerCase()}.`
    if (!seenShaky.has(line)) {
      seenShaky.add(line)
      shaky.push(line)
    }
  }

  const gaps = detectPrerequisiteGaps(sessions)
  const next: string[] = []
  const addNext = (line: string) => {
    if (!line || next.includes(line) || next.length >= 3) return
    next.push(line)
  }
  for (const gap of gaps.slice(0, 2)) {
    addNext(`Start Lesson ${gap.lessonNumber} of ${gap.needsCourseTitle}: ${gap.lessonTitle}.`)
  }
  const step = buildAdvisorNextStep(sessions, record, now)
  if (step.kind === "lesson" && step.title.startsWith("Read ")) addNext(`${step.title}.`)
  else if (step.kind === "write") addNext(`${step.title}. ${step.why}`)
  else if (step.kind === "revise") addNext(`${step.title}. ${step.why}`)

  for (const session of sessions) {
    if (next.length >= 3 || !session.program) continue
    const program = ensureProgramDepartments(session.program)
    const passed = passedLessonsByCourse(session, program)
    for (const course of orderedCourses(program)) {
      if (next.length >= 3) break
      const readyLessons = course.lessons ?? []
      if (course.status === "ready" && readyLessons.length > 0) {
        const passedSet = passed.get(course.id) ?? new Set<number>()
        const index = readyLessons.findIndex((_, i) => !passedSet.has(i))
        if (index >= 0) {
          const lesson = readyLessons[index]
          addNext(`Read Lesson ${index + 1} of ${course.title}: ${lesson.title}.`)
        }
      } else if (course.status === "not_written" || course.status === "thin") {
        addNext(`${course.status === "thin" ? "Add more depth to" : "Write"} ${course.title}.`)
      }
    }
  }

  if (next.length === 0) {
    addNext("Open My Learning and choose your next course.")
    addNext("Ask the advisor what to do this week.")
  }
  if (next.length === 1) addNext("Ask the advisor what to do this week.")

  return {
    periodLabel,
    did: did.length > 0 ? did : ["No evidence checks in this week."],
    shaky: shaky.length > 0 ? shaky : ["Nothing went shaky in this week."],
    next,
  }
}

export function buildAdvisorAskContext(input: {
  record: LearningRecord
  goals: AdvisorGoal[]
  nextStep: AdvisorNextStep
  gaps: AdvisorGap[]
  memory: AdvisorMemory
  now?: number
}): string {
  const { record, goals, nextStep, gaps, memory } = input
  const now = input.now ?? Date.now()
  const lines: string[] = []
  lines.push(`Today: ${formatRecordDate(now)}`)
  lines.push("")
  lines.push("Saved goals:")
  if (goals.length === 0) {
    lines.push("- No saved program goals yet.")
  } else {
    for (const goal of goals) {
      lines.push(`- ${goal.title} (target level: ${goal.targetLevel}; ${goal.progressLine}). Goal wording: "${goal.wording}"`)
    }
  }
  lines.push("")
  lines.push("Real learning record:")
  lines.push(
    `- Totals: courses finished ${record.totals.coursesFinished}, lessons read ${record.totals.lessonsRead}, checks passed ${record.totals.checksPassed}, active days ${record.totals.activeDays}.`
  )
  if (record.programs.length === 0) {
    lines.push("- No program activity recorded yet.")
  } else {
    for (const program of record.programs) {
      lines.push(`- Program: ${program.title} (target level: ${program.targetLevel}; goal: ${program.why || program.title}).`)
      for (const course of program.courses) {
        lines.push(
          `  - ${course.title} (${course.level}, ${course.status}): ${course.lessonsRead} of ${course.lessonTotal} lessons read${course.finished ? ", finished" : ""}.`
        )
        for (const result of course.results) {
          lines.push(`    - Mastery result: ${result.result} on "${result.lessonTitle}" (${formatRecordDate(result.date)}).`)
        }
      }
    }
  }
  lines.push("")
  lines.push(`Current calculated next step: ${nextStep.title} — ${nextStep.why}`)
  lines.push("Prerequisite gaps:")
  if (gaps.length === 0) {
    lines.push("- No prerequisite gaps found.")
  } else {
    for (const gap of gaps) {
      lines.push(
        `- ${gap.neededBy.join(" and ")} ${gap.neededBy.length === 1 ? "needs" : "need"} ${gap.needsCourseTitle} first. Fill with Lesson ${gap.lessonNumber} of ${gap.needsCourseTitle}: ${gap.lessonTitle}.`
      )
    }
  }
  lines.push("")
  lines.push("Advisor memory (browser only):")
  lines.push(
    `- Remembered goals: ${
      memory.goals.length
        ? memory.goals.map((goal) => `${goal.title} — "${goal.wording}"`).join("; ")
        : "none"
    }`
  )
  lines.push(`- Situation notes: ${memory.situation.length ? memory.situation.join(" | ") : "none"}`)
  lines.push(
    `- Recent decisions: ${
      memory.decisions.length ? memory.decisions.map((item) => item.text).join("; ") : "none"
    }`
  )
  lines.push("")
  lines.push(
    "Use only this record and these goals. Never invent progress, dates, results, courses, or lessons. If the record does not answer the question, say so plainly."
  )
  return lines.join("\n")
}
