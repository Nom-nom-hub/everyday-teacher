import { describe, expect, it } from "vitest"
import { buildTopicMemory, memoryPromptBlock, normalizeTopicMemory } from "@/lib/memory"
import type { EvidenceRecord, MasteryNode } from "@/lib/mastery"
import type { ChatTurn } from "@/lib/sessions"

const nodes: MasteryNode[] = [
  { id: "n1", title: "Fixed and variable costs", state: "mastered", lastResult: "Solid", retries: 0 },
  { id: "n2", title: "Contribution margin", state: "learning", retries: 0 },
]

const evidence: EvidenceRecord[] = [
  {
    nodeId: "n1",
    nodeTitle: "Fixed and variable costs",
    answer: "Rent changes with output",
    reasoning: "I guessed",
    confidence: "Low",
    result: "A mix-up",
    date: 1,
    process: "Typed",
  },
]

describe("topic memory", () => {
  it("builds topic, level, goal, place, and mix-ups", () => {
    const turns: ChatTurn[] = [
      { role: "user", content: "I want to understand business costs for my bakery." },
      { role: "assistant", content: "Let us start with fixed costs." },
    ]
    const memory = buildTopicMemory({
      turns,
      nodes,
      profile: { level: "intermediate", goal: "Run my bakery books" },
      evidence,
    })
    expect(memory.topic).toContain("business costs")
    expect(memory.level).toBe("intermediate")
    expect(memory.goal).toBe("Run my bakery books")
    expect(memory.summary).toContain("Contribution margin")
    expect(memory.mixups.join(" ")).toContain("Rent changes with output")
    const block = memoryPromptBlock(memory)
    expect(block).toContain("Never ask the learner for something already in this memory")
    expect(block).toContain("Rent changes with output")
  })

  it("normalizes stored memory and rejects bad input", () => {
    expect(normalizeTopicMemory(null)).toBeNull()
    expect(normalizeTopicMemory({ topic: "  " })).toBeNull()
    const normalized = normalizeTopicMemory({
      topic: "  Costs  ",
      level: "beginner",
      summary: " Node 1",
      mixups: ["  guessed rent  ", 3, ""],
    })
    expect(normalized).toEqual({
      topic: "Costs",
      level: "beginner",
      goal: "",
      summary: "Node 1",
      mixups: ["guessed rent"],
    })
  })
})
