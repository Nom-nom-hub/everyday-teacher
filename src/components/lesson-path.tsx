import React from "react"
import type { MasteryNode } from "@/lib/mastery"

// The path as a reader sees it on a lesson: the current node is the largest
// thing, with the one before and the one after shown small.
export function LessonPathHeader({
  nodes,
  currentIndex,
  onOpenMap,
}: {
  nodes: MasteryNode[]
  currentIndex: number | null
  onOpenMap?: () => void
}) {
  if (nodes.length === 0) return null
  const current = currentIndex !== null ? nodes[currentIndex] : null
  const previous = currentIndex !== null && currentIndex > 0 ? nodes[currentIndex - 1] : null
  const next =
    currentIndex !== null && currentIndex < nodes.length - 1 ? nodes[currentIndex + 1] : null
  const countLabel = current
    ? `Lesson ${(currentIndex ?? 0) + 1} of ${nodes.length}`
    : `All ${nodes.length} lessons`
  const currentTitle = current ? current.title : "Every lesson is solid."

  return (
    <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3 md:px-6 md:py-4">
      <div className="min-w-0 flex-1">
        {/* Phone: current node full width, before and next small underneath. */}
        <div className="md:hidden">
          <p className="tabular text-[11px] text-stone">{countLabel}</p>
          <p className="mt-1 break-words text-[18px] font-medium leading-snug text-cream">
            {currentTitle}
          </p>
          {(previous || next) && (
            <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[12px] leading-snug text-stone">
              <div className="min-w-0">
                {previous && (
                  <p className="break-words">
                    <span className="text-[10px] font-medium uppercase tracking-[0.08em] text-stone-dark">
                      Before{" "}
                    </span>
                    {previous.title}
                  </p>
                )}
              </div>
              <div className="min-w-0">
                {next && (
                  <p className="break-words">
                    <span className="text-[10px] font-medium uppercase tracking-[0.08em] text-stone-dark">
                      Next{" "}
                    </span>
                    {next.title}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Desktop: before and next small on either side of the current node. */}
        <div className="hidden md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.9fr)_minmax(0,1fr)] md:items-center md:gap-4">
          <div className="min-w-0 text-right">
            {previous && (
              <>
                <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-stone-dark">
                  Before
                </p>
                <p className="mt-0.5 line-clamp-2 break-words text-[12px] leading-snug text-stone">
                  {previous.title}
                </p>
              </>
            )}
          </div>
          <div className="min-w-0 text-center">
            <p className="tabular text-[11px] text-stone">{countLabel}</p>
            <p className="mt-1 break-words text-[20px] font-medium leading-snug text-cream lg:text-[22px]">
              {currentTitle}
            </p>
          </div>
          <div className="min-w-0">
            {next && (
              <>
                <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-stone-dark">
                  Next
                </p>
                <p className="mt-0.5 line-clamp-2 break-words text-[12px] leading-snug text-stone">
                  {next.title}
                </p>
              </>
            )}
          </div>
        </div>
      </div>
      {onOpenMap && (
        <button
          type="button"
          onClick={onOpenMap}
          className="btn-secondary shrink-0 px-4 text-[13px] lg:hidden"
          aria-haspopup="dialog"
        >
          Map
        </button>
      )}
    </div>
  )
}
