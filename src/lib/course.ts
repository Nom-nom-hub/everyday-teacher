// Course writer: lessons, the course QA gate, and course-level prefetch rules.
// Pure rules plus one fetch wrapper so they can be tested without a browser.

import type { LessonDiagram, MasteryNode, QuickCheck, TeacherMeta } from "@/lib/mastery"
import type { ChatTurn } from "@/lib/sessions"
import type { ProgramCourse, ProgramPlan, ProgramResearchArea, ProgramGoal } from "@/lib/program"

export type CourseStatus = "not_written" | "writing" | "ready" | "thin"

export interface ProgramQAQIssue {
  code:
    | "module_without_lesson"
    | "missing_objective"
    | "missing_check"
    | "missing_section"
    | "bad_diagram"
    | "order_assumption"
    | "duplicate_lesson"
    | "thin_reading"
  message: string
}

export interface ProgramQA {
  ok: boolean
  issues: ProgramQAQIssue[]
  attempts: number
  checkedAt?: number
}

export interface ProgramLesson {
  id: string
  module: string
  title: string
  objective: string
  prerequisites: string
  introduction: string
  explanation: string
  workedExample: string
  diagram?: LessonDiagram
  guidedPractice: string
  independentPractice: string
  knowledgeCheck?: QuickCheck
  mistakes: string[]
  summary: string
  furtherReading: string[]
  evidenceTask: string
}

function clean(value: unknown, max = 2000): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : ""
}

function text(value: unknown, max = 2000): string {
  // Keep paragraph breaks in lesson prose.
  if (typeof value !== "string") return ""
  return value.replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").trim().slice(0, max)
}

export function teacherVoiceFor(subject: string, courseTitle = ""): string {
  const key = `${subject} ${courseTitle}`.toLowerCase()
  if (/electr|circuit|power|electronic|engineering|voltage|signal/.test(key)) {
    return "Electrical engineering voice: use circuits, components, standards and units. Name volts, amps, ohms and safety limits exactly."
  }
  if (/math|algebra|calculus|statistic|geometry|proof|number/.test(key)) {
    return "Mathematics voice: use proof and precision. Define each symbol, show each step and say why it follows."
  }
  if (/literature|poetry|novel|english|writing|reading|essay/.test(key)) {
    return "Literature voice: use close reading. Quote short passages, point to specific words and explain the meaning."
  }
  if (/chem|physic|biolog|science/.test(key)) {
    return "Science voice: name the system, the measured quantity and the unit, and separate evidence from a guess."
  }
  return "Field voice: use the tools, examples, standards and exact terms of this subject."
}

function normalizeDiagram(input: any): LessonDiagram | undefined {
  if (!input || typeof input !== "object") return undefined
  const kind = input.kind === "steps" || input.kind === "parts" || input.kind === "compare" ? input.kind : null
  const title = clean(input.title, 160)
  const items = Array.isArray(input.items)
    ? input.items
        .map((item: any) =>
          item && typeof item === "object"
            ? { label: clean(item.label, 120), detail: clean(item.detail, 180) || undefined }
            : { label: clean(item, 120) }
        )
        .filter((item: any) => item.label)
        .slice(0, 5)
    : []
  if (!kind || !title || items.length < 2) return undefined
  return { kind, title, items }
}

function normalizeKnowledgeCheck(input: any): QuickCheck | undefined {
  if (!input || typeof input !== "object") return undefined
  const question = clean(input.question, 300)
  const options = Array.isArray(input.options)
    ? input.options.map((o: any) => clean(o, 160)).filter(Boolean).slice(0, 3)
    : []
  const answer = typeof input.answer === "number" && Number.isInteger(input.answer) ? input.answer : -1
  const feedback = clean(input.feedback ?? input.why, 400)
  if (!question || options.length < 2 || options.length > 3 || answer < 0 || answer >= options.length) {
    return undefined
  }
  return { question, options, answer, feedback }
}

export function normalizeProgramLesson(input: any, moduleTitle = "", index = 0): ProgramLesson {
  const raw = input && typeof input === "object" ? input : {}
  const mistakes = Array.isArray(raw.mistakes)
    ? raw.mistakes.map((m: any) => clean(m, 220)).filter(Boolean).slice(0, 2)
    : []
  const furtherReading = Array.isArray(raw.furtherReading)
    ? raw.furtherReading.map((r: any) => clean(r, 180)).filter(Boolean).slice(0, 4)
    : []
  return {
    id: clean(raw.id, 60) || `l${index + 1}`,
    module: clean(raw.module, 140) || clean(moduleTitle, 140),
    title: clean(raw.title, 160) || clean(moduleTitle, 160),
    objective: clean(raw.objective, 320),
    prerequisites: clean(raw.prerequisites, 400),
    introduction: text(raw.introduction, 1400),
    explanation: text(raw.explanation, 1800),
    workedExample: text(raw.workedExample, 1400),
    diagram: normalizeDiagram(raw.diagram),
    guidedPractice: text(raw.guidedPractice, 1000),
    independentPractice: text(raw.independentPractice, 1000),
    knowledgeCheck: normalizeKnowledgeCheck(raw.knowledgeCheck ?? raw.quickCheck),
    mistakes,
    summary: text(raw.summary, 900),
    furtherReading,
    evidenceTask: clean(raw.evidenceTask ?? raw.checkTask, 500),
  }
}

export function normalizeCourseStatus(value: unknown): CourseStatus {
  return value === "writing" || value === "ready" || value === "thin" ? value : "not_written"
}

export function normalizeCourseQA(input: any): ProgramQA | undefined {
  if (!input || typeof input !== "object") return undefined
  const issues: ProgramQAQIssue[] = Array.isArray(input.issues)
    ? input.issues
        .map((item: any) => ({
          code: (typeof item?.code === "string" ? item.code : "missing_section") as ProgramQAQIssue["code"],
          message: clean(item?.message, 300),
        }))
        .filter((item: ProgramQAQIssue) => item.message)
        .slice(0, 12)
    : []
  return {
    ok: input.ok === true && issues.length === 0,
    issues,
    attempts: typeof input.attempts === "number" && input.attempts >= 1 ? input.attempts : 1,
    ...(typeof input.checkedAt === "number" ? { checkedAt: input.checkedAt } : {}),
  }
}

export function normalizeCourseLessons(input: any, modules: string[] = []): ProgramLesson[] {
  if (!Array.isArray(input)) return []
  const lessons: ProgramLesson[] = []
  for (let i = 0; i < input.length && i < 12; i++) {
    const lesson = normalizeProgramLesson(input[i], modules[i] ?? "", i)
    if (!lesson.title && !lesson.objective && !lesson.introduction) continue
    lessons.push(lesson)
  }
  return lessons
}

const READING_PLACEHOLDER =
  /\b(tbd|to be determined|n\/a|none|various|various sources|online resources?|the internet|wikipedia|youtube|google|some book|placeholder|unknown|example\.com|fake)\b/i

function validReading(item: string): boolean {
  const value = item.trim()
  if (value.length < 6) return false
  if (READING_PLACEHOLDER.test(value)) return false
  if (/^https?:\/\//i.test(value)) return false
  if (!/[a-z]{3,}/i.test(value)) return false
  if (value.split(/\s+/).filter(Boolean).length < 2) return false
  return true
}

// The course QA gate. A course is never handed to the learner unless it passes.
export function validateCourse(course: ProgramCourse): { ok: boolean; issues: ProgramQAQIssue[] } {
  const issues: ProgramQAQIssue[] = []
  const lessons = course.lessons ?? []
  const add = (code: ProgramQAQIssue["code"], message: string) => {
    if (!issues.some((i) => i.message === message)) issues.push({ code, message })
  }

  // Every module must have at least one lesson.
  for (const module of course.modules) {
    const covered = lessons.some(
      (lesson) => lesson.module.trim().toLowerCase() === module.trim().toLowerCase()
    )
    if (!covered) add("module_without_lesson", `Module "${module}" has no lesson yet.`)
  }
  if (lessons.length === 0) add("module_without_lesson", "This course has no lessons yet.")

  // Every lesson needs an objective and a check.
  lessons.forEach((lesson, index) => {
    const label = lesson.title || `Lesson ${index + 1}`
    if (lesson.objective.trim().length < 8) {
      add("missing_objective", `Lesson "${label}" has no clear objective.`)
    }
    if (!lesson.knowledgeCheck || !lesson.evidenceTask.trim()) {
      add("missing_check", `Lesson "${label}" has no knowledge check or evidence task.`)
    }
    if (!lesson.knowledgeCheck?.feedback?.trim()) {
      add("missing_check", `Lesson "${label}" knowledge check has no explanation of the answer.`)
    }
    if (!lesson.prerequisites.trim()) add("missing_section", `Lesson "${label}" does not say what you need to know first.`)
    if (!lesson.introduction.trim()) add("missing_section", `Lesson "${label}" has no introduction.`)
    if (lesson.explanation.trim().length < 40) add("missing_section", `Lesson "${label}" explanation is too thin.`)
    if (!lesson.workedExample.trim()) add("missing_section", `Lesson "${label}" has no worked example.`)
    if (!lesson.guidedPractice.trim()) add("missing_section", `Lesson "${label}" has no guided practice.`)
    if (!lesson.independentPractice.trim()) add("missing_section", `Lesson "${label}" has no independent practice.`)
    if (lesson.mistakes.filter(Boolean).length < 2) add("missing_section", `Lesson "${label}" needs two common mistakes.`)
    if (!lesson.summary.trim()) add("missing_section", `Lesson "${label}" has no summary.`)
    if (!lesson.diagram) add("bad_diagram", `Lesson "${label}" has no diagram with parts or steps.`)
    const readings = lesson.furtherReading.filter(validReading)
    if (readings.length === 0) {
      add("thin_reading", `Lesson "${label}" reading list has no real named source.`)
    }
    if (lesson.diagram && (lesson.diagram.items.length < 2 || !lesson.diagram.title.trim())) {
      add("bad_diagram", `Lesson "${label}" diagram needs a title and at least two parts or steps.`)
    }
  })

  // No duplicate lessons (same title or same objective).
  const titles = new Set<string>()
  const objectives = new Set<string>()
  lessons.forEach((lesson, index) => {
    const title = lesson.title.trim().toLowerCase()
    const objective = lesson.objective.trim().toLowerCase()
    if (title && titles.has(title)) {
      add("duplicate_lesson", `Lesson "${lesson.title}" appears more than once.`)
    }
    if (objective && objectives.has(objective)) {
      add("duplicate_lesson", `Two lessons share the same objective: "${lesson.objective.slice(0, 80)}".`)
    }
    if (title) titles.add(title)
    if (objective) objectives.add(objective)
    // Duplicate check should keep names in order; index only for messages.
    void index
  })

  // No lesson assumes something a later lesson teaches.
  lessons.forEach((lesson, index) => {
    const prereq = lesson.prerequisites.toLowerCase()
    if (!prereq) return
    lessons.slice(index + 1).forEach((later) => {
      const laterTitle = later.title.trim().toLowerCase()
      if (laterTitle.length >= 4 && prereq.includes(laterTitle)) {
        add(
          "order_assumption",
          `Lesson "${lesson.title}" assumes "${later.title}", which a later lesson teaches.`
        )
      }
    })
  })

  return { ok: issues.length === 0, issues }
}

export function findCourse(program: ProgramPlan, courseId: string): { course: ProgramCourse; index: number } | null {
  const index = program.courses.findIndex((course) => course.id === courseId)
  if (index < 0) return null
  return { course: program.courses[index], index }
}

// Replace one course only. Every other course object stays exactly as it was.
export function replaceCourse(program: ProgramPlan, courseId: string, nextCourse: ProgramCourse): ProgramPlan {
  return {
    ...program,
    courses: program.courses.map((course) => (course.id === courseId ? nextCourse : course)),
    updatedAt: Date.now(),
  }
}

export function patchCourse(program: ProgramPlan, courseId: string, patch: Partial<ProgramCourse>): ProgramPlan {
  return {
    ...program,
    courses: program.courses.map((course) =>
      course.id === courseId ? { ...course, ...patch, id: course.id } : course
    ),
    updatedAt: Date.now(),
  }
}

export function nextCourseId(program: ProgramPlan, courseId: string): string | null {
  const index = program.courses.findIndex((course) => course.id === courseId)
  if (index < 0 || index + 1 >= program.courses.length) return null
  return program.courses[index + 1].id
}

export interface PrefetchTarget {
  lessonIndex: number | null
  courseId: string | null
}

// After lesson N is shown, what should be written in the background?
// - the next lesson in this course, if the course is only part written
// - the next course, when this course is one lesson from finished
export function prefetchTargets(
  program: ProgramPlan,
  courseId: string,
  lessonIndex: number
): PrefetchTarget {
  const found = findCourse(program, courseId)
  if (!found) return { lessonIndex: null, courseId: null }
  const { course } = found
  const lessons = course.lessons ?? []
  const nextLesson = lessonIndex + 1
  if (nextLesson < course.modules.length && !lessons[nextLesson]) {
    return { lessonIndex: nextLesson, courseId: null }
  }
  // One lesson from finished: this is the second-to-last lesson (or last for one-lesson courses).
  const nearEnd = course.modules.length <= 1 || lessonIndex >= course.modules.length - 2
  if (nearEnd) {
    const nextId = nextCourseId(program, courseId)
    if (nextId) {
      const next = findCourse(program, nextId)?.course
      if (next && (next.status ?? "not_written") === "not_written") {
        return { lessonIndex: null, courseId: nextId }
      }
    }
  }
  return { lessonIndex: null, courseId: null }
}

export function courseLessonNodes(course: ProgramCourse, currentIndex = 0): MasteryNode[] {
  const lessons = course.lessons ?? []
  return lessons.map((lesson, index) => ({
    id: `${course.id}-l${index + 1}`,
    title: lesson.title || `Lesson ${index + 1}`,
    state: index < currentIndex ? "mastered" : index === currentIndex ? "learning" : "not_started",
    retries: 0,
  }))
}

export function lessonMarkdown(
  program: ProgramPlan,
  course: ProgramCourse,
  lesson: ProgramLesson,
  lessonIndex: number
): string {
  const courseIndex = program.courses.findIndex((c) => c.id === course.id)
  const total = course.lessons?.length ?? 0
  const lines = [
    `**Course ${courseIndex + 1} · ${course.title} · Lesson ${lessonIndex + 1} of ${total}**`,
    "",
    `### ${lesson.title}`,
    "",
    "**What you will be able to do**",
    lesson.objective,
    "",
    "**What you need to know first**",
    lesson.prerequisites,
    "",
    "**Introduction**",
    lesson.introduction,
    "",
    "**Explanation**",
    lesson.explanation,
    "",
    "**Worked example**",
    lesson.workedExample,
    "",
    "**Guided practice**",
    lesson.guidedPractice,
    "",
    "**Independent practice**",
    lesson.independentPractice,
    "",
    "**Two common mistakes**",
    ...lesson.mistakes.slice(0, 2).map((mistake) => `- ${mistake}`),
    "",
    "**Summary**",
    lesson.summary,
    "",
    "**Further reading**",
    ...lesson.furtherReading.map((source) => `- ${source}`),
  ]
  return lines.join("\n")
}

export function buildLessonTurn(
  program: ProgramPlan,
  course: ProgramCourse,
  lessonIndex: number,
  previousNodes?: MasteryNode[]
): ChatTurn {
  const lessons = course.lessons ?? []
  const lesson = lessons[lessonIndex]
  const nodes =
    previousNodes && previousNodes.length === lessons.length
      ? previousNodes.map((node, index) =>
          index === lessonIndex
            ? { ...node, state: "learning" as const }
            : index < lessonIndex
              ? { ...node, state: node.state === "mastered" ? ("mastered" as const) : ("mastered" as const) }
              : { ...node, state: index === lessonIndex ? ("learning" as const) : ("not_started" as const) }
        )
      : courseLessonNodes(course, lessonIndex)
  const meta: TeacherMeta = {
    milestones: lessons.map((item) => item.title),
    nodes: nodes.map((node, index) => ({ index, state: node.state })),
    phase: "check",
    checkNode: lessonIndex,
    quickCheck: lesson?.knowledgeCheck,
    checkTask: lesson?.evidenceTask,
    diagram: lesson?.diagram,
    programLesson: { courseId: course.id, lessonIndex },
  }
  return {
    role: "assistant",
    content: lesson
      ? lessonMarkdown(program, course, lesson, lessonIndex)
      : "This lesson is not written yet.",
    meta,
  }
}

export interface CourseOutlineModule {
  index: number
  title: string
  objective: string
  status: "written" | "remaining"
}

export interface WrittenCourseContext {
  id: string
  title: string
  scope: string
  lessons: string[]
}

export interface LessonFixedContext {
  moduleObjective: string
  courseOutline: {
    id: string
    title: string
    scope: string
    level: string
    modules: CourseOutlineModule[]
  }
  remainingModules: { index: number; title: string; objective: string }[]
  coursesAlreadyWritten: WrittenCourseContext[]
}

export function moduleObjectiveFor(course: ProgramCourse, moduleTitle: string, moduleIndex: number): string {
  const action = course.level === "professional" ? "apply" : course.level === "beginner" ? "describe and use" : "explain and apply"
  const fullScope = course.scope.trim().replace(/\s+/g, " ")
  const shortScope =
    fullScope.length > 80 ? `${fullScope.slice(0, 77).replace(/\s+\S*$/, "")}…` : fullScope
  const scope = shortScope ? ` within ${shortScope}` : ""
  const line = `By the end, you can ${action} ${moduleTitle}${scope} (${course.title}, module ${moduleIndex + 1}).`
  return line.length > 300 ? `${line.slice(0, 297).replace(/\s+\S*$/, "")}…` : line
}

// Fixed context sent with every lesson request: the whole course outline,
// the modules still missing, and the courses already written.
export function buildLessonContext(
  program: ProgramPlan,
  course: ProgramCourse,
  moduleIndex: number
): LessonFixedContext {
  const modules: CourseOutlineModule[] = course.modules.map((title, index) => ({
    index,
    title,
    objective: moduleObjectiveFor(course, title, index),
    status: index < moduleIndex ? "written" : "remaining",
  }))
  const courseAt = program.courses.findIndex((c) => c.id === course.id)
  const coursesAlreadyWritten: WrittenCourseContext[] = program.courses
    .filter((c, index) => c.id !== course.id && (courseAt < 0 || index < courseAt) && c.status === "ready")
    .map((c) => ({
      id: c.id,
      title: c.title,
      scope: c.scope,
      lessons: (c.lessons ?? []).map((lesson) => lesson.title),
    }))
  return {
    moduleObjective:
      modules[moduleIndex]?.objective ??
      `By the end, you can explain ${course.modules[moduleIndex] ?? course.title}.`,
    courseOutline: {
      id: course.id,
      title: course.title,
      scope: course.scope,
      level: course.level,
      modules,
    },
    remainingModules: modules
      .filter((m) => m.index >= moduleIndex)
      .map((m) => ({ index: m.index, title: m.title, objective: m.objective })),
    coursesAlreadyWritten,
  }
}

// Writer-side checks, separate from the course QA gate. A lesson that fails
// these is rewritten once before the whole course goes to QA.
function lessonProblems(lesson: ProgramLesson, moduleTitle: string, prior: ProgramLesson[]): ProgramQAQIssue[] {
  const problems: ProgramQAQIssue[] = []
  const add = (code: ProgramQAQIssue["code"], message: string) => {
    if (!problems.some((p) => p.message === message)) problems.push({ code, message })
  }
  const label = moduleTitle
  if (lesson.objective.trim().length < 8) {
    add("missing_objective", `Lesson for module "${label}" needs a measurable objective that starts with "By the end, you can ...".`)
  }
  if (
    !lesson.knowledgeCheck ||
    !lesson.knowledgeCheck.question.trim() ||
    lesson.knowledgeCheck.options.length < 2 ||
    typeof lesson.knowledgeCheck.answer !== "number" ||
    !lesson.knowledgeCheck.feedback?.trim()
  ) {
    add(
      "missing_check",
      `Lesson for module "${label}" needs a knowledgeCheck with the answer and feedback explaining why the answer is right.`
    )
  }
  if (!lesson.evidenceTask.trim()) {
    add("missing_check", `Lesson for module "${label}" needs an evidenceTask in the learner's own words.`)
  }
  if (!lesson.prerequisites.trim()) {
    add("missing_section", `Lesson for module "${label}" must say what the learner needs to know first.`)
  }
  if (!lesson.introduction.trim()) {
    add("missing_section", `Lesson for module "${label}" needs an introduction.`)
  }
  if (lesson.explanation.trim().length < 40) {
    add("missing_section", `Lesson for module "${label}" needs a plain-words explanation.`)
  }
  if (!lesson.workedExample.trim()) {
    add("missing_section", `Lesson for module "${label}" needs a worked example with real numbers or details.`)
  }
  if (!lesson.guidedPractice.trim()) {
    add("missing_section", `Lesson for module "${label}" needs guided practice.`)
  }
  if (!lesson.independentPractice.trim()) {
    add("missing_section", `Lesson for module "${label}" needs independent practice.`)
  }
  if (lesson.mistakes.filter(Boolean).length < 2) {
    add("missing_section", `Lesson for module "${label}" needs two common mistakes.`)
  }
  if (!lesson.summary.trim()) {
    add("missing_section", `Lesson for module "${label}" needs a short summary.`)
  }
  if (!lesson.diagram) {
    add("bad_diagram", `Lesson for module "${label}" needs a diagram with parts or steps.`)
  }
  if (lesson.furtherReading.filter(validReading).length === 0) {
    add("thin_reading", `Lesson for module "${label}" needs a real named reading source.`)
  }
  if (prior.some((p) => p.title.trim().toLowerCase() === lesson.title.trim().toLowerCase())) {
    add("duplicate_lesson", `Lesson for module "${label}" repeats an earlier title; write it about module "${label}" only.`)
  }
  if (
    lesson.objective.trim() &&
    prior.some((p) => p.objective.trim().toLowerCase() === lesson.objective.trim().toLowerCase())
  ) {
    add("duplicate_lesson", `Lesson for module "${label}" repeats an earlier objective; teach module "${label}" instead.`)
  }
  return problems
}

export interface LessonRequestContext extends Partial<LessonFixedContext> {
  program: ProgramPlan
  course: ProgramCourse
  moduleIndex: number
  moduleTitle: string
  attempt: number
  feedback: ProgramQAQIssue[]
  previous: ProgramLesson[]
}

export async function requestCourseLesson(ctx: LessonRequestContext): Promise<any> {
  const { loadAIConfig, loadLearnerProfile } = await import("@/lib/ai/client-config")
  const fixed = buildLessonContext(ctx.program, ctx.course, ctx.moduleIndex)
  const res = await fetch("/api/advisor", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      programStage: "lesson",
      goal: ctx.program.goal,
      research: ctx.program.research,
      course: ctx.course,
      courseTitles: ctx.program.courses.map((c) => c.title),
      moduleIndex: ctx.moduleIndex,
      moduleTitle: ctx.moduleTitle,
      moduleObjective: ctx.moduleObjective ?? fixed.moduleObjective,
      courseOutline: ctx.courseOutline ?? fixed.courseOutline,
      remainingModules: ctx.remainingModules ?? fixed.remainingModules,
      coursesAlreadyWritten: ctx.coursesAlreadyWritten ?? fixed.coursesAlreadyWritten,
      lessonIndex: ctx.moduleIndex,
      lessonTitles: ctx.course.lessons?.map((l) => l.title) ?? [],
      previousLessons: ctx.previous.map((l) => ({ title: l.title, objective: l.objective, module: l.module })),
      teacherVoice: ctx.course.teacherVoice || teacherVoiceFor(ctx.program.goal.subject, ctx.course.title),
      attempt: ctx.attempt,
      qaFeedback: ctx.feedback.map((issue) => issue.message),
      aiConfig: loadAIConfig(),
      profile: loadLearnerProfile(),
    }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || data?.error) throw new Error(data?.error || "The lesson writer could not be reached.")
  const content: string = data?.choices?.[0]?.message?.content ?? ""
  return parseLessonJson(content)
}

function parseLessonJson(raw: string): any {
  if (!raw) return null
  const stripped = raw.replace(/```(?:json)?/gi, "").trim()
  const tryParse = (value: string) => {
    try {
      return JSON.parse(value)
    } catch {
      return null
    }
  }
  const direct = tryParse(stripped)
  if (direct && typeof direct === "object") return direct.lesson ?? direct
  const start = stripped.indexOf("{")
  const end = stripped.lastIndexOf("}")
  if (start >= 0 && end > start) {
    const sliced = tryParse(stripped.slice(start, end + 1))
    if (sliced && typeof sliced === "object") return sliced.lesson ?? sliced
  }
  return null
}

export interface WriteCourseOptions {
  program: ProgramPlan
  courseId: string
  requestLesson?: (ctx: LessonRequestContext) => Promise<any>
  onProgress?: (line: string) => void
  onProgram?: (program: ProgramPlan) => void
  // Always merge into the latest saved plan so two courses written at once
  // never overwrite each other.
  getProgram?: () => ProgramPlan
  subject?: string
}

export interface WriteCourseResult {
  ok: boolean
  program: ProgramPlan
  course: ProgramCourse
  qa: ProgramQA
  attempts: number
}

// Write one course: one lesson per module, then the QA gate. A failed course
// is written once more; a second failure is kept as "thin" with plain issues.
export async function writeCourseWith(options: WriteCourseOptions): Promise<WriteCourseResult> {
  const request = options.requestLesson ?? requestCourseLesson
  const originalFound = findCourse(options.program, options.courseId)
  if (!originalFound) {
    const emptyQA: ProgramQA = { ok: false, issues: [], attempts: 0 }
    const fallback: ProgramCourse = {
      id: options.courseId,
      title: "Unknown course",
      scope: "",
      level: "beginner",
      modules: [],
      prerequisites: [],
      optional: false,
    }
    return { ok: false, program: options.program, course: fallback, qa: emptyQA, attempts: 0 }
  }
  const original = originalFound.course
  const voice = original.teacherVoice || teacherVoiceFor(options.subject || options.program.goal.subject, original.title)
  const readDepartment = (raw: any): string =>
    typeof raw?.department === "string" ? raw.department.replace(/\s+/g, " ").trim().slice(0, 100) : ""
  let department = original.department || ""
  let program = options.program
  const getLatest = () => options.getProgram?.() ?? program
  const commitCourse = (nextProgram: ProgramPlan): ProgramPlan => {
    const base = getLatest()
    const nextCourse = findCourse(nextProgram, original.id)?.course
    if (!nextCourse) return base
    const merged = replaceCourse(base, original.id, nextCourse)
    program = merged
    options.onProgram?.(merged)
    return merged
  }
  commitCourse(
    patchCourse(program, original.id, {
      status: "writing",
      lessons: [],
      qa: undefined,
      teacherVoice: voice,
    })
  )
  let feedback: ProgramQAQIssue[] = []

  for (let attempt = 1; attempt <= 2; attempt++) {
    const lessons: ProgramLesson[] = []
    for (let i = 0; i < original.modules.length; i++) {
      const moduleTitle = original.modules[i]
      options.onProgress?.(
        `Writing Course ${originalFound.index + 1}: lesson ${i + 1} of ${original.modules.length} — ${moduleTitle}`
      )
      const courseNow = { ...original, teacherVoice: voice, ...(department ? { department } : {}) }
      const fixed = buildLessonContext(getLatest(), courseNow, i)
      let raw: any = null
      try {
        raw = await request({
          program: getLatest(),
          course: courseNow,
          moduleIndex: i,
          moduleTitle,
          attempt,
          feedback,
          previous: lessons,
          ...fixed,
        })
      } catch (err) {
        raw = null
        void err
      }
      const rawDepartment = readDepartment(raw)
      if (rawDepartment) department = rawDepartment
      let lesson: ProgramLesson = { ...normalizeProgramLesson(raw, moduleTitle, i), module: moduleTitle }
      const firstProblems = lessonProblems(lesson, moduleTitle, lessons)
      if (firstProblems.length > 0) {
        // Rewrite this lesson once with its own module context before the
        // course goes to QA. This keeps late lessons as complete as the first.
        let retryRaw: any = null
        try {
          retryRaw = await request({
            program: getLatest(),
            course: courseNow,
            moduleIndex: i,
            moduleTitle,
            attempt,
            feedback: [...feedback, ...firstProblems],
            previous: lessons,
            ...buildLessonContext(getLatest(), courseNow, i),
          })
        } catch (err) {
          retryRaw = null
          void err
        }
        const retryDepartment = readDepartment(retryRaw)
        if (retryDepartment) department = retryDepartment
        const retryLesson: ProgramLesson = { ...normalizeProgramLesson(retryRaw, moduleTitle, i), module: moduleTitle }
        if (lessonProblems(retryLesson, moduleTitle, lessons).length <= firstProblems.length) {
          lesson = retryLesson
        }
      }
      lessons.push(lesson)
      commitCourse(
        patchCourse(getLatest(), original.id, {
          status: "writing",
          lessons: [...lessons],
          qa: { ok: false, issues: [], attempts: attempt },
          ...(department ? { department } : {}),
        })
      )
    }
    const latest = findCourse(getLatest(), original.id)?.course ?? original
    const candidate: ProgramCourse = {
      ...latest,
      lessons,
      status: "ready",
      teacherVoice: voice,
      ...(department ? { department } : {}),
    }
    const validation = validateCourse(candidate)
    const qa: ProgramQA = {
      ok: validation.ok,
      issues: validation.issues,
      attempts: attempt,
      checkedAt: Date.now(),
    }
    if (qa.ok) {
      const ready: ProgramCourse = { ...candidate, status: "ready", qa }
      program = commitCourse(replaceCourse(getLatest(), original.id, ready))
      return { ok: true, program, course: ready, qa, attempts: attempt }
    }
    feedback = validation.issues
    if (attempt === 1) {
      options.onProgress?.(
        `Course check found ${feedback.length} gap${feedback.length === 1 ? "" : "s"}. Writing the course again once…`
      )
      commitCourse(
        patchCourse(getLatest(), original.id, {
          status: "writing",
          lessons: [],
          qa: undefined,
          teacherVoice: voice,
          ...(department ? { department } : {}),
        })
      )
    } else {
      // Never ship a thin course. Keep the issues in plain words.
      const thin: ProgramCourse = {
        ...latest,
        lessons: [],
        status: "thin",
        qa: { ...qa, ok: false },
        teacherVoice: voice,
        ...(department ? { department } : {}),
      }
      program = commitCourse(replaceCourse(getLatest(), original.id, thin))
      return { ok: false, program, course: thin, qa: thin.qa!, attempts: 2 }
    }
  }
  const latest = findCourse(getLatest(), original.id)?.course ?? original
  const qa: ProgramQA = { ok: false, issues: feedback, attempts: 2 }
  return { ok: false, program, course: latest, qa, attempts: 2 }
}

export function courseStatusLabel(course: ProgramCourse): string {
  const status = course.status ?? "not_written"
  if (status === "ready") {
    return `${course.lessons?.length ?? 0} lesson${(course.lessons?.length ?? 0) === 1 ? "" : "s"} ready`
  }
  if (status === "writing") return "Writing…"
  if (status === "thin") return "Thin — needs more depth"
  return "Not written yet"
}
