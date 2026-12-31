import { describe, it, expect, vi } from "vitest"
import {
  buildLessonTurn,
  normalizeProgramLesson,
  prefetchTargets,
  replaceCourse,
  teacherVoiceFor,
  validateCourse,
  writeCourseWith,
} from "@/lib/course"
import { normalizeProgram, type ProgramCourse, type ProgramPlan } from "@/lib/program"

function validLesson(title: string, module: string, index = 0) {
  return normalizeProgramLesson(
    {
      title,
      objective: `By the end, you can explain ${title} with Ohm's law.`,
      prerequisites: "You need basic multiplication and the idea of charge.",
      introduction: "Current is the flow of charge through a wire.",
      explanation:
        "Current measures how much charge passes a point each second. One ampere is one coulomb each second. Resistance slows the flow, and voltage pushes it. Use Ohm's law to link them.",
      workedExample:
        "A 12 V battery is connected to a 4 ohm resistor. I = V / R = 12 / 4 = 3 A. So 3 amperes flow through the resistor.",
      diagram: {
        kind: "steps",
        title: "Ohm's law",
        items: [
          { label: "Voltage", detail: "12 V" },
          { label: "Resistance", detail: "4 ohm" },
          { label: "Current", detail: "3 A" },
        ],
      },
      guidedPractice: "If V = 9 V and R = 3 ohm, divide 9 by 3 to get 3 A.",
      independentPractice: "A 6 V source drives a 2 ohm resistor. Find the current.",
      knowledgeCheck: {
        question: "What is the unit of current?",
        options: ["Ampere", "Volt", "Ohm"],
        answer: 0,
        feedback: "Current is measured in amperes. Volts measure voltage and ohms measure resistance.",
      },
      mistakes: ["Swapping volts and ohms in the formula.", "Forgetting to write the unit A."],
      summary: "Ohm's law links voltage, current and resistance as V = I R. Divide voltage by resistance to get current.",
      furtherReading: ["Floyd — Principles of Electric Circuits", "IEEE"],
      evidenceTask: "Explain in your own words how to find current from voltage and resistance.",
    },
    module,
    index
  )
}

function makeCourse(overrides: Partial<ProgramCourse> = {}): ProgramCourse {
  const modules = overrides.modules ?? ["Voltage and current", "Ohm's law"]
  const lessons = overrides.lessons ?? modules.map((m, i) => validLesson(m, m, i))
  return {
    id: "c1",
    title: "Circuit Basics",
    scope: "Voltage, current and resistance.",
    level: "beginner",
    modules,
    prerequisites: [],
    optional: false,
    lessons,
    status: "ready",
    ...overrides,
  }
}

function makeProgram(courses: ProgramCourse[]): ProgramPlan {
  return normalizeProgram({
    id: "p1",
    goal: { subject: "Electrical engineering", startLevel: "beginner", targetLevel: "advanced", why: "", time: "" },
    research: [{ area: "Circuits", standards: ["IEEE"] }],
    courses,
    order: courses.map((c) => c.id),
    rejected: [],
    placement: { questions: [], result: null },
    pace: 3,
    createdAt: 1,
    updatedAt: 1,
  })!
}

describe("course QA gate", () => {
  it("passes a real course with one lesson per module and every required part", () => {
    const result = validateCourse(makeCourse())
    expect(result).toEqual({ ok: true, issues: [] })
  })

  it("fails when a module has no lesson", () => {
    const course = makeCourse({ lessons: [validLesson("Voltage and current", "Voltage and current", 0)] })
    const result = validateCourse(course)
    expect(result.ok).toBe(false)
    expect(result.issues.some((i) => i.code === "module_without_lesson" && i.message.includes("Ohm's law"))).toBe(true)
  })

  it("fails when a lesson lacks an objective or a check", () => {
    const lesson = validLesson("Ohm's law", "Ohm's law", 1)
    const course = makeCourse({
      lessons: [validLesson("Voltage and current", "Voltage and current", 0), { ...lesson, objective: "", knowledgeCheck: undefined }],
    })
    const result = validateCourse(course)
    expect(result.ok).toBe(false)
    expect(result.issues.some((i) => i.code === "missing_objective")).toBe(true)
    expect(result.issues.some((i) => i.code === "missing_check")).toBe(true)
  })

  it("still fails a late lesson with no knowledge check", () => {
    const modules = ["A", "B", "C", "D", "E", "F"]
    const lessons = modules.map((m, i) => validLesson(m, m, i))
    lessons[5] = { ...lessons[5], knowledgeCheck: undefined }
    const result = validateCourse(makeCourse({ modules, lessons }))
    expect(result.ok).toBe(false)
    expect(
      result.issues.some((i) => i.code === "missing_check" && i.message.includes("\"F\""))
    ).toBe(true)
  })

  it("fails an order assumption, duplicate lessons, a thin reading list and a missing diagram", () => {
    const first = validLesson("Voltage and current", "Voltage and current", 0)
    const second = validLesson("Ohm's law", "Ohm's law", 1)
    const broken = {
      ...first,
      prerequisites: "You need Ohm's law first.",
      furtherReading: ["TBD", "Wikipedia"],
      diagram: undefined,
    }
    const duplicate = { ...second, title: first.title, objective: first.objective }
    const course = makeCourse({ lessons: [broken, second, duplicate] })
    const result = validateCourse(course)
    expect(result.ok).toBe(false)
    expect(result.issues.some((i) => i.code === "order_assumption")).toBe(true)
    expect(result.issues.some((i) => i.code === "duplicate_lesson")).toBe(true)
    expect(result.issues.some((i) => i.code === "thin_reading")).toBe(true)
    expect(result.issues.some((i) => i.code === "bad_diagram")).toBe(true)
  })
})

describe("course prefetch rules", () => {
  const courses = [
    makeCourse({ id: "c1", modules: ["A", "B", "C", "D"], lessons: ["A", "B", "C", "D"].map((m, i) => validLesson(m, m, i)) }),
    makeCourse({ id: "c2", modules: ["E", "F"], lessons: [], status: "not_written" }),
    makeCourse({ id: "c3", modules: ["G"], lessons: [], status: "not_written" }),
  ]
  const program = makeProgram(courses)

  it("prefetches the next lesson when a course is only part written", () => {
    const partial = makeProgram([
      makeCourse({ id: "c1", modules: ["A", "B"], lessons: [validLesson("A", "A", 0)], status: "writing" }),
      courses[1],
    ])
    expect(prefetchTargets(partial, "c1", 0)).toEqual({ lessonIndex: 1, courseId: null })
  })

  it("starts the next course in the background when this course is one lesson from finished", () => {
    expect(prefetchTargets(program, "c1", 1)).toEqual({ lessonIndex: null, courseId: null })
    expect(prefetchTargets(program, "c1", 2)).toEqual({ lessonIndex: null, courseId: "c2" })
    expect(prefetchTargets(program, "c1", 3)).toEqual({ lessonIndex: null, courseId: "c2" })
  })

  it("does not prefetch a course that is already written or a missing next course", () => {
    const ready = makeProgram([courses[0], { ...courses[1], status: "ready", lessons: [validLesson("E", "E", 0), validLesson("F", "F", 1)] }])
    expect(prefetchTargets(ready, "c1", 2).courseId).toBeNull()
    expect(prefetchTargets(program, "c3", 0).courseId).toBeNull()
  })

  it("turns a course lesson into a turn with its diagram, knowledge check and evidence task", () => {
    const turn = buildLessonTurn(program, courses[0], 1)
    expect(turn.content).toContain("What you will be able to do")
    expect(turn.content).toContain("Worked example")
    expect(turn.content).toContain("Two common mistakes")
    expect(turn.content).toContain("Further reading")
    expect(turn.meta?.diagram?.kind).toBe("steps")
    expect(turn.meta?.quickCheck?.feedback).toContain("amperes")
    expect(turn.meta?.checkTask).toContain("your own words")
    expect(turn.meta?.programLesson).toEqual({ courseId: "c1", lessonIndex: 1 })
  })
})

describe("rewritten-course isolation and writer", () => {
  it("rewrites one course without touching any other course", () => {
    const c1 = makeCourse({ id: "c1" })
    const c2 = makeCourse({ id: "c2", title: "DC Analysis" })
    const before = makeProgram([c1, c2])
    const untouched = before.courses[1]
    const changed = { ...c1, title: "Circuit Basics — deeper", status: "thin" as const }
    const after = replaceCourse(before, "c1", changed)
    expect(after.courses[0].title).toBe("Circuit Basics — deeper")
    expect(after.courses[1]).toBe(untouched)
    expect(after.courses[1]).toEqual(before.courses[1])
  })

  it("writes a course lesson by lesson and passes QA", async () => {
    const course = makeCourse({ modules: ["A", "B"], lessons: [], status: "not_written", qa: undefined })
    const program = makeProgram([course, makeCourse({ id: "c2", title: "Other" })])
    const lines: string[] = []
    const requestLesson = vi.fn(async (ctx: any) => validLesson(ctx.moduleTitle, ctx.moduleTitle, ctx.moduleIndex))
    const result = await writeCourseWith({
      program,
      courseId: "c1",
      requestLesson,
      onProgress: (line) => lines.push(line),
    })
    expect(result.ok).toBe(true)
    expect(result.course.status).toBe("ready")
    expect(result.course.lessons).toHaveLength(2)
    expect(requestLesson).toHaveBeenCalledTimes(2)
    expect(lines.some((l) => l.includes("lesson 1 of 2"))).toBe(true)
    // Other course stayed untouched.
    expect(result.program.courses[1]).toEqual(program.courses[1])
  })

  it("rewrites once after a QA failure, then passes when fixed", async () => {
    const course = makeCourse({ modules: ["A"], lessons: [], status: "not_written", qa: undefined })
    const program = makeProgram([course])
    let calls = 0
    const requestLesson = vi.fn(async (ctx: any) => {
      calls++
      if (ctx.attempt === 1) return { ...validLesson("A", "A", 0), objective: "" }
      return validLesson("A", "A", 0)
    })
    const result = await writeCourseWith({ program, courseId: "c1", requestLesson })
    expect(calls).toBe(3)
    expect(result.ok).toBe(true)
    expect(result.attempts).toBe(2)
    expect(result.course.qa?.attempts).toBe(2)
  })

  it("keeps a twice-failed course thin with plain issues and no lessons handed over", async () => {
    const course = makeCourse({ modules: ["A"], lessons: [], status: "not_written", qa: undefined })
    const program = makeProgram([course])
    let calls = 0
    const requestLesson = vi.fn(async () => {
      calls++
      return { ...validLesson("A", "A", 0), knowledgeCheck: undefined }
    })
    const result = await writeCourseWith({ program, courseId: "c1", requestLesson })
    expect(calls).toBe(4)
    expect(result.ok).toBe(false)
    expect(result.course.status).toBe("thin")
    expect(result.course.lessons).toEqual([])
    expect(result.course.qa?.issues.some((i) => i.message.includes("no knowledge check"))).toBe(true)
    expect(result.qa.issues.length).toBeGreaterThan(0)
  })

  it("keeps fixed course context and the module objective for every lesson", async () => {
    const c1 = makeCourse({
      id: "c1",
      title: "Foundations",
      modules: ["Voltage", "Current"],
      lessons: [validLesson("Voltage", "Voltage", 0), validLesson("Current", "Current", 1)],
    })
    const c2 = makeCourse({
      id: "c2",
      title: "Analysis",
      scope: "Circuit analysis with loops and nodes.",
      modules: ["Loops", "Nodes", "Power"],
      lessons: [],
      status: "not_written",
      qa: undefined,
    })
    const program = makeProgram([c1, c2])
    const seen: any[] = []
    const requestLesson = vi.fn(async (ctx: any) => {
      seen.push({ ...ctx, previous: ctx.previous.map((l: any) => ({ ...l })) })
      return validLesson(ctx.moduleTitle, ctx.moduleTitle, ctx.moduleIndex)
    })
    const result = await writeCourseWith({ program, courseId: "c2", requestLesson })
    expect(result.ok).toBe(true)
    expect(seen).toHaveLength(3)
    seen.forEach((ctx, index) => {
      expect(ctx.moduleTitle).toBe(["Loops", "Nodes", "Power"][index])
      expect(ctx.courseOutline.modules.map((m: any) => m.title)).toEqual(["Loops", "Nodes", "Power"])
      expect(ctx.remainingModules.map((m: any) => m.title)).toEqual(["Loops", "Nodes", "Power"].slice(index))
      expect(ctx.moduleObjective).toContain(ctx.moduleTitle)
      expect(ctx.coursesAlreadyWritten.map((c: any) => c.id)).toEqual(["c1"])
      expect(ctx.previous.map((l: any) => l.module)).toEqual(["Loops", "Nodes", "Power"].slice(0, index))
    })
  })

  it("rewrites a late lesson that lost its knowledge check before QA", async () => {
    const modules = ["A", "B", "C", "D", "E", "F"]
    const course = makeCourse({ modules, lessons: [], status: "not_written", qa: undefined })
    const program = makeProgram([course])
    let calls = 0
    let repaired = false
    const requestLesson = vi.fn(async (ctx: any) => {
      calls++
      if (ctx.moduleIndex === 5 && !ctx.feedback.some((f: any) => f.message.includes("knowledgeCheck"))) {
        return { ...validLesson(ctx.moduleTitle, ctx.moduleTitle, ctx.moduleIndex), knowledgeCheck: undefined }
      }
      if (ctx.moduleIndex === 5) repaired = true
      return validLesson(ctx.moduleTitle, ctx.moduleTitle, ctx.moduleIndex)
    })
    const result = await writeCourseWith({ program, courseId: "c1", requestLesson })
    expect(result.ok).toBe(true)
    expect(result.attempts).toBe(1)
    expect(calls).toBe(7)
    expect(repaired).toBe(true)
  })

  it("saves the department chosen by the course writer", async () => {
    const course = makeCourse({ id: "c1", modules: ["A"], lessons: [], status: "not_written", qa: undefined })
    const program = makeProgram([course])
    const requestLesson = vi.fn(async (ctx: any) => ({
      ...validLesson(ctx.moduleTitle, ctx.moduleTitle, 0),
      department: "Mathematics",
    }))
    const result = await writeCourseWith({ program, courseId: "c1", requestLesson })
    expect(result.ok).toBe(true)
    expect(result.course.department).toBe("Mathematics")
  })

  it("uses the teacher voice of the field", () => {
    expect(teacherVoiceFor("electrical engineering")).toContain("volts")
    expect(teacherVoiceFor("pure mathematics")).toContain("proof")
    expect(teacherVoiceFor("English literature")).toContain("close reading")
  })
})
