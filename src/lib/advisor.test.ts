import { describe, it, expect } from "vitest"
import {
  buildAdvisorGoals,
  buildAdvisorNextStep,
  buildOfficeHoursReview,
  detectPrerequisiteGaps,
} from "@/lib/advisor"
import { buildLearningRecord } from "@/lib/record"
import { normalizeProgram } from "@/lib/program"
import type { LearningSession } from "@/lib/sessions"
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
    guidedPractice: "Guided.",
    independentPractice: "Independent.",
    mistakes: ["One.", "Two."],
    summary: "Summary.",
    furtherReading: ["Floyd — Principles of Electric Circuits"],
    evidenceTask: "Explain it.",
  }
}

function course(
  id: string,
  title: string,
  level: string,
  modules: string[],
  status: "ready" | "not_written" | "thin" | "writing",
  prerequisites: string[] = [],
  withLessons = true
) {
  return {
    id,
    title,
    scope: "A course scope.",
    level,
    modules,
    prerequisites,
    optional: false,
    status,
    ...(withLessons && status === "ready" ? { lessons: modules.map((m) => lesson(m)) } : {}),
  }
}

function makeSession(id: string, courses: any[], overrides: Partial<LearningSession> = {}, activeCourseId?: string): LearningSession {
  const program = normalizeProgram({
    id: `p-${id}`,
    goal: {
      subject: "electrical engineering",
      startLevel: "beginner",
      targetLevel: "advanced",
      why: "Build real circuits",
      time: "3 hours a week",
    },
    research: [],
    courses,
    order: courses.map((c) => c.id),
    rejected: [],
    placement: { questions: [], result: null },
    pace: 3,
    ...(activeCourseId ? { activeCourseId } : {}),
    createdAt: 1000,
    updatedAt: 2000,
  })!
  return {
    id,
    title: "Electrical engineering",
    createdAt: 1000,
    updatedAt: 2 * 24 * 60 * 60 * 1000,
    messages: [],
    nodes: [],
    evidence: [],
    task: null,
    cards: [],
    mastered: false,
    resumeDone: true,
    program,
    ...overrides,
  }
}

function ev(nodeTitle: string, result: ResultWord, date = 5000, nodeId = "n1"): EvidenceRecord {
  return { nodeId, nodeTitle, answer: "answer", reasoning: "reason", confidence: "High", date, result }
}

describe("prerequisite gap detection", () => {
  it("lists only real gaps and names the lesson that fills each one", () => {
    const session = makeSession(
      "s-ee",
      [
        course("c1", "Foundations", "beginner", ["Voltage", "Current"], "ready"),
        course("c2", "Circuit Analysis", "beginner", ["Mesh"], "ready", ["c1"]),
        course("c3", "Electronics", "intermediate", ["Diodes"], "ready", ["c1"]),
      ],
      { evidence: [ev("Voltage", "Solid")] }
    )
    const gaps = detectPrerequisiteGaps([session])
    expect(gaps).toHaveLength(1)
    expect(gaps[0]).toMatchObject({
      needsCourseId: "c1",
      needsCourseTitle: "Foundations",
      neededBy: ["Circuit Analysis", "Electronics"],
      lessonIndex: 1,
      lessonNumber: 2,
      lessonTitle: "Current",
    })
    expect(gaps[0].href).toContain("course=c1&lesson=1")
  })

  it("reports no gaps once the prerequisite lessons are solid", () => {
    const session = makeSession(
      "s-ee",
      [
        course("c1", "Foundations", "beginner", ["Voltage", "Current"], "ready"),
        course("c2", "Circuit Analysis", "beginner", ["Mesh"], "ready", ["c1"]),
      ],
      { evidence: [ev("Voltage", "Solid"), ev("Current", "Solid")] }
    )
    expect(detectPrerequisiteGaps([session])).toEqual([])
  })

  it("does not list a lesson from a prerequisite that is not written", () => {
    const session = makeSession(
      "s-ee",
      [
        course("c1", "Foundations", "beginner", ["Voltage"], "not_written", [], false),
        course("c2", "Circuit Analysis", "beginner", ["Mesh"], "ready", ["c1"]),
      ],
      {},
      "c2"
    )
    expect(detectPrerequisiteGaps([session])).toEqual([])
  })
})

describe("next step choice", () => {
  it("sends a shaky item back to revision first", () => {
    const session = makeSession(
      "s-topic",
      [course("c1", "Foundations", "beginner", ["Voltage"], "ready")],
      {
        nodes: [{ id: "n1", title: "DC Bias", state: "shaky", lastResult: "Not yet", retries: 1 }],
      }
    )
    const record = buildLearningRecord([session])
    const step = buildAdvisorNextStep([session], record)
    expect(step).toMatchObject({ kind: "revise", title: "Go back to DC Bias" })
    expect(step.why).toMatch(/went not yet/i)
    expect(step.href).toContain("revise=0")
  })

  it("offers the milestone defense when all nodes are mastered", () => {
    const session = makeSession(
      "s-topic",
      [course("c1", "Foundations", "beginner", ["Voltage"], "ready")],
      {
        nodes: [
          { id: "n1", title: "Voltage", state: "mastered", retries: 0 },
          { id: "n2", title: "Current", state: "mastered", retries: 0 },
        ],
      }
    )
    const record = buildLearningRecord([session])
    const step = buildAdvisorNextStep([session], record)
    expect(step).toMatchObject({ kind: "milestone", title: "Book the milestone defense" })
    expect(step.why).toBe("All 2 nodes are mastered.")
    expect(step.href).toContain("milestone=1")
  })

  it("reads the active course and points at the next unread lesson", () => {
    const session = makeSession(
      "s-ee",
      [
        course("c1", "Foundations", "beginner", ["Voltage", "Current"], "ready"),
        course("c2", "Electronics", "intermediate", ["Diodes", "Amplifiers"], "ready", ["c1"]),
      ],
      { evidence: [ev("Diodes", "Solid")] },
      "c2"
    )
    const record = buildLearningRecord([session])
    const step = buildAdvisorNextStep([session], record)
    expect(step).toMatchObject({
      kind: "lesson",
      title: "Read Lesson 2 of Electronics",
      courseId: "c2",
      lessonIndex: 1,
    })
    expect(step.href).toContain("session=s-ee")
    expect(step.href).toContain("course=c2&lesson=1")
  })

  it("asks for the course to be written instead of recommending an unwritten lesson", () => {
    const session = makeSession(
      "s-ee",
      [
        course("c1", "Foundations", "beginner", ["Voltage"], "ready"),
        course("c2", "Electronics", "intermediate", ["Diodes"], "not_written", ["c1"], false),
      ],
      { evidence: [ev("Voltage", "Solid")] },
      "c2"
    )
    const record = buildLearningRecord([session])
    const step = buildAdvisorNextStep([session], record)
    expect(step).toMatchObject({
      kind: "write",
      title: "Write Electronics",
      buttonLabel: "Write this course",
      courseId: "c2",
    })
    expect(step.href).toBeNull()
  })

  it("offers the first step when there is no activity yet and asks to write an unwritten next course", () => {
    const session = makeSession("s-empty", [course("c1", "Foundations", "beginner", ["Voltage"], "not_written", [], false)])
    const record = buildLearningRecord([session])
    expect(buildAdvisorNextStep([session], record)).toMatchObject({
      kind: "write",
      title: "Write Foundations",
      buttonLabel: "Write this course",
    })
    expect(buildAdvisorNextStep([], buildLearningRecord([]))).toMatchObject({
      kind: "start",
      title: "Start your first course",
    })
  })
})

describe("advisor goals and office hours review", () => {
  it("shows saved goals with level and real progress", () => {
    const session = makeSession(
      "s-ee",
      [course("c1", "Foundations", "beginner", ["Voltage", "Current"], "ready")],
      { evidence: [ev("Voltage", "Solid")] }
    )
    const record = buildLearningRecord([session])
    const goals = buildAdvisorGoals([session], record)
    expect(goals).toHaveLength(1)
    expect(goals[0]).toMatchObject({
      title: "Electrical Engineering",
      wording: "Build real circuits",
      targetLevel: "advanced",
      coursesFinished: 0,
      coursesTotal: 1,
      lessonsRead: 1,
      lessonsTotal: 2,
    })
  })

  it("names the real week the review covers and only includes work from that week", () => {
    const now = new Date(2026, 11, 29, 10).getTime()
    const inWeek = new Date(2026, 11, 27, 10).getTime()
    const beforeWeek = new Date(2026, 11, 20, 10).getTime()
    const session = makeSession(
      "s-ee",
      [
        course("c1", "Foundations", "beginner", ["Voltage", "Current"], "ready"),
        course("c2", "Electronics", "intermediate", ["Diodes"], "ready", ["c1"]),
      ],
      {
        evidence: [
          ev("Voltage", "Solid", inWeek),
          ev("Current", "Not yet", inWeek),
          ev("Diodes", "Solid", beforeWeek, "n-old"),
          ev("Foundations", "Not yet", beforeWeek, "n-older"),
        ],
      },
      "c1"
    )
    const review = buildOfficeHoursReview([session], null, now)
    expect(review.periodLabel).toBe("This week, 22-29 December")
    expect(review.did).toContain("Passed an evidence check on Voltage.")
    expect(review.did.join(" ")).not.toContain("Diodes")
    expect(review.shaky).toContain("Current went not yet.")
    expect(review.shaky.join(" ")).not.toContain("Foundations")
    expect(review.next.length).toBeGreaterThanOrEqual(2)
    expect(review.next.length).toBeLessThanOrEqual(3)
    expect(review.next.join(" ")).toContain("Foundations")
  })
})
