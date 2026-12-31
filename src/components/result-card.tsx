import React from "react"
import { RichText } from "@/components/markdown"
import type { EvidenceRecord } from "@/lib/mastery"
import type { NextMoveOption } from "@/lib/mastery"

interface ResultCardProps {
  resultWord: string
  nodeTitle?: string
  nodeNumber: number | null
  nodeTotal: number
  explanation: string
  evidence?: EvidenceRecord
  moves: NextMoveOption[]
  recommendedReason: string
  loading: boolean
  onMove: (id: NextMoveOption["id"], label: string) => void
  canRead?: boolean
  isSpeaking?: boolean
  onToggleRead?: () => void
  copied?: boolean
  onCopy?: () => void
  onExplainSimpler?: () => void
  simplerBusy?: boolean
}

function ProcessValue({ evidence }: { evidence?: EvidenceRecord }) {
  if (evidence?.process) return <>{evidence.process}</>
  return <>Typed in the chat</>
}

// Evidence panel shown after a check: plain result word, short teacher note,
// then Response, Reasoning, Confidence, and Process as labelled rows, then the
// next-move choices with the recommendation marked.
export function ResultCard({
  resultWord,
  nodeTitle,
  nodeNumber,
  nodeTotal,
  explanation,
  evidence,
  moves,
  recommendedReason,
  loading,
  onMove,
  canRead = false,
  isSpeaking = false,
  onToggleRead,
  copied = false,
  onCopy,
  onExplainSimpler,
  simplerBusy = false,
}: ResultCardProps) {
  const rows: { label: string; value: React.ReactNode }[] = [
    { label: "Response", value: evidence?.answer || "—" },
    { label: "Reasoning", value: evidence?.reasoning || "—" },
    { label: "Confidence", value: evidence?.confidence || "—" },
    { label: "Process", value: <ProcessValue evidence={evidence} /> },
  ]

  const recommended = moves.find((move) => move.recommended)

  return (
    <section aria-label="Evidence check result" className="panel-soft p-5 md:p-6">
      <div className="flex items-start justify-between gap-3">
        <p className="eyebrow">
          Evidence check
          {nodeNumber !== null ? ` · Lesson ${nodeNumber} of ${nodeTotal}` : ""}
        </p>
        <div className="flex flex-wrap items-center justify-end gap-0.5">
          {canRead && onToggleRead && (
            <button
              type="button"
              onClick={onToggleRead}
              aria-label={isSpeaking ? "Stop reading aloud" : "Read reply aloud"}
              className="shrink-0 rounded-full px-2 py-1 text-[12px] text-stone transition-colors hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream"
            >
              {isSpeaking ? "Stop" : "Read aloud"}
            </button>
          )}
          {onCopy && (
            <button
              type="button"
              onClick={onCopy}
              className="shrink-0 rounded-full px-2 py-1 text-[12px] text-stone transition-colors hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream"
            >
              {copied ? "Copied" : "Copy"}
            </button>
          )}
          {onExplainSimpler && (
            <button
              type="button"
              onClick={onExplainSimpler}
              disabled={simplerBusy || loading}
              className="shrink-0 rounded-full px-2 py-1 text-[12px] text-stone transition-colors hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream disabled:opacity-40"
            >
              Explain simpler
            </button>
          )}
        </div>
      </div>
      <h3 className="mt-2 text-[28px] font-normal leading-[1.1] tracking-[-0.02em] text-cream md:text-[32px]">
        {resultWord}
      </h3>
      {nodeTitle && <p className="mt-1.5 text-[14px] leading-snug text-stone">{nodeTitle}</p>}

      {explanation && (
        <div className="mt-4">
          <RichText text={explanation} />
        </div>
      )}

      <dl className="mt-5 divide-y divide-line border-y border-line">
        {rows.map((row) => (
          <div
            key={row.label}
            className="grid gap-1 py-3 sm:grid-cols-[104px_minmax(0,1fr)] sm:gap-4"
          >
            <dt className="text-[11px] font-medium uppercase tracking-[0.08em] text-stone">
              {row.label}
            </dt>
            <dd className="whitespace-pre-wrap break-words text-[14px] leading-[1.55] text-cream-muted">
              {row.value}
            </dd>
          </div>
        ))}
      </dl>

      {moves.length > 0 && (
        <div className="mt-5">
          <p className="eyebrow">Next move</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {moves.map((move) => (
              <button
                key={move.id}
                type="button"
                onClick={() => onMove(move.id, move.label)}
                disabled={loading}
                className={
                  move.recommended
                    ? "btn-primary min-h-[44px] px-4 py-2 text-left text-[14px]"
                    : "btn-secondary min-h-[44px] px-4 py-2 text-left text-[14px]"
                }
              >
                <span>{move.label}</span>
                {move.recommended && (
                  <span className="rounded-full bg-night/10 px-2 py-0.5 text-[11px] font-medium">
                    Recommended
                  </span>
                )}
              </button>
            ))}
          </div>
          {recommended && (
            <p className="mt-3 text-[13px] leading-[1.5] text-stone">
              Recommended: {recommended.label}
              {recommendedReason ? ` — ${recommendedReason}` : "."}
            </p>
          )}
        </div>
      )}
    </section>
  )
}
