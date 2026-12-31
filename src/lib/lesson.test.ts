import { describe, it, expect } from "vitest"
import {
  MAX_RETEACHES,
  lessonOrder,
  nextStuckAction,
  quickCheckPending,
  reteachCount,
  splitNodeInState,
  latestCheckTask,
} from "@/lib/lesson"
import { emptyLessonState, getCheckProgress, type LessonState, type TeacherMeta } from "@/lib/mastery"
import type { ChatTurn } from "@/lib/sessions"
import { splitTeacherReply } from "@/lib/learning-meta"

function assistant(meta: TeacherMeta, content = "Lesson"): ChatTurn {
  return { role: "assistant", content, meta }
}

const quickCheck = {
  question: "Which one is a fixed cost?",
  options: ["Rent", "Groceries"],
  answer: 0,
  feedback: "Rent stays the same each month.",
}

const diagram = {
  kind: "steps" as const,
  title: "How a budget works",
  items: [{ label: "Income" }, { label: "Fixed costs" }, { label: "Savings" }],
}

const baseState: LessonState = {
  ...emptyLessonState(),
  nodes: [{ id: "n1", title: "Budget", state: "learning", retries: 0 }],
}

describe("lesson order", () => {
  it("opens with the lesson, then diagram, quick check, and evidence check", () => {
    expect(
      lessonOrder({
        phase: "check",
        checkNode: 0,
        diagram,
        quickCheck,
        checkTask: "Name one fixed cost from your life.",
      })
    ).toEqual(["lesson", "diagram", "quickCheck", "evidenceCheck"])
  })

  it("omits the diagram when the idea has no parts, steps, or comparison", () => {
    expect(
      lessonOrder({ phase: "check", quickCheck, checkTask: "Say why." })
    ).toEqual(["lesson", "quickCheck", "evidenceCheck"])
  })

  it("keeps the evidence check closed until the quick check gets one tap", () => {
    const lesson = assistant({ phase: "check", checkNode: 0, quickCheck, checkTask: "Task" })
    expect(quickCheckPending(lesson.meta)).toBe(true)
    expect(getCheckProgress([lesson]).open).toBe(false)

    const answered: ChatTurn = {
      ...lesson,
      meta: { ...lesson.meta, quickCheckChoice: 1 },
    }
    expect(quickCheckPending(answered.meta)).toBe(false)
    const progress = getCheckProgress([answered])
    expect(progress.open).toBe(true)
    expect(progress.stage).toBe("answer")
    expect(progress.nodeIndex).toBe(0)
    expect(latestCheckTask([answered])).toBe("Task")
  })

  it("parses lesson meta fields from a hidden comment", () => {
    const raw = `A real lesson.\n<!--meta {"phase":"check","checkNode":0,"diagram":${JSON.stringify(
      diagram
    )},"quickCheck":${JSON.stringify(
      quickCheck
    )},"checkTask":"Name one fixed cost from your life.","reteach":{"nodeIndex":0,"round":1}}-->`
    const { text, meta } = splitTeacherReply(raw)
    expect(text).toBe("A real lesson.")
    expect(meta.phase).toBe("check")
    expect(meta.diagram?.kind).toBe("steps")
    expect(meta.diagram?.items).toHaveLength(3)
    expect(meta.quickCheck?.options).toEqual(["Rent", "Groceries"])
    expect(meta.quickCheck?.answer).toBe(0)
    expect(meta.checkTask).toBe("Name one fixed cost from your life.")
    expect(meta.reteach).toEqual({ nodeIndex: 0, round: 1 })
  })
})

describe("two re-teach limit", () => {
  it("offers a re-teach twice, then offers a split", () => {
    const turns: ChatTurn[] = [assistant({ phase: "check", checkNode: 0, quickCheck })]
    expect(MAX_RETEACHES).toBe(2)
    expect(reteachCount(turns, 0)).toBe(0)
    expect(nextStuckAction(turns, 0)).toBe("reteach")

    turns.push(assistant({ phase: "check", checkNode: 0, reteach: { nodeIndex: 0, round: 1 } }))
    expect(reteachCount(turns, 0)).toBe(1)
    expect(nextStuckAction(turns, 0)).toBe("reteach")

    turns.push(assistant({ phase: "check", checkNode: 0, reteach: { nodeIndex: 0, round: 2 } }))
    expect(reteachCount(turns, 0)).toBe(2)
    expect(nextStuckAction(turns, 0)).toBe("split")
  })

  it("counts re-teaches for one node only", () => {
    const turns: ChatTurn[] = [
      assistant({ phase: "check", checkNode: 0, reteach: { nodeIndex: 0, round: 1 } }),
      assistant({ phase: "check", checkNode: 0, reteach: { nodeIndex: 0, round: 2 } }),
    ]
    expect(reteachCount(turns, 1)).toBe(0)
    expect(nextStuckAction(turns, 1)).toBe("reteach")
  })

  it("resets the count after a split gives two smaller nodes", () => {
    const turns: ChatTurn[] = [
      assistant({ phase: "check", checkNode: 0, reteach: { nodeIndex: 0, round: 1 } }),
      assistant({ phase: "check", checkNode: 0, reteach: { nodeIndex: 0, round: 2 } }),
      assistant({
        phase: "check",
        checkNode: 0,
        splitTitles: ["Budget: needs", "Budget: wants"],
      }),
    ]
    expect(reteachCount(turns, 0)).toBe(0)
    expect(nextStuckAction(turns, 0)).toBe("reteach")
  })

  it("splits one node into two smaller nodes in order", () => {
    const next = splitNodeInState(baseState, 0, ["Budget: needs", "Budget: wants"])
    expect(next.nodes).toHaveLength(2)
    expect(next.nodes[0]).toMatchObject({
      id: "n1a",
      title: "Budget: needs",
      state: "learning",
    })
    expect(next.nodes[1]).toMatchObject({
      id: "n1b",
      title: "Budget: wants",
      state: "not_started",
    })
    expect(next.phase).toBe("teach")
    expect(next.checkNode).toBeNull()
  })
})
