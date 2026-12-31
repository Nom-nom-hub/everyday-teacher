// Curriculum builder: a real staged program of study. Pure types and rules.
// No lesson bodies are written in this round.

import type { MasteryNode } from "@/lib/mastery"
import type { ChatTurn } from "@/lib/sessions"
import {
  normalizeCourseLessons,
  normalizeCourseQA,
  normalizeCourseStatus,
  type CourseStatus,
  type ProgramLesson,
  type ProgramQA,
} from "./course"

export const PROGRAM_STAGE_ORDER = [
  "goal",
  "research",
  "outline",
  "prerequisites",
  "placement",
] as const
export type ProgramStageKey = (typeof PROGRAM_STAGE_ORDER)[number]

export const PROGRAM_STAGE_LABELS: Record<ProgramStageKey, string> = {
  goal: "reading your goal",
  research: "listing the subjects",
  outline: "building the course order",
  prerequisites: "checking what comes first",
  placement: "writing a placement check",
}

export const PROGRAM_STAGE_COPY: Record<ProgramStageKey, string> = {
  goal: "Reading your goal…",
  research: "Listing the subjects…",
  outline: "Building the course order…",
  prerequisites: "Checking what comes first…",
  placement: "Writing a placement check…",
}

export const TARGET_LEVELS = ["beginner", "intermediate", "advanced", "professional"] as const
export const COURSE_LEVELS = ["beginner", "intermediate", "advanced", "professional"] as const
export const MIN_FULL_COURSES = 6
export const MAX_PROGRAM_COURSES = 12
export const DEFAULT_PACE = 3

export interface ProgramGoal {
  subject: string
  startLevel: string
  targetLevel: string
  why: string
  time: string
}

export interface ProgramResearchArea {
  area: string
  standards: string[]
}

export interface ProgramCourse {
  id: string
  title: string
  scope: string
  level: string
  modules: string[]
  prerequisites: string[]
  optional: boolean
  objective?: string
  lessons?: ProgramLesson[]
  status?: CourseStatus
  qa?: ProgramQA
  teacherVoice?: string
  // Subject area the course belongs to, decided by the course writer.
  department?: string
}

export interface ProgramRejectedCourse {
  courseId: string
  title: string
  reason: string
}

export interface PlacementQuestion {
  id: string
  question: string
  options: string[]
  answer: number
}

export interface PlacementResult {
  answers: number[]
  score: number
  total: number
  passed: boolean
  startCourseId: string | null
  skippedCourseIds: string[]
}

export interface ProgramPlan {
  id: string
  goal: ProgramGoal
  research: ProgramResearchArea[]
  courses: ProgramCourse[]
  order: string[]
  rejected: ProgramRejectedCourse[]
  placement: {
    questions: PlacementQuestion[]
    result: PlacementResult | null
  }
  pace: number
  activeCourseId?: string
  createdAt: number
  updatedAt: number
}

function clean(value: unknown, max = 200): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : ""
}

export function parseJsonObject(raw: string): Record<string, any> | null {
  if (!raw) return null
  const stripped = raw.replace(/```(?:json)?/gi, "").trim()
  try {
    const parsed = JSON.parse(stripped)
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null
  } catch {
    const start = stripped.indexOf("{")
    const end = stripped.lastIndexOf("}")
    if (start < 0 || end <= start) return null
    try {
      const parsed = JSON.parse(stripped.slice(start, end + 1))
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null
    } catch {
      return null
    }
  }
}

export function newProgramId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID()
  return `program-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function emptyProgramGoal(subject = ""): ProgramGoal {
  return {
    subject: clean(subject, 160),
    startLevel: "beginner",
    targetLevel: "advanced",
    why: "",
    time: "",
  }
}

export function makeCourseId(index: number): string {
  return `c${index + 1}`
}

export function normalizeCourse(input: any, fallbackIndex: number): ProgramCourse | null {
  if (!input || typeof input !== "object") return null
  const title = clean(input.title, 140)
  if (!title) return null
  const level = (COURSE_LEVELS as readonly string[]).includes(input.level)
    ? String(input.level)
    : "beginner"
  const modules = Array.isArray(input.modules)
    ? input.modules
        .map((item: any) => (typeof item === "string" ? clean(item, 140) : clean(item?.title, 140)))
        .filter(Boolean)
        .slice(0, 8)
    : []
  const prerequisites = Array.isArray(input.prerequisites)
    ? input.prerequisites
        .map((item: any) => (typeof item === "string" ? item.trim() : ""))
        .filter(Boolean)
        .slice(0, 6)
    : []
  const courseModules = modules.length ? modules : ["Not yet written"]
  const course: ProgramCourse = {
    id: clean(input.id, 40) || makeCourseId(fallbackIndex),
    title,
    scope: clean(input.scope, 260) || "A short description will be added.",
    level,
    modules: courseModules,
    prerequisites,
    optional: input.optional === true,
    lessons: normalizeCourseLessons(input.lessons, courseModules),
    status: normalizeCourseStatus(input.status),
  }
  const objective = clean(input.objective, 260)
  if (objective) course.objective = objective
  const qa = normalizeCourseQA(input.qa)
  if (qa) course.qa = qa
  const teacherVoice = clean(input.teacherVoice, 220)
  if (teacherVoice) course.teacherVoice = teacherVoice
  const department = clean(input.department, 100)
  if (department) course.department = department
  return course
}

// The department is the subject area the course belongs to. The course writer
// fills it when it writes the course; older saved programs get it filled here
// from the program subject without touching lessons, plan or pace.
export function inferDepartment(subject: string, courseTitle = ""): string {
  const source = `${clean(subject, 140)} ${clean(courseTitle, 140)}`.toLowerCase()
  const known: [RegExp, string][] = [
    [/\belectrical|electronic|circuit|signal|power system/, "Electrical Engineering"],
    [/\bmathemat|\bproof|\balgebra\b|\bcalculus\b/, "Mathematics"],
    [/\bliterature|\bclose reading|\bpoetry|\bnovel/, "Literature"],
    [/\bphysics|\bmechanic|\bquantum/, "Physics"],
    [/\bchemistry|\bchemical/, "Chemistry"],
    [/\bbiolog|\banatomy\b/, "Biology"],
    [/\bcomputer|\bsoftware|\bprogramming|\bdata structure/, "Computer Science"],
    [/\bhistory\b/, "History"],
    [/\beconom|\bfinance\b/, "Economics"],
  ]
  for (const [pattern, name] of known) {
    if (pattern.test(source)) return name
  }
  const subjectText = clean(subject, 140)
  if (!subjectText) return "General Studies"
  return subjectText
    .split(/\s+/)
    .map((word) => (word.length ? word[0].toUpperCase() + word.slice(1) : word))
    .join(" ")
}

export function ensureProgramDepartments(program: ProgramPlan): ProgramPlan {
  let changed = false
  const courses = program.courses.map((course) => {
    if (course.department && course.department.trim()) return course
    changed = true
    return { ...course, department: inferDepartment(program.goal.subject, course.title) }
  })
  return changed ? { ...program, courses } : program
}

export function normalizeProgramGoal(input: any, fallback = ""): ProgramGoal {
  const raw = input && typeof input === "object" ? input : {}
  return {
    subject: clean(raw.subject, 160) || clean(fallback, 160),
    startLevel: clean(raw.startLevel, 40) || "beginner",
    targetLevel: clean(raw.targetLevel, 40) || "advanced",
    why: clean(raw.why, 300),
    time: clean(raw.time, 200),
  }
}

// Keep sources real and verifiable: a named body with a code number is
// shortened to the issuing body, so a guessed number never reaches the plan.
function cleanStandard(value: unknown): string {
  const raw = clean(value, 140)
  if (!raw) return ""
  const body = raw.match(/^(IEEE|IEC|ISO|ANSI|NFPA|ABET|OSHA|ASHRAE|NIST|ACM|ASME|SAE)\b/i)
  if (body) {
    const rest = raw.slice(body[0].length).trim()
    if (!rest || /\d|\bstd\b|\bstandard\b|accreditation|criteria|code\b|handbook/i.test(rest)) {
      return body[1].toUpperCase()
    }
  }
  return raw
}

export function normalizeResearch(input: any): ProgramResearchArea[] {
  if (!Array.isArray(input)) return []
  const areas: ProgramResearchArea[] = []
  for (const item of input) {
    if (!item || typeof item !== "object") continue
    const area = clean(item.area ?? item.title ?? item.name, 140)
    if (!area) continue
    const standards: string[] = Array.isArray(item.standards)
      ? item.standards.map((x: any) => cleanStandard(x)).filter(Boolean).slice(0, 5)
      : typeof item.standards === "string"
        ? item.standards.split(/[;,]/).map((x: string) => cleanStandard(x)).filter(Boolean).slice(0, 5)
        : []
    areas.push({ area, standards: Array.from(new Set(standards)) })
    if (areas.length >= 12) break
  }
  return areas
}

export function normalizePlacementQuestions(input: any): PlacementQuestion[] {
  if (!Array.isArray(input)) return []
  const questions: PlacementQuestion[] = []
  for (const item of input) {
    if (!item || typeof item !== "object") continue
    const question = clean(item.question, 240)
    const options = Array.isArray(item.options)
      ? item.options.map((x: any) => clean(x, 140)).filter(Boolean).slice(0, 4)
      : []
    const answer =
      typeof item.answer === "number" && Number.isInteger(item.answer) ? item.answer : -1
    if (!question || options.length < 2 || answer < 0 || answer >= options.length) continue
    questions.push({
      id: clean(item.id, 20) || `q${questions.length + 1}`,
      question,
      options,
      answer,
    })
    if (questions.length >= 5) break
  }
  return questions
}

export function normalizeProgram(input: any): ProgramPlan | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null
  const courses: ProgramCourse[] = []
  if (Array.isArray(input.courses)) {
    for (const raw of input.courses.slice(0, MAX_PROGRAM_COURSES)) {
      const course = normalizeCourse(raw, courses.length)
      if (course) courses.push(course)
    }
  }
  if (courses.length === 0) return null
  const goal = normalizeProgramGoal(input.goal)
  for (const course of courses) {
    if (!course.department || !course.department.trim()) {
      course.department = inferDepartment(goal.subject, course.title)
    }
  }
  const now = Date.now()
  const rawPlacement = input.placement && typeof input.placement === "object" ? input.placement : {}
  const rawResult = rawPlacement.result && typeof rawPlacement.result === "object" ? rawPlacement.result : null
  let placementResult: PlacementResult | null = null
  if (rawResult) {
    const answers = Array.isArray(rawResult.answers)
      ? rawResult.answers.filter((x: any) => typeof x === "number").slice(0, 5)
      : []
    placementResult = {
      answers,
      score: typeof rawResult.score === "number" ? rawResult.score : 0,
      total: typeof rawResult.total === "number" ? rawResult.total : answers.length,
      passed: rawResult.passed === true,
      startCourseId: clean(rawResult.startCourseId, 40) || null,
      skippedCourseIds: Array.isArray(rawResult.skippedCourseIds)
        ? rawResult.skippedCourseIds.filter((x: any) => typeof x === "string")
        : [],
    }
  }
  const pace =
    typeof input.pace === "number" && Number.isInteger(input.pace) && input.pace >= 1 && input.pace <= 14
      ? input.pace
      : DEFAULT_PACE
  return {
    id: clean(input.id, 60) || newProgramId(),
    goal,
    research: normalizeResearch(input.research),
    courses,
    order: Array.isArray(input.order)
      ? input.order.filter((x: any) => typeof x === "string")
      : courses.map((c) => c.id),
    rejected: Array.isArray(input.rejected)
      ? input.rejected
          .map((item: any) => ({
            courseId: clean(item?.courseId, 40),
            title: clean(item?.title, 140),
            reason: clean(item?.reason, 220),
          }))
          .filter((item: ProgramRejectedCourse) => item.title)
      : [],
    placement: {
      questions: normalizePlacementQuestions(rawPlacement.questions),
      result: placementResult,
    },
    pace,
    ...(typeof input.activeCourseId === "string" && courses.some((c) => c.id === input.activeCourseId)
      ? { activeCourseId: input.activeCourseId }
      : {}),
    createdAt: typeof input.createdAt === "number" ? input.createdAt : now,
    updatedAt: typeof input.updatedAt === "number" ? input.updatedAt : now,
  }
}

// Stage 4 rule: a course cannot come before its prerequisite. Unknown
// prerequisites and loops are rejected too. The result shows the order.
export function resolvePrerequisites(courses: ProgramCourse[]): {
  accepted: ProgramCourse[]
  rejected: ProgramRejectedCourse[]
  order: string[]
} {
  const byId = new Map<string, ProgramCourse>()
  const indexById = new Map<string, number>()
  courses.forEach((course, index) => {
    if (!byId.has(course.id)) {
      byId.set(course.id, course)
      indexById.set(course.id, index)
    }
  })
  const rejected: ProgramRejectedCourse[] = []
  const rejectedIds = new Set<string>()
  const reject = (course: ProgramCourse, reason: string) => {
    if (rejectedIds.has(course.id)) return
    rejectedIds.add(course.id)
    rejected.push({ courseId: course.id, title: course.title, reason })
  }

  for (const course of byId.values()) {
    for (const prereq of course.prerequisites) {
      if (prereq === course.id) {
        reject(course, "It needs itself first.")
        break
      }
      if (!byId.has(prereq)) {
        reject(course, `Missing prerequisite: ${prereq}.`)
        break
      }
      const courseIndex = indexById.get(course.id) ?? 0
      const prereqIndex = indexById.get(prereq) ?? 0
      if (prereqIndex > courseIndex) {
        const prereqTitle = byId.get(prereq)?.title ?? prereq
        reject(course, `It comes before its prerequisite "${prereqTitle}".`)
        break
      }
    }
  }

  // Topological order keeps prerequisites first; original order breaks ties.
  const remaining = [...byId.values()].filter((c) => !rejectedIds.has(c.id))
  const accepted: ProgramCourse[] = []
  const done = new Set<string>()
  while (remaining.length > 0) {
    const next = remaining.find((course) =>
      course.prerequisites.every((id) => !byId.has(id) || done.has(id) || rejectedIds.has(id))
    )
    if (!next) {
      for (const looped of remaining) reject(looped, "It is part of a prerequisite loop.")
      remaining.length = 0
      break
    }
    accepted.push(next)
    done.add(next.id)
    remaining.splice(remaining.indexOf(next), 1)
  }
  return { accepted, rejected, order: accepted.map((course) => course.id) }
}

export function updateCourse(
  program: ProgramPlan,
  courseId: string,
  patch: Partial<ProgramCourse>
): ProgramPlan {
  return {
    ...program,
    courses: program.courses.map((course) =>
      course.id === courseId ? { ...course, ...patch, id: course.id } : course
    ),
    updatedAt: Date.now(),
  }
}

export function addOptionalCourse(program: ProgramPlan, title: string, scope = ""): ProgramPlan {
  const cleanTitle = clean(title, 140)
  if (!cleanTitle) return program
  const maxNumber = program.courses.reduce((max, course) => {
    const n = Number(course.id.replace(/^c/, ""))
    return Number.isFinite(n) && n > max ? n : max
  }, program.courses.length)
  const course: ProgramCourse = {
    id: makeCourseId(maxNumber),
    title: cleanTitle,
    scope: clean(scope, 260) || "Optional course chosen by the learner.",
    level: program.goal.targetLevel || "advanced",
    modules: ["Not yet written"],
    prerequisites: [],
    optional: true,
  }
  return {
    ...program,
    courses: [...program.courses, course],
    order: [...program.order, course.id],
    updatedAt: Date.now(),
  }
}

export function dropOptionalCourse(program: ProgramPlan, courseId: string): ProgramPlan {
  const target = program.courses.find((course) => course.id === courseId)
  if (!target || !target.optional) return program
  const courses = program.courses
    .filter((course) => course.id !== courseId)
    .map((course) => ({
      ...course,
      prerequisites: course.prerequisites.filter((id) => id !== courseId),
    }))
  return {
    ...program,
    courses,
    order: courses.map((course) => course.id),
    updatedAt: Date.now(),
  }
}

export function setTargetLevel(program: ProgramPlan, level: string): ProgramPlan {
  const next = clean(level, 40) || program.goal.targetLevel
  return { ...program, goal: { ...program.goal, targetLevel: next }, updatedAt: Date.now() }
}

export function setPace(program: ProgramPlan, pace: number): ProgramPlan {
  const value = Number.isInteger(pace) ? Math.min(14, Math.max(1, pace)) : program.pace
  return { ...program, pace: value, updatedAt: Date.now() }
}

export function setCourseObjective(program: ProgramPlan, courseId: string, objective: string): ProgramPlan {
  const value = clean(objective, 260)
  return {
    ...program,
    courses: program.courses.map((course) =>
      course.id === courseId
        ? { ...course, objective: value || undefined }
        : course
    ),
    updatedAt: Date.now(),
  }
}

export function scorePlacement(program: ProgramPlan, answers: number[]): PlacementResult {
  const questions = program.placement.questions
  const total = questions.length
  const score = questions.reduce(
    (sum, question, index) => sum + (answers[index] === question.answer ? 1 : 0),
    0
  )
  const passed = total > 0 && score >= Math.ceil((total * 2) / 3)
  const first = program.courses[0]
  const second = program.courses[1]
  return {
    answers: questions.map((_, index) => (typeof answers[index] === "number" ? answers[index] : -1)),
    score,
    total,
    passed,
    skippedCourseIds: passed && first ? [first.id] : [],
    startCourseId: passed && second ? second.id : first?.id ?? null,
  }
}

export function applyPlacementResult(program: ProgramPlan, answers: number[]): ProgramPlan {
  return {
    ...program,
    placement: { ...program.placement, result: scorePlacement(program, answers) },
    updatedAt: Date.now(),
  }
}

export function programTitle(program: ProgramPlan, fallback = "My program"): string {
  return program.goal.subject.trim() || fallback
}

// Nodes for My Learning and the existing lesson view. Courses are the plan
// units; lesson bodies stay "not yet written" until round 14.
export function programToNodes(program: ProgramPlan, startCourseId?: string | null): MasteryNode[] {
  const startId = startCourseId ?? program.placement.result?.startCourseId ?? program.courses[0]?.id
  const startIndex = Math.max(0, program.courses.findIndex((course) => course.id === startId))
  const skipped = new Set(program.placement.result?.skippedCourseIds ?? [])
  return program.courses.map((course, index) => {
    if (skipped.has(course.id) || index < startIndex) {
      return { id: course.id, title: course.title, state: "mastered" as const, retries: 0 }
    }
    return {
      id: course.id,
      title: course.title,
      state: index === startIndex ? ("learning" as const) : ("not_started" as const),
      retries: 0,
    }
  })
}

export function buildProgramFirstTurn(program: ProgramPlan): ChatTurn {
  const startId = program.placement.result?.startCourseId ?? program.courses[0]?.id
  const startIndex = Math.max(0, program.courses.findIndex((course) => course.id === startId))
  const course = program.courses[startIndex] ?? program.courses[0]
  const skipped = new Set(program.placement.result?.skippedCourseIds ?? [])
  const nodes = programToNodes(program, course.id)
  const lines = [
    `**${programTitle(program)}**`,
    "",
    `**Course ${startIndex + 1} · ${course.title}**`,
    "",
    course.scope,
    "",
    `Level: ${course.level}. Pace: ${program.pace} lessons a week.`,
    "",
    "Modules in this course:",
    ...course.modules.map((module) => `- ${module}`),
    "",
    "Lesson bodies are not written yet. They open in the next round.",
  ]
  if (course.objective) lines.push("", `Your objective: ${course.objective}`)
  if (skipped.size > 0) {
    lines.push("", `Placement check: skipped ${skipped.size} course${skipped.size === 1 ? "" : "s"}.`)
  }
  return {
    role: "assistant",
    content: lines.join("\n"),
    meta: {
      milestones: program.courses.map((c) => c.title),
      nodes: nodes.map((node, index) => ({ index, state: node.state })),
      phase: "teach",
      checkNode: startIndex,
    },
  }
}

export function placementSummary(result: PlacementResult | null): string {
  if (!result) return "Placement check not taken yet."
  if (result.passed) {
    return `You scored ${result.score} of ${result.total}. You can skip the first course and start further in.`
  }
  return `You scored ${result.score} of ${result.total}. Start at the first course; you can revisit the basics.`
}
