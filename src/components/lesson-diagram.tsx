import React from "react"
import type { LessonDiagram } from "@/lib/mastery"

// Small inline SVG diagrams for lessons: steps, parts, or a comparison.
// Drawn from short labels only. No clip art and no stock pictures.

function wrap(text: string, maxChars: number, maxLines = 2): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ""
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (next.length > maxChars && line) {
      lines.push(line)
      line = word
      if (lines.length === maxLines) break
    } else {
      line = next
    }
  }
  if (line && lines.length < maxLines) lines.push(line)
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length + 2) {
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, Math.max(0, maxChars - 1))}…`
  }
  return lines.length ? lines : [""]
}

function TextBlock({
  lines,
  x,
  y,
  anchor = "start",
  size = 15,
  fill = "#e8e3d9",
  weight = 400,
}: {
  lines: string[]
  x: number
  y: number
  anchor?: "start" | "middle"
  size?: number
  fill?: string
  weight?: number
}) {
  return (
    <text
      x={x}
      y={y}
      textAnchor={anchor}
      fontSize={size}
      fontWeight={weight}
      fill={fill}
      fontFamily="inherit"
    >
      {lines.map((line, i) => (
        <tspan key={i} x={x} dy={i === 0 ? 0 : size + 4}>
          {line}
        </tspan>
      ))}
    </text>
  )
}

function StepsDiagram({ diagram }: { diagram: LessonDiagram }) {
  const rowH = 62
  const width = 660
  const height = 44 + diagram.items.length * rowH + 10
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={diagram.title}>
      <TextBlock lines={[diagram.title]} x={20} y={26} size={16} weight={600} />
      {diagram.items.map((item, i) => {
        const y = 46 + i * rowH
        const label = wrap(item.label, 44, 1)
        const detail = item.detail ? wrap(item.detail, 52, 2) : []
        return (
          <g key={i}>
            {i < diagram.items.length - 1 && (
              <line x1={36} y1={y + 34} x2={36} y2={y + rowH + 4} stroke="#5a554d" strokeWidth={2} />
            )}
            <circle cx={36} cy={y + 18} r={15} fill="#e8e3d9" />
            <text x={36} y={y + 23} textAnchor="middle" fontSize={14} fontWeight={700} fill="#171614">
              {i + 1}
            </text>
            <rect
              x={64}
              y={y}
              width={width - 84}
              height={54}
              rx={12}
              fill="#22201c"
              stroke="#3a3630"
            />
            <TextBlock lines={label} x={80} y={y + 22} size={15} weight={600} />
            {detail.length > 0 && (
              <TextBlock lines={detail} x={80} y={y + 41} size={12} fill="#a8a297" />
            )}
          </g>
        )
      })}
    </svg>
  )
}

function PartsDiagram({ diagram }: { diagram: LessonDiagram }) {
  const width = 660
  const colW = diagram.items.length <= 2 ? 280 : 190
  const gap = 20
  const startX = Math.max(20, (width - (diagram.items.length * colW + (diagram.items.length - 1) * gap)) / 2)
  const height = 190
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={diagram.title}>
      <TextBlock lines={[diagram.title]} x={width / 2} y={26} anchor="middle" size={16} weight={600} />
      <line x1={width / 2} y1={48} x2={width / 2} y2={64} stroke="#5a554d" strokeWidth={2} />
      <line
        x1={startX + colW / 2}
        y1={64}
        x2={startX + (diagram.items.length - 1) * (colW + gap) + colW / 2}
        y2={64}
        stroke="#5a554d"
        strokeWidth={2}
      />
      {diagram.items.map((item, i) => {
        const x = startX + i * (colW + gap)
        const label = wrap(item.label, diagram.items.length <= 2 ? 26 : 18, 2)
        const detail = item.detail ? wrap(item.detail, diagram.items.length <= 2 ? 30 : 20, 2) : []
        return (
          <g key={i}>
            <line x1={x + colW / 2} y1={64} x2={x + colW / 2} y2={84} stroke="#5a554d" strokeWidth={2} />
            <rect x={x} y={84} width={colW} height={88} rx={12} fill="#22201c" stroke="#3a3630" />
            <TextBlock lines={label} x={x + colW / 2} y={110} anchor="middle" size={14} weight={600} />
            {detail.length > 0 && (
              <TextBlock lines={detail} x={x + colW / 2} y={132} anchor="middle" size={12} fill="#a8a297" />
            )}
          </g>
        )
      })}
    </svg>
  )
}

function CompareDiagram({ diagram }: { diagram: LessonDiagram }) {
  const width = 660
  const sideW = 280
  const height = 190
  const left = 20
  const right = width - 20 - sideW
  const [a, b] = diagram.items
  const aLabel = wrap(a?.label ?? "", 28, 1)
  const bLabel = wrap(b?.label ?? "", 28, 1)
  const aDetail = a?.detail ? wrap(a.detail, 32, 3) : []
  const bDetail = b?.detail ? wrap(b.detail, 32, 3) : []
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={diagram.title}>
      <TextBlock lines={[diagram.title]} x={width / 2} y={26} anchor="middle" size={16} weight={600} />
      <rect x={left} y={52} width={sideW} height={118} rx={12} fill="#22201c" stroke="#3a3630" />
      <rect x={right} y={52} width={sideW} height={118} rx={12} fill="#22201c" stroke="#3a3630" />
      <circle cx={width / 2} cy={111} r={20} fill="#171614" stroke="#5a554d" />
      <text x={width / 2} y={116} textAnchor="middle" fontSize={12} fontWeight={600} fill="#e8e3d9">
        vs
      </text>
      <TextBlock lines={aLabel} x={left + 18} y={82} size={15} weight={600} />
      {aDetail.length > 0 && <TextBlock lines={aDetail} x={left + 18} y={106} size={12} fill="#a8a297" />}
      <TextBlock lines={bLabel} x={right + 18} y={82} size={15} weight={600} />
      {bDetail.length > 0 && <TextBlock lines={bDetail} x={right + 18} y={106} size={12} fill="#a8a297" />}
    </svg>
  )
}

export function LessonDiagramView({ diagram }: { diagram: LessonDiagram }) {
  return (
    <figure className="mt-4 rounded-[16px] border border-line bg-night-2 p-3 md:p-4">
      <figcaption className="sr-only">{diagram.title}</figcaption>
      {diagram.kind === "steps" && <StepsDiagram diagram={diagram} />}
      {diagram.kind === "parts" && <PartsDiagram diagram={diagram} />}
      {diagram.kind === "compare" && <CompareDiagram diagram={diagram} />}
    </figure>
  )
}
