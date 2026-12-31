import React from "react"
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { LearningChat } from "@/components/learning-chat"
import { saveAIConfig } from "@/lib/ai/client-config"
import { loadSessions } from "@/lib/sessions"

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: any) => (
    <a href={typeof href === "string" ? href : "#"} {...props}>
      {children}
    </a>
  ),
}))

const lessonMeta = {
  milestones: ["Budget: fixed and variable costs"],
  nodes: [{ index: 0, state: "learning" }],
  phase: "check",
  checkNode: 0,
  diagram: {
    kind: "steps",
    title: "How a monthly budget works",
    items: [
      { label: "Income", detail: "Money in" },
      { label: "Fixed costs", detail: "Rent, phone" },
      { label: "Savings", detail: "Pay yourself first" },
    ],
  },
  quickCheck: {
    question: "Which one is a fixed cost?",
    options: ["Rent", "Groceries"],
    answer: 0,
    feedback: "Rent stays the same each month.",
  },
  checkTask: "Name one fixed cost from your own life and say why.",
  mastered: false,
}

const reply = (content: string, meta: unknown) => ({
  ok: true,
  json: async () => ({
    choices: [
      {
        message: {
          content: `${content}\n<!--meta ${JSON.stringify(meta)}-->`,
        },
      },
    ],
  }),
})

describe("Round 11 lessons", () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    window.localStorage.clear()
    window.history.replaceState(null, "", "/")
    fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
    saveAIConfig({
      apiKey: "sk-test",
      baseUrl: "https://www.freeai.com/api/v1",
      model: "auto/chat:free",
    })
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    window.localStorage.clear()
    window.history.replaceState(null, "", "/")
  })

  it("streams a reply with stage lines and shows the text as it arrives", async () => {
    let releaseFirst: () => void = () => {}
    let releaseSecond: () => void = () => {}
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve
    })
    const secondGate = new Promise<void>((resolve) => {
      releaseSecond = resolve
    })
    const encoder = new TextEncoder()
    const chunks = [{ delta: "A budget " }, { delta: "starts with income." }]
    let reads = 0
    fetchMock.mockResolvedValue({
      ok: true,
      headers: { get: () => "text/event-stream" },
      body: {
        getReader() {
          return {
            async read() {
              if (reads === 0) {
                await firstGate
                reads++
                return {
                  done: false,
                  value: encoder.encode(`data: ${JSON.stringify(chunks[0])}\n\n`),
                }
              }
              if (reads === 1) {
                await secondGate
                reads++
                return {
                  done: false,
                  value: encoder.encode(`data: ${JSON.stringify(chunks[1])}\n\n`),
                }
              }
              return { done: true, value: undefined }
            },
          }
        },
      },
    })

    render(<LearningChat />)
    await screen.findByText("Try asking")
    const input = screen.getByLabelText("What do you want to learn?") as HTMLTextAreaElement
    fireEvent.change(input, { target: { value: "teach me budgeting basics" } })
    fireEvent.click(screen.getByRole("button", { name: "Send" }))

    // Honest stage line while nothing has arrived yet.
    expect(await screen.findByText("Writing the explanation…")).toBeTruthy()

    releaseFirst()
    expect(await screen.findByText("A budget")).toBeTruthy()

    releaseSecond()
    expect(await screen.findByText(/A budget\s+starts with income\./)).toBeTruthy()
  })

  it("shows the lesson diagram, quick check gate, evidence task, and two stuck re-teaches then split", async () => {
    const calls: any[] = []
    fetchMock.mockImplementation(async (_url: string, init: any) => {
      const body = JSON.parse(String(init?.body ?? "{}"))
      calls.push(body)
      if (body.stuck?.round === 1) {
        return reply(
          "Another way: think of your phone bill, same amount every month.",
          {
            ...lessonMeta,
            reteach: undefined,
          }
        )
      }
      if (body.stuck?.round === 2) {
        return reply(
          "Third way, in numbered steps: 1) list money in, 2) list rent, 3) list food.",
          { ...lessonMeta }
        )
      }
      if (body.splitNode) {
        return reply("First smaller lesson: what a fixed cost is.", {
          ...lessonMeta,
          splitTitles: ["Spot fixed costs", "Spot variable costs"],
        })
      }
      return reply("A real lesson about fixed costs with an example of 1,200 rent.", lessonMeta)
    })

    render(<LearningChat />)
    await screen.findByText("Try asking")

    // Starter goals fill the start box when tapped.
    expect(screen.getByRole("button", { name: "budgeting basics" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "read a payslip" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "prepare for an interview" })).toBeTruthy()
    const input = screen.getByLabelText("What do you want to learn?") as HTMLTextAreaElement
    fireEvent.click(screen.getByRole("button", { name: "read a payslip" }))
    expect(input.value).toBe("read a payslip")

    fireEvent.change(input, { target: { value: "Teach me fixed and variable costs" } })
    fireEvent.click(screen.getByRole("button", { name: "Send" }))

    // Lesson, diagram, then quick check. The evidence check waits for the tap.
    expect(await screen.findByText(/A real lesson about fixed costs/)).toBeTruthy()
    expect(screen.getByRole("img", { name: "How a monthly budget works" })).toBeTruthy()
    expect(screen.getByText("Which one is a fixed cost?")).toBeTruthy()
    expect(screen.queryByText("Evidence check")).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Rent" }))
    expect(await screen.findByText("Evidence check")).toBeTruthy()
    expect(screen.getByText("Name one fixed cost from your own life and say why.")).toBeTruthy()

    // First I'm stuck: first re-teach, then the button returns.
    fireEvent.click(screen.getByRole("button", { name: "I'm stuck" }))
    expect(await screen.findByText(/Another way/)).toBeTruthy()
    expect(calls.some((c) => c.stuck?.round === 1)).toBe(true)

    // Second I'm stuck: second re-teach, then the split offer replaces it.
    fireEvent.click(screen.getByRole("button", { name: "I'm stuck" }))
    expect(await screen.findByText(/Third way/)).toBeTruthy()
    expect(calls.some((c) => c.stuck?.round === 2)).toBe(true)
    expect(screen.queryByRole("button", { name: "I'm stuck" })).toBeNull()
    const splitButton = await screen.findByRole("button", {
      name: "Split into two smaller nodes",
    })
    expect(splitButton).toBeTruthy()

    // Split gives two smaller nodes and teaches the first one.
    fireEvent.click(splitButton)
    expect(await screen.findByText(/First smaller lesson/)).toBeTruthy()
    expect(calls.some((c) => c.splitNode?.nodeIndex === 0)).toBe(true)
    expect(screen.getAllByText(/Lesson 1 of 2/).length).toBeGreaterThan(0)
    expect(screen.getAllByText("Spot variable costs").length).toBeGreaterThan(0)
    expect(loadSessions().at(-1)?.nodes.map((n) => n.title)).toEqual([
      "Spot fixed costs",
      "Spot variable costs",
    ])
  })
})
