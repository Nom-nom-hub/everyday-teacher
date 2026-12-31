// Short running memory for one topic. Kept in the session and sent with every
// reply so the teacher never asks again what it already knows.

import type { EvidenceRecord, MasteryNode } from "@/lib/mastery"
import type { ChatTurn } from "@/lib/sessions"

export interface TopicMemory {
  topic: string
  level: string
  goal: string
  summary: string
  mixups: string[]
}

export interface MemoryProfile {
  level?: string
  goal?: string
}

function clean(text: string, max = 140): string {
  return text.replace(/\s+/g, " ").trim().slice(0, max)
}

export function buildTopicMemory(input: {
  turns: ChatTurn[]
  nodes: MasteryNode[]
  profile?: MemoryProfile
  evidence?: EvidenceRecord[]
}): TopicMemory {
  const { turns, nodes, profile, evidence = [] } = input
  const firstUser = turns.find((turn) => turn.role === "user" && !turn.meta?.aside)
  const topic = firstUser ? clean(firstUser.content, 120) : "New learning topic"
  const level = profile?.level || "beginner"
  const goal = clean(profile?.goal || "", 160)

  const mastered = nodes.filter((node) => node.state === "mastered").length
  const currentIndex = nodes.findIndex((node) => node.state !== "mastered")
  const current = currentIndex >= 0 ? nodes[currentIndex] : null
  const summary = nodes.length
    ? clean(
        current
          ? `Node ${currentIndex + 1} of ${nodes.length} now: ${current.title}. ${mastered} of ${nodes.length} mastered.`
          : `All ${nodes.length} nodes mastered.`,
        200
      )
    : "The plan is not built yet."

  const mixups: string[] = []
  const seen = new Set<string>()
  const add = (line: string) => {
    const key = line.toLowerCase()
    if (!line || seen.has(key) || mixups.length >= 4) return
    seen.add(key)
    mixups.push(clean(line, 180))
  }
  for (let i = evidence.length - 1; i >= 0; i--) {
    const rec = evidence[i]
    if (!rec.result || rec.result === "Solid") continue
    add(`${rec.nodeTitle || "This node"}: ${rec.result} — "${clean(rec.answer, 90)}"`)
  }
  for (const node of nodes) {
    if (node.state === "shaky" || (node.lastResult && node.lastResult !== "Solid")) {
      add(`${node.title}: ${node.lastResult || "shaky"}`)
    }
  }

  return { topic, level, goal, summary, mixups }
}

export function normalizeTopicMemory(input: any): TopicMemory | null {
  if (!input || typeof input !== "object") return null
  if (typeof input.topic !== "string" || !input.topic.trim()) return null
  return {
    topic: clean(input.topic, 120),
    level: clean(typeof input.level === "string" ? input.level : "beginner", 30),
    goal: clean(typeof input.goal === "string" ? input.goal : "", 160),
    summary: clean(typeof input.summary === "string" ? input.summary : "", 200),
    mixups: Array.isArray(input.mixups)
      ? input.mixups
          .filter((item: any): item is string => typeof item === "string" && item.trim().length > 0)
          .slice(0, 4)
          .map((item: string) => clean(item, 180))
      : [],
  }
}

export function memoryPromptBlock(memory: TopicMemory): string {
  const lines = [
    "# Topic memory (keep using it)",
    `- Topic: ${memory.topic}`,
    `- Learner level: ${memory.level}`,
    memory.goal ? `- Learner goal: ${memory.goal}` : "- Learner goal: not given yet",
    `- Where they are: ${memory.summary}`,
  ]
  if (memory.mixups.length > 0) {
    lines.push(`- Mix-ups seen before: ${memory.mixups.join("; ")}`)
  }
  lines.push(
    "Use this memory in every reply. Never ask the learner for something already in this memory. Never restart the topic or repeat a lesson they already moved past."
  )
  return lines.join("\n")
}
