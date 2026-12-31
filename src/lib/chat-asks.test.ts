import { describe, expect, it } from "vitest"
import {
  askBackCount,
  isFreeFormAsk,
  isVagueAnswer,
  nextAskBackAction,
} from "@/lib/chat-asks"
import type { ChatTurn } from "@/lib/sessions"

const ask = (nodeIndex: number, count: number): ChatTurn => ({
  role: "assistant",
  content: "Can you say a bit more?",
  meta: { aside: true, askBack: { nodeIndex, count } },
})

describe("isFreeFormAsk", () => {
  it("detects learner asks", () => {
    expect(isFreeFormAsk("why does it matter")).toBe(true)
    expect(isFreeFormAsk("another example")).toBe(true)
    expect(isFreeFormAsk("say it simpler")).toBe(true)
    expect(isFreeFormAsk("show me")).toBe(true)
    expect(isFreeFormAsk("what about X?")).toBe(true)
    expect(isFreeFormAsk("Why?")).toBe(true)
  })

  it("does not treat a real answer as an ask", () => {
    expect(isFreeFormAsk("Rent stays the same each month.")).toBe(false)
    expect(isFreeFormAsk("A fixed cost does not change with output.")).toBe(false)
  })
})

describe("isVagueAnswer", () => {
  it("flags too short, guessing, filler, and off-topic replies", () => {
    expect(isVagueAnswer("idk")).toBe(true)
    expect(isVagueAnswer("maybe")).toBe(true)
    expect(isVagueAnswer("no idea")).toBe(true)
    expect(isVagueAnswer("rent")).toBe(true)
    expect(isVagueAnswer("I guess so")).toBe(true)
    expect(isVagueAnswer("...")).toBe(true)
    expect(isVagueAnswer("https://example.com")).toBe(true)
  })

  it("does not flag a real answer", () => {
    expect(isVagueAnswer("Rent is a fixed cost because it does not change each month.")).toBe(false)
    expect(isVagueAnswer("Fixed costs stay the same when production changes.")).toBe(false)
  })
})

describe("ask-back limit", () => {
  it("asks back once and twice, then moves to a smaller step", () => {
    const start: ChatTurn[] = [{ role: "user", content: "What is a fixed cost?" }]
    expect(nextAskBackAction(start, 0)).toBe("ask_back")
    expect(askBackCount([...start, ask(0, 1)], 0)).toBe(1)
    expect(nextAskBackAction([...start, ask(0, 1)], 0)).toBe("ask_back")
    const two: ChatTurn[] = [
      ...start,
      ask(0, 1),
      { role: "user", content: "idk", meta: { aside: true } },
      ask(0, 2),
    ]
    expect(askBackCount(two, 0)).toBe(2)
    expect(nextAskBackAction(two, 0)).toBe("smaller_step")
  })

  it("resets the count after a real answer", () => {
    const turns: ChatTurn[] = [
      { role: "user", content: "What is a fixed cost?" },
      ask(0, 1),
      { role: "user", content: "idk", meta: { aside: true } },
      ask(0, 2),
      { role: "user", content: "Rent stays the same each month." },
    ]
    expect(askBackCount(turns, 0)).toBe(0)
    expect(nextAskBackAction(turns, 0)).toBe("ask_back")
  })

  it("ignores free-form asides between ask-backs and counts per node", () => {
    const turns: ChatTurn[] = [
      { role: "user", content: "What is a fixed cost?" },
      ask(0, 1),
      { role: "user", content: "why does it matter", meta: { aside: true } },
      { role: "assistant", content: "It matters for pricing.", meta: { aside: true } },
    ]
    expect(askBackCount(turns, 0)).toBe(1)
    expect(askBackCount(turns, 1)).toBe(0)
  })
})
