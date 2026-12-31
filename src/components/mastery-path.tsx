import React from "react"
import {
  masteredCount,
  shakyCount,
  type MasteryNode,
  type NodeState,
} from "@/lib/mastery"

export const NODE_BAR_COLORS: Record<NodeState, string> = {
  mastered: "bg-cream",
  shaky: "border border-cream/60 bg-transparent",
  learning: "bg-cream/35",
  not_started: "bg-line-strong",
}

function stateLabel(node: MasteryNode, isCurrent: boolean): string {
  if (node.state === "mastered") return "Mastered"
  if (node.state === "shaky") return "Shaky"
  if (isCurrent) return "Now"
  if (node.state === "learning") return "In progress"
  return "Upcoming"
}

function NodeMarker({ node, isCurrent }: { node: MasteryNode; isCurrent: boolean }) {
  if (node.state === "mastered") {
    return (
      <span
        className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-cream text-[10px] leading-none text-night"
        aria-hidden="true"
      >
        ✓
      </span>
    )
  }
  if (isCurrent || node.state === "learning" || node.state === "shaky") {
    return (
      <span
        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-cream ${
          node.state === "shaky" ? "border-dashed" : ""
        }`}
        aria-hidden="true"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-cream" />
      </span>
    )
  }
  return (
    <span
      className="mt-0.5 h-4 w-4 shrink-0 rounded-full border border-line-strong"
      aria-hidden="true"
    />
  )
}

export function MasteryPathList({
  nodes,
  currentIndex,
  onTeachBack,
  teachBackDisabled = false,
}: {
  nodes: MasteryNode[]
  currentIndex: number | null
  onTeachBack?: (node: MasteryNode) => void
  teachBackDisabled?: boolean
}) {
  return (
    <ol className="space-y-1">
      {nodes.map((node, index) => {
        const isCurrent = index === currentIndex
        return (
          <li
            key={node.id}
            className={`rounded-[12px] px-2 py-2.5 ${isCurrent ? "bg-night-2" : ""}`}
          >
            <div className="flex items-start gap-3">
              <NodeMarker node={node} isCurrent={isCurrent} />
              <span
                className={`min-w-0 flex-1 break-words text-[14px] leading-snug ${
                  isCurrent ? "text-cream" : node.state === "mastered" ? "text-stone" : "text-cream-muted"
                }`}
              >
                {node.title}
              </span>
              <span
                className={`mt-0.5 shrink-0 text-[11px] ${
                  isCurrent ? "text-cream" : "text-stone-dark"
                }`}
              >
                {stateLabel(node, isCurrent)}
              </span>
            </div>
            {node.state === "mastered" && onTeachBack && (
              <button
                type="button"
                onClick={() => onTeachBack(node)}
                disabled={teachBackDisabled}
                className="btn-secondary ml-7 mt-2 min-h-[44px] px-4 text-[12px]"
              >
                Teach it back
              </button>
            )}
          </li>
        )
      })}
    </ol>
  )
}

// Calm side panel for wide screens: current node named at the top, then the
// full path with done, current, and upcoming markers.
export function MasteryPathPanel({
  nodes,
  currentIndex,
  mastered,
  masteredAt = null,
  onTeachBack,
  teachBackDisabled = false,
}: {
  nodes: MasteryNode[]
  currentIndex: number | null
  mastered: boolean
  masteredAt?: number | null
  onTeachBack?: (node: MasteryNode) => void
  teachBackDisabled?: boolean
}) {
  const total = nodes.length
  const solid = masteredCount(nodes)
  const shaky = shakyCount(nodes)
  const currentNode = currentIndex !== null ? nodes[currentIndex] : null
  const allSolid = total > 0 && solid === total

  return (
    <section className="panel p-5" aria-label="Mastery path">
      <div className="flex items-center justify-between gap-3">
        <p className="eyebrow">Mastery path</p>
        {total > 0 && (
          <span className="tabular text-[12px] text-stone">
            {solid} of {total} solid
          </span>
        )}
      </div>

      {total === 0 ? (
        <div className="mt-4">
          <p className="text-[15px] leading-[1.55] text-cream-muted">
            Your path appears here when the teacher makes a plan.
          </p>
          <p className="mt-2 text-[13px] leading-[1.55] text-stone">
            Each lesson teaches one idea and ends with a short evidence check.
          </p>
        </div>
      ) : (
        <>
          <p className="tabular mt-4 text-[12px] text-stone">
            {currentIndex !== null ? `Lesson ${currentIndex + 1} of ${total}` : `All ${total} lessons`}
            {shaky > 0 ? ` · ${shaky} shaky` : ""}
          </p>
          <h2 className="mt-1.5 text-[18px] leading-snug text-cream">
            {currentNode ? currentNode.title : "Every lesson is solid."}
          </h2>

          <div className="mt-4 flex gap-1" aria-hidden="true">
            {nodes.map((node) => (
              <span
                key={node.id}
                className={`h-1 flex-1 rounded-full ${NODE_BAR_COLORS[node.state]}`}
              />
            ))}
          </div>

          <div className="mt-5 border-t border-line pt-3">
            <MasteryPathList
              nodes={nodes}
              currentIndex={currentIndex}
              onTeachBack={onTeachBack}
              teachBackDisabled={teachBackDisabled}
            />
          </div>

          {mastered && allSolid && (
            <p className="mt-4 rounded-full bg-cream px-3 py-1.5 text-center text-[12px] font-medium text-night">
              Topic mastered
              {masteredAt ? ` · ${new Date(masteredAt).toLocaleDateString()}` : ""}
            </p>
          )}
        </>
      )}
    </section>
  )
}
