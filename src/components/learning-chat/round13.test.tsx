import React from "react"
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { ProgramBuilder } from "@/components/program-builder"
import { LearningChat } from "@/components/learning-chat"
import { saveAIConfig } from "@/lib/ai/client-config"
import { applyPlacementResult, type ProgramPlan } from "@/lib/program"
import { getSession, loadSessions, saveSession, type LearningSession } from "@/lib/sessions"

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: any) => (
    <a href={typeof href === "string" ? href : "#"} {...props}>
      {children}
    </a>
  ),
}))

const outlineCourses = [
  { id: "c1", title: "Circuit Basics", scope: "Voltage, current and resistance.", level: "beginner", modules: ["Voltage and current", "Ohm's law"], prerequisites: [], optional: false },
  { id: "c2", title: "DC Analysis", scope: "Series and parallel networks.", level: "beginner", modules: ["Kirchhoff's laws", "Thevenin"], prerequisites: ["c1"], optional: false },
  { id: "c3", title: "AC Circuits", scope: "Phasors and impedance.", level: "intermediate", modules: ["Phasors", "Resonance"], prerequisites: ["c2"], optional: false },
  { id: "c4", title: "Electronics", scope: "Diodes and transistors.", level: "intermediate", modules: ["Diodes", "Transistors"], prerequisites: ["c2"], optional: false },
  { id: "c5", title: "Power Systems", scope: "Generation and distribution.", level: "advanced", modules: ["Transformers", "Grid basics"], prerequisites: ["c3"], optional: false },
  { id: "c6", title: "Professional Practice", scope: "Design, safety and standards.", level: "advanced", modules: ["Safety codes", "Design review"], prerequisites: ["c4", "c5"], optional: false },
]

const placementQuestions = [
  { id: "q1", question: "What is current?", options: ["Flow of charge", "A colour"], answer: 0 },
  { id: "q2", question: "Ohm's law?", options: ["V = IR", "V = I/R"], answer: 0 },
  { id: "q3", question: "Unit of resistance?", options: ["Ohm", "Watt"], answer: 0 },
]

function stageJson(body: any): string {
  switch (body.programStage) {
    case "goal":
      return JSON.stringify({
        subject: "Electrical engineering",
        startLevel: "beginner",
        targetLevel: "professional",
        why: "Change career",
        time: "6 months",
        fuzzy: false,
        questions: [],
      })
    case "research":
      return JSON.stringify({ areas: [{ area: "Circuits", standards: ["IEEE"] }] })
    case "outline":
      return JSON.stringify({ title: "Electrical engineering", courses: outlineCourses })
    case "prerequisites":
      return JSON.stringify({
        prerequisites: outlineCourses.map((c) => ({ courseId: c.id, requires: c.prerequisites })),
      })
    case "placement":
      return JSON.stringify({ questions: placementQuestions })
    case "course": {
      const original = outlineCourses.find((c) => c.id === body.courseId)!
      return JSON.stringify({
        course: {
          ...original,
          scope: body.courseAction === "more_depth" ? "Deeper scope for this course." : "Fresh scope.",
          modules: body.courseAction === "more_depth" ? ["Deeper one", "Deeper two", "Deeper three"] : ["Fresh one", "Fresh two"],
        },
      })
    }
    case "lesson": {
      const moduleTitle = body.moduleTitle || "Lesson"
      return JSON.stringify({
        lesson: {
          title: moduleTitle,
          objective: `By the end, you can explain ${moduleTitle}.`,
          prerequisites: "You need basic algebra.",
          introduction: "This lesson introduces the idea step by step.",
          explanation: "This is a clear explanation with enough words to teach the idea in plain words for a beginner learner in this course.",
          workedExample: "Use 12 V and 4 ohms: I = 12 / 4 = 3 A. So 3 amperes flow in the circuit.",
          diagram: {
            kind: "steps",
            title: "Steps",
            items: [{ label: "Voltage", detail: "12 V" }, { label: "Resistance", detail: "4 ohm" }],
          },
          guidedPractice: "Try 9 V and 3 ohms: 9 / 3 = 3 A.",
          independentPractice: "Try 6 V and 2 ohms.",
          knowledgeCheck: {
            question: "What is the unit of current?",
            options: ["Ampere", "Volt", "Ohm"],
            answer: 0,
            feedback: "Current is measured in amperes.",
          },
          mistakes: ["Mixing up volts and ohms.", "Leaving out the unit."],
          summary: "Ohm's law links voltage, current and resistance.",
          furtherReading: ["Floyd — Principles of Electric Circuits"],
          evidenceTask: "Explain how to find current from voltage and resistance.",
        },
      })
    }
    default:
      return "{}"
  }
}

const savedProgram: ProgramPlan = {
  id: "p1",
  goal: { subject: "Electrical engineering", startLevel: "beginner", targetLevel: "professional", why: "", time: "" },
  research: [{ area: "Circuits", standards: ["IEEE"] }],
  courses: outlineCourses.map((c) => ({ ...c, lessons: [], status: "not_written" })) as any,
  order: outlineCourses.map((c) => c.id),
  rejected: [],
  placement: { questions: placementQuestions, result: null },
  pace: 3,
  createdAt: 1,
  updatedAt: 1,
}

describe("Round 13 curriculum builder", () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    window.localStorage.clear()
    window.history.replaceState(null, "", "/")
    fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
    saveAIConfig({ apiKey: "sk-test", baseUrl: "https://www.freeai.com/api/v1", model: "auto/chat:free" })
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    window.localStorage.clear()
    window.history.replaceState(null, "", "/")
  })

  it("runs stages in order, fills courses, edits one course without touching others, and starts", async () => {
    const calls: any[] = []
    fetchMock.mockImplementation(async (_url: string, init: any) => {
      const body = JSON.parse(String(init?.body ?? "{}"))
      calls.push(body)
      return { ok: true, json: async () => ({ choices: [{ message: { content: stageJson(body) } }] }) }
    })
    const onStarted = vi.fn()
    render(<ProgramBuilder initialGoal="learn electrical engineering from absolute beginner to advanced professional level" onClose={() => {}} onStarted={onStarted} />)

    // Live stage line while stages run.
    expect(await screen.findByTestId("program-stage-line")).toBeTruthy()
    await screen.findByTestId("program-start", {}, { timeout: 5000 })

    // Stages were called one at a time, in the fixed order, never one big call.
    expect(calls.map((c) => c.programStage)).toEqual(["goal", "research", "outline", "prerequisites", "placement"])

    const saved = loadSessions()[0]
    expect(saved.program?.courses).toHaveLength(6)
    expect(saved.program?.research[0].standards).toEqual(["IEEE"])
    expect(saved.program?.placement.questions).toHaveLength(3)
    expect(screen.getAllByText("Modules · lessons not yet written")).toHaveLength(6)

    // Change target level.
    fireEvent.change(screen.getByLabelText("Target level"), { target: { value: "advanced" } })
    expect(loadSessions()[0].program?.goal.targetLevel).toBe("advanced")

    // Add and drop an optional course.
    fireEvent.change(screen.getByLabelText("Optional course title"), { target: { value: "Arduino lab" } })
    fireEvent.click(screen.getByRole("button", { name: "Add optional course" }))
    expect(loadSessions()[0].program?.courses).toHaveLength(7)
    const dropButtons = screen.getAllByRole("button", { name: "Drop course" })
    expect(dropButtons).toHaveLength(1)
    fireEvent.click(dropButtons[0])
    expect(loadSessions()[0].program?.courses).toHaveLength(6)

    // Add own objective to one course.
    const c2 = screen.getByTestId("program-course-c2")
    fireEvent.click(within(c2).getByRole("button", { name: "Add my objective" }))
    fireEvent.change(within(c2).getByLabelText("Your objective for DC Analysis"), { target: { value: "Build a bench supply" } })
    fireEvent.click(within(c2).getByRole("button", { name: "Save objective" }))
    expect(loadSessions()[0].program?.courses.find((c) => c.id === "c2")?.objective).toBe("Build a bench supply")

    // Regenerate one course only, keeping the rest.
    const before = loadSessions()[0].program!.courses
    fireEvent.click(within(c2).getByRole("button", { name: "Regenerate this course" }))
    await waitFor(() => {
      const after = loadSessions()[0].program!.courses
      expect(after.find((c) => c.id === "c2")?.scope).toBe("Fresh scope.")
      expect(after.find((c) => c.id === "c1")?.scope).toBe(before[0].scope)
      expect(after.find((c) => c.id === "c3")?.scope).toBe(before[2].scope)
      expect(after.find((c) => c.id === "c2")?.objective).toBe("Build a bench supply")
    })
    expect(calls.at(-1)).toMatchObject({ programStage: "course", courseId: "c2", courseAction: "regenerate" })

    // More depth on one course.
    fireEvent.click(within(screen.getByTestId("program-course-c3")).getByRole("button", { name: "More depth" }))
    await waitFor(() => {
      const c3 = loadSessions()[0].program!.courses.find((c) => c.id === "c3")
      expect(c3?.modules).toEqual(["Deeper one", "Deeper two", "Deeper three"])
      expect(loadSessions()[0].program!.courses.find((c) => c.id === "c1")?.modules).toEqual(["Voltage and current", "Ohm's law"])
    })

    // Pace.
    fireEvent.change(screen.getByLabelText("Lessons per week"), { target: { value: "5" } })
    expect(loadSessions()[0].program?.pace).toBe(5)

    // Placement check: answer all correctly, skip first course.
    const radios = screen.getAllByRole("radio")
    fireEvent.click(radios[0])
    fireEvent.click(radios[2])
    fireEvent.click(radios[4])
    fireEvent.click(screen.getByRole("button", { name: "Check placement" }))
    expect(loadSessions()[0].program?.placement.result).toMatchObject({ score: 3, passed: true, startCourseId: "c2" })

    // Start now writes course 2 first (placement skipped course 1) and opens lesson 1.
    fireEvent.click(screen.getByTestId("program-start"))
    await waitFor(() => expect(onStarted).toHaveBeenCalledTimes(1), { timeout: 4000 })
    const started = getSession(onStarted.mock.calls[0][0])
    expect(started?.messages[0].content).toContain("Course 2")
    expect(started?.messages[0].content).toContain("Lesson 1 of 2")
    expect(started?.messages[0].content).toContain("What you will be able to do")
    expect(started?.program?.placement.result?.passed).toBe(true)
    expect(started?.program?.activeCourseId).toBe("c2")
    expect(started?.program?.courses.find((c) => c.id === "c2")?.status).toBe("ready")
    expect(calls.some((c) => c.programStage === "lesson" && c.course.id === "c2")).toBe(true)
  })

  it("a later chat question never rewrites the saved plan", async () => {
    const program = applyPlacementResult(savedProgram, [0, 0, 0])
    const session: LearningSession = {
      id: "s-plan",
      title: "Electrical engineering",
      createdAt: 1,
      updatedAt: 1,
      messages: [
        { role: "user", content: "Learn electrical engineering" },
        {
          role: "assistant",
          content: "Start with circuit basics.",
          meta: {
            milestones: program.courses.map((c) => c.title),
            nodes: program.courses.map((c, index) => ({ index, state: index === 0 ? "learning" : "not_started" })),
            phase: "teach",
            checkNode: 1,
          },
        },
      ],
      nodes: program.courses.map((c, index) => ({
        id: c.id,
        title: c.title,
        state: index === 0 ? "mastered" : index === 1 ? "learning" : "not_started",
        retries: 0,
      })),
      evidence: [],
      task: null,
      cards: [],
      mastered: false,
      resumeDone: true,
      program,
    }
    const before = JSON.stringify(program)
    saveSession(session)
    window.history.replaceState(null, "", "/?session=s-plan")
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content:
                'Ohm\'s law links voltage, current and resistance.\n<!--meta {"phase":"teach","nodes":[{"index":0,"state":"mastered"},{"index":1,"state":"learning"},{"index":2,"state":"not_started"}],"checkNode":1}-->',
            },
          },
        ],
      }),
    })
    render(<LearningChat />)
    expect(await screen.findAllByText(/Start with circuit basics/)).not.toHaveLength(0)
    const input = screen.getByLabelText("What do you want to learn?") as HTMLTextAreaElement
    fireEvent.change(input, { target: { value: "Why do we need resistors?" } })
    fireEvent.click(screen.getByRole("button", { name: "Send" }))
    await screen.findByText(/Ohm's law links voltage/)
    await waitFor(() => expect(getSession("s-plan")?.messages.length).toBeGreaterThan(2))
    // The question was answered in chat; the plan stayed exactly as approved.
    const after = getSession("s-plan")?.program
    const stripDepartment = (courses: { department?: string }[]) =>
      courses.map(({ department: _department, ...rest }) => rest)
    expect(after?.goal).toEqual(program.goal)
    expect(stripDepartment(after?.courses ?? [])).toEqual(stripDepartment(program.courses))
    expect(after?.courses.every((c) => c.department === "Electrical Engineering")).toBe(true)
    expect(after?.order).toEqual(program.order)
    expect(after?.placement).toEqual(program.placement)
    expect(after?.pace).toBe(program.pace)
    expect(JSON.stringify(stripDepartment(after?.courses ?? []))).toBe(
      JSON.stringify(stripDepartment(program.courses))
    )
    expect(before).toContain('"subject":"Electrical engineering"')
  })
})
