import { describe, it, expect } from "vitest"
import {
  PROGRAM_STAGE_ORDER,
  addOptionalCourse,
  applyPlacementResult,
  buildProgramFirstTurn,
  dropOptionalCourse,
  normalizeProgram,
  resolvePrerequisites,
  setCourseObjective,
  setPace,
  setTargetLevel,
  type ProgramCourse,
  type ProgramPlan,
} from "@/lib/program"
import { normalizeSession } from "@/lib/sessions"

function course(id: string, prerequisites: string[] = [], optional = false): ProgramCourse {
  return {
    id,
    title: `Course ${id}`,
    scope: "One line scope.",
    level: "beginner",
    modules: ["Module one", "Module two"],
    prerequisites,
    optional,
  }
}

function plan(): ProgramPlan {
  return {
    id: "p1",
    goal: {
      subject: "Electrical engineering",
      startLevel: "beginner",
      targetLevel: "professional",
      why: "Change career",
      time: "10 hours a week",
    },
    research: [{ area: "Circuits", standards: ["IEEE"] }],
    courses: [course("c1"), course("c2", ["c1"]), course("c3", ["c2"], true)],
    order: ["c1", "c2", "c3"],
    rejected: [],
    placement: {
      questions: [
        { id: "q1", question: "Q1", options: ["A", "B"], answer: 0 },
        { id: "q2", question: "Q2", options: ["A", "B"], answer: 1 },
        { id: "q3", question: "Q3", options: ["A", "B"], answer: 1 },
      ],
      result: null,
    },
    pace: 3,
    createdAt: 1,
    updatedAt: 1,
  }
}

describe("curriculum builder rules", () => {
  it("runs the stages in one fixed order: goal, research, outline, prerequisites, placement", () => {
    expect([...PROGRAM_STAGE_ORDER]).toEqual(["goal", "research", "outline", "prerequisites", "placement"])
  })

  it("accepts a valid prerequisite order and shows the resulting order", () => {
    const result = resolvePrerequisites([course("c1"), course("c2", ["c1"]), course("c3", ["c1", "c2"])])
    expect(result.rejected).toEqual([])
    expect(result.accepted.map((c) => c.id)).toEqual(["c1", "c2", "c3"])
    expect(result.order).toEqual(["c1", "c2", "c3"])
  })

  it("rejects a course that comes before its prerequisite", () => {
    const result = resolvePrerequisites([course("c1", ["c2"]), course("c2"), course("c3", ["c2"])])
    expect(result.rejected).toHaveLength(1)
    expect(result.rejected[0].courseId).toBe("c1")
    expect(result.rejected[0].reason).toContain("comes before its prerequisite")
    expect(result.order).toEqual(["c2", "c3"])
  })

  it("rejects missing prerequisites, self prerequisites and loops", () => {
    const missing = resolvePrerequisites([course("c1", ["c9"]), course("c2")])
    expect(missing.rejected.map((r) => r.courseId)).toEqual(["c1"])
    expect(missing.accepted.map((c) => c.id)).toEqual(["c2"])

    const self = resolvePrerequisites([course("c1", ["c1"]), course("c2")])
    expect(self.rejected.map((r) => r.courseId)).toEqual(["c1"])

    const loop = resolvePrerequisites([course("c1", ["c2"]), course("c2", ["c1"]), course("c3")])
    // c1 comes before its prerequisite c2, so c1 is rejected; c2 and c3 stay.
    expect(loop.rejected.map((r) => r.courseId)).toEqual(["c1"])
    expect(loop.accepted.map((c) => c.id)).toEqual(["c2", "c3"])
  })

  it("scores placement and skips the first course when the learner passes", () => {
    const base = plan()
    const next = applyPlacementResult(base, [0, 1, 1])
    expect(next.placement.result).toMatchObject({
      score: 3,
      total: 3,
      passed: true,
      skippedCourseIds: ["c1"],
      startCourseId: "c2",
    })
    const fail = applyPlacementResult(base, [1, 0, 0])
    expect(fail.placement.result).toMatchObject({ score: 0, passed: false, startCourseId: "c1" })
    expect(fail.placement.result?.skippedCourseIds).toEqual([])
  })

  it("lets the learner change level, pace, objective, optional course and one course only", () => {
    const base = plan()
    expect(setTargetLevel(base, "advanced").goal.targetLevel).toBe("advanced")
    expect(setPace(base, 5).pace).toBe(5)
    expect(setCourseObjective(base, "c2", "Build a power supply").courses[1].objective).toBe(
      "Build a power supply"
    )
    const withOptional = addOptionalCourse(base, "Arduino lab", "Practical projects")
    expect(withOptional.courses.at(-1)).toMatchObject({ title: "Arduino lab", optional: true })
    expect(dropOptionalCourse(withOptional, withOptional.courses.at(-1)!.id).courses).toHaveLength(3)
    // c1 is required, so it cannot be dropped.
    expect(dropOptionalCourse(base, "c1").courses).toHaveLength(3)
  })

  it("starts at the placement start course and marks modules as not yet written", () => {
    const started = applyPlacementResult(plan(), [0, 1, 1])
    const turn = buildProgramFirstTurn(started)
    expect(turn.content).toContain("Course 2")
    expect(turn.content).toContain("Lesson bodies are not written yet")
    expect(turn.content).toContain("Module one")
    expect(turn.meta?.nodes?.map((n) => n.state)).toEqual(["mastered", "learning", "not_started"])
  })

  it("saves and reloads the whole plan with stages, sources and placement result", () => {
    const withResult = applyPlacementResult(plan(), [0, 1, 1])
    const session = normalizeSession({
      id: "s1",
      title: "Electrical engineering",
      createdAt: 1,
      updatedAt: 1,
      messages: [],
      nodes: [],
      evidence: [],
      task: null,
      cards: [],
      mastered: false,
      resumeDone: false,
      program: withResult,
    })
    expect(session?.program).toBeTruthy()
    expect(session?.program?.courses).toHaveLength(3)
    expect(session?.program?.research[0].standards).toEqual(["IEEE"])
    expect(session?.program?.placement.result?.score).toBe(3)
    expect(normalizeProgram(session?.program)).toMatchObject({ id: "p1", pace: 3 })
  })
})
