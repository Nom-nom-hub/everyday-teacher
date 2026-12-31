// Build-a-path outline edits and conversion to a normal topic. Pure functions.

import type { MasteryNode, PathPlan } from "./mastery"
import type { ChatTurn } from "./sessions"

export const MIN_PATH_NODES = 4
export const MAX_PATH_NODES = 8

// Accept the path plan from a hidden meta block, or as bare JSON when the
// model drops the comment wrapper.
export function normalizePathPlan(input: unknown): PathPlan | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null
  const rawPlan = input as Record<string, unknown>
  const title = typeof rawPlan.title === "string" ? rawPlan.title.trim().slice(0, 160) : ""
  const nodes: PathPlan["nodes"] = []
  if (Array.isArray(rawPlan.nodes)) {
    for (const item of rawPlan.nodes) {
      if (nodes.length >= MAX_PATH_NODES) break
      if (!item || typeof item !== "object") continue
      const rawNode = item as Record<string, unknown>
      const nodeTitle = typeof rawNode.title === "string" ? rawNode.title.trim().slice(0, 160) : ""
      if (!nodeTitle) continue
      nodes.push({
        title: nodeTitle,
        goal: typeof rawNode.goal === "string" ? rawNode.goal.trim().slice(0, 240) : "",
        task: typeof rawNode.task === "string" ? rawNode.task.trim().slice(0, 500) : "",
      })
    }
  }
  const thinNote = typeof rawPlan.thinNote === "string" ? rawPlan.thinNote.trim().slice(0, 400) : ""
  if (nodes.length === 0 && !thinNote) return null
  const plan: PathPlan = { title, nodes }
  if (thinNote) plan.thinNote = thinNote
  return plan
}

function parseLooseJson(raw: string): unknown {
  let text = raw.trim()
  if (text.startsWith("```")) {
    text = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim()
  }
  try {
    return JSON.parse(text)
  } catch {
    const first = text.indexOf("{")
    const last = text.lastIndexOf("}")
    if (first >= 0 && last > first) {
      try {
        return JSON.parse(text.slice(first, last + 1))
      } catch {
        return null
      }
    }
    return null
  }
}

export function extractPathPlanFromRaw(raw: string): PathPlan | null {
  if (!raw) return null
  let parsed = parseLooseJson(raw)
  if (!parsed) {
    const first = raw.indexOf("{")
    const last = raw.lastIndexOf("}")
    if (first >= 0 && last > first) parsed = parseLooseJson(raw.slice(first, last + 1))
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null
  return normalizePathPlan((parsed as Record<string, unknown>).pathPlan)
}

export function planTitle(plan: PathPlan, fallback = "My material"): string {
  const clean = plan.title.trim()
  return clean || fallback
}

export function canStartPath(plan: PathPlan): boolean {
  return plan.nodes.length > 0 && plan.nodes.every((node) => node.title.trim().length > 0)
}

export function renamePathNode(plan: PathPlan, index: number, title: string): PathPlan {
  if (index < 0 || index >= plan.nodes.length) return plan
  return {
    ...plan,
    nodes: plan.nodes.map((node, i) => (i === index ? { ...node, title } : node)),
  }
}

export function dropPathNode(plan: PathPlan, index: number): PathPlan {
  if (index < 0 || index >= plan.nodes.length) return plan
  return { ...plan, nodes: plan.nodes.filter((_, i) => i !== index) }
}

export function movePathNode(plan: PathPlan, index: number, direction: -1 | 1): PathPlan {
  const target = index + direction
  if (index < 0 || index >= plan.nodes.length || target < 0 || target >= plan.nodes.length) {
    return plan
  }
  const nodes = [...plan.nodes]
  const moved = nodes[index]
  nodes[index] = nodes[target]
  nodes[target] = moved
  return { ...plan, nodes }
}

export function planToNodes(plan: PathPlan): MasteryNode[] {
  return plan.nodes.slice(0, MAX_PATH_NODES).map((node, index) => ({
    id: `n${index + 1}`,
    title: node.title.trim(),
    state: "not_started",
    retries: 0,
  }))
}

// The first turn of a built path: names the topic, node 1, its goal and its
// first task, and opens the normal evidence check so the topic behaves like
// any other.
export function buildPathFirstTurn(plan: PathPlan): ChatTurn {
  const first = plan.nodes[0]
  const lines = [`**${planTitle(plan)}**`, "", `**Node 1 · ${first.title.trim()}**`]
  if (first.goal.trim()) lines.push("", `Goal: ${first.goal.trim()}`)
  lines.push(
    "",
    first.task.trim()
      ? `Your first task: ${first.task.trim()}`
      : "Your first task: explain this node's idea in your own words."
  )
  return {
    role: "assistant",
    content: lines.join("\n"),
    meta: {
      milestones: plan.nodes.slice(0, MAX_PATH_NODES).map((node) => node.title.trim()),
      nodes: [{ index: 0, state: "learning" }],
      phase: "check",
      checkNode: 0,
    },
  }
}
