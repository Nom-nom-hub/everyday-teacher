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

async function startLesson(fetchMock: ReturnType<typeof vi.fn>, calls: any[]) {
  fetchMock.mockImplementation(async (_url: string, init: any) => {
    const body = JSON.parse(String(init?.body ?? "{}"))
    calls.push(body)
    if (body.aside) {
      return reply("It matters because fixed costs decide your break-even point.", { aside: true })
    }
    if (body.imageWork) {
      return reply(
        "I see 2x + 3 = 7. You got the first step right, then dropped the 3. Fix: subtract 3 from both sides, so $2x = 4$ and $x = 2$. Try: $3x + 6 = 15$.",
        { aside: true }
      )
    }
    if (body.simplify) {
      return reply("Simple: fixed costs stay the same every month.", {})
    }
    return reply("A real lesson about fixed costs.", lessonMeta)
  })
  render(<LearningChat />)
  await screen.findByText("Try asking")
  const input = screen.getByLabelText("What do you want to learn?") as HTMLTextAreaElement
  fireEvent.change(input, { target: { value: "Teach me fixed and variable costs" } })
  fireEvent.click(screen.getByRole("button", { name: "Send" }))
  await screen.findByText(/A real lesson about fixed costs/)
}

describe("Round 12 advanced chat", () => {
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

  it("answers a free-form why mid-lesson without moving the quick check or place", async () => {
    const calls: any[] = []
    await startLesson(fetchMock, calls)

    const input = screen.getByLabelText("What do you want to learn?") as HTMLTextAreaElement
    // Composer is open during the quick-check gate so asks still work.
    expect(input.disabled).toBe(false)
    fireEvent.change(input, { target: { value: "why does it matter" } })
    fireEvent.click(screen.getByRole("button", { name: "Send" }))

    expect(await screen.findByText(/It matters because fixed costs/)).toBeTruthy()
    const asideCall = calls.find((c) => c.aside === true)
    expect(asideCall).toBeTruthy()
    expect(asideCall.topicMemory.topic).toContain("fixed and variable costs")
    expect(asideCall.topicMemory.level).toBe("beginner")
    // Still where we were: quick check is still waiting and not graded.
    expect(screen.getByText("Which one is a fixed cost?")).toBeTruthy()
    expect((screen.getByLabelText("What do you want to learn?") as HTMLTextAreaElement).placeholder).toContain(
      "pick an answer"
    )
  })

  it("re-sends a reply simpler and replaces it in place", async () => {
    const calls: any[] = []
    await startLesson(fetchMock, calls)
    const before = loadSessions().at(-1)?.messages.length

    fireEvent.click(screen.getByRole("button", { name: "Explain simpler" }))
    expect(await screen.findByText("Simple: fixed costs stay the same every month.")).toBeTruthy()
    const simplifyCall = calls.find((c) => c.simplify === true)
    expect(simplifyCall).toBeTruthy()
    expect(simplifyCall.topicMemory.topic).toContain("fixed and variable costs")
    expect(screen.queryByText(/A real lesson about fixed costs/)).toBeNull()
    expect(loadSessions().at(-1)?.messages.length).toBe(before)
    expect(screen.getByText("Which one is a fixed cost?")).toBeTruthy()
  })

  it("attaches an image of work, sends it as an image message, and shows the worked answer", async () => {
    const calls: any[] = []
    await startLesson(fetchMock, calls)

    const fileInput = screen.getByLabelText("Choose an image of your work") as HTMLInputElement
    const png = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], "sum.png", {
      type: "image/png",
    })
    fireEvent.change(fileInput, { target: { files: [png] } })
    expect(await screen.findByAltText("Attached work ready to send")).toBeTruthy()

    const input = screen.getByLabelText("What do you want to learn?") as HTMLTextAreaElement
    fireEvent.change(input, { target: { value: "I got stuck on this sum" } })
    fireEvent.click(screen.getByRole("button", { name: "Send" }))

    expect(await screen.findByText(/I see 2x \+ 3 = 7/)).toBeTruthy()
    const imageCall = calls.find((c) => c.imageWork === true)
    expect(imageCall).toBeTruthy()
    const lastMessage = imageCall.messages[imageCall.messages.length - 1]
    expect(Array.isArray(lastMessage.content)).toBe(true)
    expect(lastMessage.content[0]).toEqual({ type: "text", text: "I got stuck on this sum" })
    expect(lastMessage.content[1].type).toBe("image_url")
    expect(lastMessage.content[1].image_url.url.startsWith("data:image/png;base64,")).toBe(true)
    // Still in the lesson with the quick check waiting.
    expect(screen.getByText("Which one is a fixed cost?")).toBeTruthy()
  })

  it("asks back at most twice on vague answers, then moves to a smaller step", async () => {
    const calls: any[] = []
    await startLesson(fetchMock, calls)
    // Finish the quick check so the evidence check is open.
    fireEvent.click(screen.getByRole("button", { name: "Rent" }))
    expect(await screen.findByText("Evidence check")).toBeTruthy()

    fetchMock.mockImplementation(async (_url: string, init: any) => {
      const body = JSON.parse(String(init?.body ?? "{}"))
      calls.push(body)
      if (body.askBack?.smallerStep) {
        return reply("Small step: think of your phone bill. Does it change each month?", {
          aside: true,
          smallerStep: { nodeIndex: 0 },
        })
      }
      if (body.askBack) {
        return reply("Can you say a bit more about why?", { aside: true })
      }
      return reply("Unexpected", lessonMeta)
    })

    const input = () => screen.getByLabelText(/Write your answer|What do you want/) as HTMLTextAreaElement
    fireEvent.change(input(), { target: { value: "idk" } })
    fireEvent.click(screen.getByRole("button", { name: "Send" }))
    expect(await screen.findByText("Can you say a bit more about why?")).toBeTruthy()
    expect(calls.at(-1).askBack).toMatchObject({ count: 1, smallerStep: false })
    expect(screen.getByText("Evidence check")).toBeTruthy()

    fireEvent.change(input(), { target: { value: "maybe" } })
    fireEvent.click(screen.getByRole("button", { name: "Send" }))
    await waitFor(() => expect(calls.at(-1).askBack).toMatchObject({ count: 2, smallerStep: false }))
    expect((await screen.findAllByText("Can you say a bit more about why?")).length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText("Evidence check")).toBeTruthy()

    fireEvent.change(input(), { target: { value: "no idea" } })
    fireEvent.click(screen.getByRole("button", { name: "Send" }))
    expect(await screen.findByText(/Small step: think of your phone bill/)).toBeTruthy()
    expect(calls.at(-1).askBack).toMatchObject({ smallerStep: true })
    expect(screen.getByText("Evidence check")).toBeTruthy()

    const messages = loadSessions().at(-1)?.messages ?? []
    const askBacks = messages.filter((m) => m.meta?.askBack)
    const smaller = messages.filter((m) => m.meta?.smallerStep)
    expect(askBacks.length).toBe(2)
    expect(smaller.length).toBe(1)
  })
})
