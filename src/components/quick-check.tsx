import React from "react"
import type { QuickCheck } from "@/lib/mastery"

// One-tap quick check shown after the lesson, before the evidence check.
export function QuickCheckCard({
  quickCheck,
  choice,
  disabled = false,
  onChoose,
}: {
  quickCheck: QuickCheck
  choice?: number
  disabled?: boolean
  onChoose: (index: number) => void
}) {
  const answered = typeof choice === "number"
  const right = quickCheck.answer
  return (
    <section
      aria-label="Knowledge check"
      className="rounded-[18px] rounded-bl-[6px] border border-line bg-night-2 px-4 py-3.5"
    >
      <p className="eyebrow">Knowledge check</p>
      <p className="mt-1.5 text-[15px] leading-[1.5] text-cream">{quickCheck.question}</p>
      <div className="mt-3 flex flex-col gap-2">
        {quickCheck.options.map((option, index) => {
          const isChosen = choice === index
          const isRight = answered && index === right
          return (
            <button
              key={index}
              type="button"
              onClick={() => onChoose(index)}
              disabled={disabled || answered}
              aria-pressed={isChosen}
              className={`min-h-[44px] rounded-[14px] border px-4 py-2 text-left text-[14px] leading-snug transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream disabled:opacity-100 ${
                isRight
                  ? "border-cream/70 bg-cream/10 text-cream"
                  : isChosen
                    ? "border-[#e08a7a]/60 bg-night text-cream-muted"
                    : answered
                      ? "border-line bg-night-2 text-stone"
                      : "border-line bg-night text-cream-muted hover:border-line-strong hover:text-cream"
              }`}
            >
              {option}
              {answered && isRight ? " ✓" : answered && isChosen ? " ✕" : ""}
            </button>
          )
        })}
      </div>
      {answered && (
        <p role="status" className="mt-3 text-[13px] leading-[1.5] text-cream-muted">
          {choice === right ? "That's right." : `Not quite. The answer is "${quickCheck.options[right]}".`}
          {quickCheck.feedback ? ` ${quickCheck.feedback}` : ""}
        </p>
      )}
    </section>
  )
}
