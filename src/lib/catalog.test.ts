import { describe, it, expect } from "vitest"
import { buildCatalog } from "@/lib/catalog"
import { normalizeProgram, ensureProgramDepartments } from "@/lib/program"
import { buildLearningRecord, buildRecordExport, formatRecordDate, recordExportText, RECORD_NOT_ACCREDITED_LINE } from "@/lib/record"
import { loadSessions, type LearningSession } from "@/lib/sessions"
import type { EvidenceRecord, ResultWord } from "@/lib/mastery"

function lesson(title: string) {
  return {
    id: "l",
    module: title,
    title,
    objective: `By the end, you can explain ${title}.`,
    prerequisites: "Basic ideas.",
    introduction: "Intro.",
    explanation: "A full explanation that is long enough to count as a real lesson for this test.",
    workedExample: "Worked example with real numbers.",
    diagram: { kind: "steps" as const, title: "Steps", items: [{ label: "A", detail: "a" }, { label: "B", detail: "b" }] },
    guidedPractice: "Guided.",
    independentPractice: "Independent.",
    knowledgeCheck: { question: "Q?", options: ["A", "B"], answer: 0, feedback: "Because A." },
    mistakes: ["One.", "Two."],
    summary: "Summary.",
    furtherReading: ["Floyd — Principles of Electric Circuits"],
    evidenceTask: "Explain it.",
  }
}

function course(id: string, title: string, level: string, modules: string[], status: "ready" | "not_written" | "writing" | "thin", withLessons = true) {
  return {
    id,
    title,
    scope: "A course scope.",
    level,
    modules,
    prerequisites: [],
    optional: false,
    status,
    department: undefined,
    ...(withLessons && status === "ready" ? { lessons: modules.map((m) => lesson(m)) } : {}),
  }
}

function makeSession(id: string, subject: string, targetLevel: string, why: string, courses: any[], overrides: Partial<LearningSession> = {}): LearningSession {
  const raw = {
    id: `p-${id}`,
    goal: { subject, startLevel: "beginner", targetLevel, why, time: "" },
    research: [],
    courses,
    order: courses.map((c) => c.id),
    rejected: [],
    placement: { questions: [], result: null },
    pace: 3,
    createdAt: 1000,
    updatedAt: 2000,
  }
  const program = normalizeProgram(raw)!
  return {
    id,
    title: subject,
    createdAt: 1000,
    updatedAt: 2 * 24 * 60 * 60 * 1000,
    messages: [],
    nodes: [],
    evidence: [],
    task: null,
    cards: [],
    mastered: false,
    resumeDone: false,
    program,
    ...overrides,
  }
}

function ev(nodeTitle: string, result: ResultWord, date: number, nodeId = "n1"): EvidenceRecord {
  return { nodeId, nodeTitle, answer: "answer", reasoning: "reason", confidence: "High", date, result }
}

describe("department catalog", () => {
  it("groups courses by department, counts them and keeps single-course departments", () => {
    const ee = makeSession("s-ee", "electrical engineering", "advanced", "Build circuits", [
      course("c1", "Foundations", "beginner", ["Voltage", "Current"], "ready"),
      course("c2", "Circuit Analysis", "intermediate", ["Loops", "Nodes", "Power"], "not_written", false),
    ])
    const math = makeSession("s-math", "pure mathematics", "advanced", "Learn proofs", [
      course("c1", "Proof Basics", "beginner", ["Logic", "Sets"], "ready"),
    ])
    const groups = buildCatalog([math, ee])
    expect(groups.map((g) => g.department)).toEqual(["Electrical Engineering", "Mathematics"])
    const eeGroup = groups.find((g) => g.department === "Electrical Engineering")!
    expect(eeGroup.courses).toHaveLength(2)
    const ready = eeGroup.courses.find((c) => c.courseId === "c1")!
    expect(ready).toMatchObject({
      title: "Foundations",
      level: "beginner",
      lessonCount: 2,
      status: "ready",
      statusLabel: "Ready",
      openHref: "/?session=s-ee&course=c1",
    })
    const unwritten = eeGroup.courses.find((c) => c.courseId === "c2")!
    expect(unwritten).toMatchObject({
      title: "Circuit Analysis",
      level: "intermediate",
      lessonCount: 0,
      status: "not_written",
      statusLabel: "Not written yet",
      openHref: null,
    })
    const mathGroup = groups.find((g) => g.department === "Mathematics")!
    expect(mathGroup.courses).toHaveLength(1)
  })

  it("fills departments for an existing saved program without losing lessons or pace", () => {
    const raw = {
      id: "old",
      goal: { subject: "electrical engineering", startLevel: "beginner", targetLevel: "advanced", why: "", time: "" },
      research: [],
      courses: [
        {
          id: "c1",
          title: "Foundations",
          scope: "Start here.",
          level: "beginner",
          modules: ["Voltage", "Current"],
          prerequisites: [],
          optional: false,
          status: "ready",
          lessons: [lesson("Voltage"), lesson("Current")],
        },
      ],
      order: ["c1"],
      rejected: [],
      placement: { questions: [], result: null },
      pace: 5,
      createdAt: 1,
      updatedAt: 2,
    }
    const normalized = normalizeProgram(raw)!
    expect(normalized.pace).toBe(5)
    expect(normalized.courses[0].lessons).toHaveLength(2)
    expect(normalized.courses[0].department).toBe("Electrical Engineering")
    const ensured = ensureProgramDepartments(normalized)
    expect(ensured.courses[0].department).toBe("Electrical Engineering")
    expect(ensured.courses[0].lessons).toHaveLength(2)
    expect(ensured.pace).toBe(5)
  })

  it("saves the filled departments back when an old program is opened", () => {
    const rawProgram = {
      id: "old",
      goal: { subject: "electrical engineering", startLevel: "beginner", targetLevel: "advanced", why: "", time: "" },
      research: [],
      courses: [
        {
          id: "c1",
          title: "Foundations",
          scope: "Start here.",
          level: "beginner",
          modules: ["Voltage"],
          prerequisites: [],
          optional: false,
          status: "ready",
          lessons: [lesson("Voltage")],
        },
      ],
      order: ["c1"],
      rejected: [],
      placement: { questions: [], result: null },
      pace: 4,
      createdAt: 1,
      updatedAt: 2,
    }
    const rawSession = {
      id: "old-session",
      title: "Electrical engineering",
      createdAt: 1,
      updatedAt: 2,
      messages: [],
      nodes: [],
      evidence: [],
      task: null,
      cards: [],
      mastered: false,
      resumeDone: true,
      program: rawProgram,
    }
    window.localStorage.setItem("everyday-teacher:sessions", JSON.stringify([rawSession]))
    const loaded = loadSessions()
    expect(loaded[0].program?.courses[0].department).toBe("Electrical Engineering")
    expect(loaded[0].program?.courses[0].lessons).toHaveLength(1)
    expect(loaded[0].program?.pace).toBe(4)
    const stored = JSON.parse(window.localStorage.getItem("everyday-teacher:sessions") || "[]")
    expect(stored[0].program.courses[0].department).toBe("Electrical Engineering")
  })
})

describe("personal learning record", () => {
  const day1 = new Date(2026, 11, 1, 10).getTime()
  const day2 = new Date(2026, 11, 2, 10).getTime()

  const session = makeSession(
    "s-ee",
    "electrical engineering",
    "advanced",
    "Build real circuits",
    [
      course("c1", "Foundations", "beginner", ["Voltage", "Current"], "ready"),
      course("c2", "Analysis", "intermediate", ["Loops"], "ready"),
    ],
    {
      messages: [
        { role: "assistant", content: "Lesson 1", meta: { programLesson: { courseId: "c1", lessonIndex: 0 } } },
        { role: "assistant", content: "Lesson 2", meta: { programLesson: { courseId: "c1", lessonIndex: 1 } } },
        { role: "assistant", content: "Lesson 3", meta: { programLesson: { courseId: "c2", lessonIndex: 0 } } },
      ],
      evidence: [
        ev("Voltage", "Solid", day1),
        ev("Current", "Solid", day1),
        ev("Loops", "Nearly there", day2),
      ],
      updatedAt: day2,
    }
  )

  it("builds totals and rows only from real saved activity", () => {
    const record = buildLearningRecord([session], day2)
    expect(record.hasActivity).toBe(true)
    expect(record.totals).toEqual({
      coursesFinished: 1,
      lessonsRead: 3,
      checksPassed: 2,
      activeDays: 2,
    })
    expect(record.programs).toHaveLength(1)
    expect(record.programs[0]).toMatchObject({
      title: "Electrical Engineering",
      subject: "electrical engineering",
      targetLevel: "advanced",
      why: "Build real circuits",
    })
    const foundations = record.programs[0].courses.find((c) => c.courseId === "c1")!
    expect(foundations.lessonsRead).toBe(2)
    expect(foundations.lessonTotal).toBe(2)
    expect(foundations.finished).toBe(true)
    expect(foundations.results.map((r) => r.result)).toEqual(["Solid", "Solid"])
    expect(foundations.evidence.filter((e) => e.passed)).toHaveLength(2)
    const analysis = record.programs[0].courses.find((c) => c.courseId === "c2")!
    expect(analysis.lessonsRead).toBe(1)
    expect(analysis.finished).toBe(false)
    expect(analysis.results[0].result).toBe("Nearly there")
    expect(analysis.evidence.filter((e) => e.passed)).toHaveLength(0)
  })

  it("says nothing happened when there is no real activity", () => {
    const idle = makeSession("s-empty", "electrical engineering", "advanced", "", [
      course("c1", "Foundations", "beginner", ["Voltage"], "not_written", false),
    ])
    const record = buildLearningRecord([idle], day2)
    expect(record.hasActivity).toBe(false)
    expect(record.programs).toEqual([])
    expect(record.totals).toEqual({ coursesFinished: 0, lessonsRead: 0, checksPassed: 0, activeDays: 0 })
  })

  it("puts the not-accredited line and made date in the PDF export", () => {
    const record = buildLearningRecord([session], day2)
    const madeAt = new Date(2026, 11, 31, 9).getTime()
    const model = buildRecordExport(record, madeAt)
    expect(model.disclaimer).toBe(RECORD_NOT_ACCREDITED_LINE)
    expect(model.madeOn).toBe(formatRecordDate(madeAt))
    const text = recordExportText(record, madeAt)
    expect(text).toContain(RECORD_NOT_ACCREDITED_LINE)
    expect(text).toContain(`Made on ${formatRecordDate(madeAt)}.`)
    expect(text).toContain("Courses finished: 1")
    expect(text).toContain("Checks passed: 2")
  })
})
