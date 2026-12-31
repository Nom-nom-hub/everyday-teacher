import { beforeEach, describe, expect, it } from "vitest"
import { normalizeProgram } from "@/lib/program"
import type { LearningSession } from "@/lib/sessions"
import type { EvidenceRecord } from "@/lib/mastery"
import {
  buildStruggleCard,
  detectStruggleSignals,
  loadQuietSignals,
  quietStruggleSignal,
  STRUGGLE_QUIET_KEY,
} from "@/lib/struggle"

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

function programSession(overrides: Partial<LearningSession> = {}): LearningSession {
  const program = normalizeProgram({
    id: "p1",
    goal: {
      subject: "electrical engineering",
      startLevel: "beginner",
      targetLevel: "advanced",
      why: "Build real circuits",
      time: "3 hours a week",
    },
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
    pace: 3,
    createdAt: 1,
    updatedAt: 2,
  })!
  return {
    id: "s-ee",
    title: "Electrical engineering",
    createdAt: 1,
    updatedAt: new Date(2026, 11, 31, 10).getTime(),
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

function ev(overrides: Partial<EvidenceRecord> = {}): EvidenceRecord {
  return {
    nodeId: "n1",
    nodeTitle: "Kirchhoff's Laws",
    answer: "answer",
    reasoning: "reason",
    confidence: "High",
    date: new Date(2026, 11, 31, 10).getTime(),
    result: "Not yet",
    ...overrides,
  }
}

function topicSession(overrides: Partial<LearningSession> = {}): LearningSession {
  const now = new Date(2026, 11, 31, 10).getTime()
  return {
    id: "s-topic",
    title: "Circuit laws",
    createdAt: now,
    updatedAt: now,
    messages: [],
    nodes: [{ id: "n1", title: "Kirchhoff's Laws", state: "learning", retries: 0 }],
    evidence: [],
    task: null,
    cards: [],
    mastered: false,
    resumeDone: true,
    ...overrides,
  }
}

describe("proactive support signals", () => {
  const now = new Date(2026, 11, 31, 18).getTime()
  const day = (daysAgo: number, hour = 12) => new Date(2026, 11, 31 - daysAgo, hour, 0, 0).getTime()

  beforeEach(() => {
    window.localStorage.clear()
  })

  it("fires when the same mastery node went shaky twice and clears when it is no longer shaky twice", () => {
    const shaky = topicSession({
      nodes: [{ id: "n1", title: "Kirchhoff's Laws", state: "shaky", lastResult: "Not yet", retries: 2 }],
    })
    const signals = detectStruggleSignals([shaky], now)
    expect(signals.map((signal) => signal.kind)).toContain("shaky_twice")
    expect(signals[0].notice).toBe("Your last two checks on Kirchhoff's Laws did not hold up.")

    // One more pass that holds up clears the node.
    const cleared = topicSession({
      nodes: [{ id: "n1", title: "Kirchhoff's Laws", state: "mastered", lastResult: "Solid", retries: 2 }],
    })
    expect(detectStruggleSignals([cleared], now)).toEqual([])
  })

  it("fires when the same evidence check failed twice and clears after a Solid pass", () => {
    const failed = topicSession({
      evidence: [ev({ date: day(2) }), ev({ date: day(1) })],
    })
    expect(detectStruggleSignals([failed], now).map((signal) => signal.kind)).toEqual(["check_failed_twice"])
    expect(buildStruggleCard([failed], now)?.notice).toBe(
      "Your last two checks on Kirchhoff's Laws did not hold up."
    )

    const cleared = topicSession({
      evidence: [ev({ date: day(2) }), ev({ date: day(1) }), ev({ date: day(0), result: "Solid" })],
    })
    expect(detectStruggleSignals([cleared], now)).toEqual([])
  })

  it("fires when a program has no active day in the last 7 days and clears with recent activity", () => {
    const inactive = programSession({
      updatedAt: day(9),
      evidence: [ev({ nodeTitle: "Voltage", date: day(9), result: "Solid" })],
      messages: [{ role: "assistant", content: "Lesson", meta: { programLesson: { courseId: "c1", lessonIndex: 0 } } }],
    })
    const signals = detectStruggleSignals([inactive], now)
    expect(signals.map((signal) => signal.kind)).toEqual(["inactive_7_days"])
    expect(signals[0].notice).toContain("last 7 days")
    expect(signals[0].actions.map((action) => action.id)).toEqual(["cut_week", "advisor"])

    const active = programSession({
      updatedAt: day(1),
      evidence: [ev({ nodeTitle: "Voltage", date: day(1), result: "Solid" })],
      messages: [{ role: "assistant", content: "Lesson", meta: { programLesson: { courseId: "c1", lessonIndex: 0 } } }],
      nodes: [{ id: "c1-l1", title: "Voltage", state: "mastered", lastResult: "Solid", retries: 0 }],
    })
    expect(detectStruggleSignals([active], now)).toEqual([])
  })

  it("fires when a lesson was opened and left without a check, and clears once a check is saved", () => {
    const opened = programSession({
      updatedAt: day(0),
      messages: [
        { role: "assistant", content: "Lesson", meta: { programLesson: { courseId: "c1", lessonIndex: 0 } } },
      ],
      evidence: [],
    })
    const signals = detectStruggleSignals([opened], now)
    expect(signals.map((signal) => signal.kind)).toEqual(["opened_without_check"])
    expect(signals[0].notice).toBe("You opened Lesson 1 of Foundations but left before the check.")
    expect(signals[0].actions.map((action) => action.id)).toEqual(["reteach", "quickcheck", "advisor"])
    expect(signals[0].actions[0]).toMatchObject({ href: "/?session=s-ee&course=c1&lesson=0&reteach=1" })

    const checked = programSession({
      updatedAt: day(0),
      messages: opened.messages,
      evidence: [ev({ nodeId: "c1-l1", nodeTitle: "Voltage", result: "Not yet", date: day(0) })],
    })
    expect(detectStruggleSignals([checked], now)).toEqual([])
  })

  it("shows only one card when several signals fire", () => {
    const session = programSession({
      updatedAt: day(0),
      messages: [{ role: "assistant", content: "Lesson", meta: { programLesson: { courseId: "c1", lessonIndex: 0 } } }],
      nodes: [{ id: "n1", title: "Kirchhoff's Laws", state: "shaky", lastResult: "Not yet", retries: 2 }],
      evidence: [ev({ date: day(2) }), ev({ date: day(1) })],
    })
    expect(detectStruggleSignals([session], now).length).toBeGreaterThan(1)
    const card = buildStruggleCard([session], now)
    expect(card).not.toBeNull()
    expect(typeof card?.notice).toBe("string")
  })

  it("keeps a signal quiet after Not now and does not show it on the next visit", () => {
    const failed = topicSession({ evidence: [ev({ date: day(2) }), ev({ date: day(1) })] })
    const first = buildStruggleCard([failed], now)
    expect(first).not.toBeNull()
    quietStruggleSignal(first!.key)
    expect(loadQuietSignals()).toContain(first!.key)
    expect(JSON.parse(window.localStorage.getItem(STRUGGLE_QUIET_KEY) || "[]")).toContain(first!.key)
    expect(buildStruggleCard([failed], now, loadQuietSignals())).toBeNull()

    // A new failure changes the signal state, so it can show again.
    const worse = topicSession({
      evidence: [ev({ date: day(2) }), ev({ date: day(1) }), ev({ date: day(0) })],
    })
    expect(buildStruggleCard([worse], now, loadQuietSignals())).not.toBeNull()
  })
})
