import { beforeEach, describe, expect, it } from "vitest"
import {
  ADVISOR_MEMORY_KEY,
  emptyAdvisorMemory,
  loadAdvisorMemory,
  rememberDecision,
  rememberSituation,
  saveAdvisorMemory,
  syncAdvisorGoals,
} from "@/lib/advisor-memory"
import { buildAdvisorAskContext, buildAdvisorNextStep, buildAdvisorGoals } from "@/lib/advisor"
import { buildLearningRecord } from "@/lib/record"
import { normalizeProgram } from "@/lib/program"
import type { LearningSession } from "@/lib/sessions"

describe("advisor memory", () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it("remembers goals, decisions and situation notes in the browser only", () => {
    let memory = emptyAdvisorMemory()
    memory = syncAdvisorGoals(memory, [
      {
        sessionId: "s1",
        title: "Electrical Engineering",
        wording: "Build a robot power supply",
        targetLevel: "advanced",
      },
    ])
    memory = rememberSituation(memory, "I have a deadline on Friday and 3 hours a week after my job.")
    memory = rememberSituation(memory, "What should I do this week?")
    memory = rememberDecision(memory, "Booked office hours for Wednesday at 7:00 PM for 30 minutes.")
    const saved = saveAdvisorMemory(memory)
    const loaded = loadAdvisorMemory()
    expect(saved.goals).toEqual(memory.goals)
    expect(loaded.goals[0]).toMatchObject({
      sessionId: "s1",
      wording: "Build a robot power supply",
    })
    expect(loaded.situation).toEqual([
      "I have a deadline on Friday",
      "3 hours a week after my job",
    ])
    expect(loaded.decisions[0].text).toContain("Booked office hours")
    expect(window.localStorage.getItem(ADVISOR_MEMORY_KEY)).toContain("deadline on Friday")
  })

  it("keeps the memory short", () => {
    let memory = emptyAdvisorMemory()
    for (let i = 0; i < 12; i++) {
      memory = rememberDecision(memory, `Decision ${i}`)
      memory = rememberSituation(memory, `I work a shift and have ${i + 1} hours a week for study.`)
    }
    memory = syncAdvisorGoals(
      memory,
      Array.from({ length: 10 }, (_, i) => ({
        sessionId: `s${i}`,
        title: `Goal ${i}`,
        wording: `Wording ${i}`,
        targetLevel: "advanced",
      }))
    )
    expect(memory.decisions).toHaveLength(8)
    expect(memory.decisions[0].text).toBe("Decision 11")
    expect(memory.situation).toHaveLength(6)
    expect(memory.goals).toHaveLength(6)
  })

  it("does not store a question that says nothing about the learner's situation", () => {
    const memory = rememberSituation(emptyAdvisorMemory(), "What is a FET?")
    expect(memory.situation).toEqual([])
  })

  it("skips a bare question and saves only the facts the learner stated, in their own words", () => {
    const bare = rememberSituation(emptyAdvisorMemory(), "Am I ready for the exam on circuits?")
    expect(bare.situation).toEqual([])

    const stated = rememberSituation(
      emptyAdvisorMemory(),
      "I have an exam on circuits in two weeks and about 3 hours a week to study. What should I do this week?"
    )
    expect(stated.situation.join(" | ")).toMatch(/exam on circuits in two weeks/i)
    expect(stated.situation.join(" | ")).toMatch(/3 hours a week/i)
    expect(stated.situation.some((item) => item.includes("?"))).toBe(false)
    expect(stated.situation.join(" ")).not.toContain("What should I do")
    expect(stated.situation.join(" ")).not.toContain("Am I ready")
  })

  it("drops an old saved bare question when memory is loaded", () => {
    window.localStorage.setItem(
      ADVISOR_MEMORY_KEY,
      JSON.stringify({ situation: ["Am I ready for the exam on circuits?"], updatedAt: 1 })
    )
    expect(loadAdvisorMemory().situation).toEqual([])
  })

  it("grounds the advisor context in real totals, not memory", () => {
    const program = normalizeProgram({
      id: "p1",
      goal: {
        subject: "electrical engineering",
        startLevel: "beginner",
        targetLevel: "advanced",
        why: "Build real circuits",
        time: "",
      },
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
          lessons: [
            {
              id: "l1",
              module: "Voltage",
              title: "Voltage",
              objective: "Explain voltage.",
              prerequisites: "Basic ideas.",
              introduction: "Intro.",
              explanation: "Explanation.",
              workedExample: "Example.",
              guidedPractice: "Guided.",
              independentPractice: "Independent.",
              mistakes: ["One."],
              summary: "Summary.",
              furtherReading: ["Floyd — Principles of Electric Circuits"],
              evidenceTask: "Explain it.",
            },
          ],
        },
      ],
      order: ["c1"],
      rejected: [],
      placement: { questions: [], result: null },
      pace: 3,
      createdAt: 1,
      updatedAt: 2,
    })!
    const session: LearningSession = {
      id: "s1",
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
      program,
    }
    const record = buildLearningRecord([session], 10)
    const goals = buildAdvisorGoals([session], record)
    const nextStep = buildAdvisorNextStep([session], record, 10)
    const memory = rememberSituation(
      rememberDecision(emptyAdvisorMemory(), "Edited the goal."),
      "My exam is in May and I have 2 hours a week."
    )
    const context = buildAdvisorAskContext({ record, goals, nextStep, gaps: [], memory, now: 10 })
    expect(context).toContain("Real learning record")
    expect(context).toContain("Electrical Engineering")
    expect(context).toContain("Build real circuits")
    expect(context).toContain("2 hours a week")
    expect(context).toContain("Edited the goal.")
    expect(context).toContain("Never invent progress")
    expect(context).toContain("No program activity recorded yet")
  })
})
