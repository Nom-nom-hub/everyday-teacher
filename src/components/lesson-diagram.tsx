import React from "react"
import type { LessonDiagram } from "@/lib/mastery"

// Small inline SVG diagrams for lessons: steps, parts, or a comparison.
// Drawn from short labels only. No clip art and no stock pictures.
// Text wraps fully and boxes grow; a label is never cut with an ellipsis.

function wrap(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean)
  const limit = Math.max(4, maxChars)
  const lines: string[] = []
  let line = ""
  const pushLine = () => {
    if (line) {
      lines.push(line)
      line = ""
    }
  }
  for (const word of words) {
    let rest = word
    while (rest.length > limit) {
      pushLine()
      lines.push(rest.slice(0, limit))
      rest = rest.slice(limit)
    }
    if (!rest) continue
    const next = line ? `${line} ${rest}` : rest
    if (next.length > limit && line) {
      lines.push(line)
      line = rest
    } else {
      line = next
    }
  }
  pushLine()
  return lines.length ? lines : [""]
}

function TextBlock({
  lines,
  x,
  y,
  lineHeight,
  anchor = "start",
  size = 15,
  fill = "#e8e3d9",
  weight = 400,
}: {
  lines: string[]
  x: number
  y: number
  lineHeight?: number
  anchor?: "start" | "middle"
  size?: number
  fill?: string
  weight?: number
}) {
  const step = lineHeight ?? size + 4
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
        <tspan key={i} x={x} dy={i === 0 ? 0 : step}>
          {line}
        </tspan>
      ))}
    </text>
  )
}

function StepsDiagram({ diagram }: { diagram: LessonDiagram }) {
  const width = 660
  const labelMax = 44
  const detailMax = 52
  const labelLineH = 18
  const detailLineH = 14
  const gap = 8
  const layout = diagram.items.map((item) => {
    const label = wrap(item.label, labelMax)
    const detail = item.detail ? wrap(item.detail, detailMax) : []
    const labelBlock = label.length * labelLineH
    const detailBlock = detail.length ? 6 + detail.length * detailLineH : 0
    const boxH = Math.max(54, 16 + labelBlock + detailBlock + 10)
    return { label, detail, boxH }
  })
  const rows: { y: number; h: number }[] = []
  let cursor = 46
  for (const item of layout) {
    rows.push({ y: cursor, h: item.boxH })
    cursor += item.boxH + gap
  }
  const height = cursor - gap + 14
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={diagram.title}>
      <TextBlock lines={[diagram.title]} x={20} y={26} size={16} weight={600} />
      {diagram.items.map((item, i) => {
        const row = rows[i]
        const { label, detail } = layout[i]
        const y = row.y
        const detailY = y + 22 + label.length * labelLineH + 2
        return (
          <g key={i}>
            {i < diagram.items.length - 1 && (
              <line x1={36} y1={y + 34} x2={36} y2={rows[i + 1].y + 4} stroke="#5a554d" strokeWidth={2} />
            )}
            <circle cx={36} cy={y + 18} r={15} fill="#e8e3d9" />
            <text x={36} y={y + 23} textAnchor="middle" fontSize={14} fontWeight={700} fill="#171614">
              {i + 1}
            </text>
            <rect
              x={64}
              y={y}
              width={width - 84}
              height={row.h}
              rx={12}
              fill="#22201c"
              stroke="#3a3630"
            />
            <TextBlock lines={label} x={80} y={y + 22} lineHeight={labelLineH} size={15} weight={600} />
            {detail.length > 0 && (
              <TextBlock
                lines={detail}
                x={80}
                y={detailY}
                lineHeight={detailLineH}
                size={12}
                fill="#a8a297"
              />
            )}
          </g>
        )
      })}
    </svg>
  )
}

function PartsDiagram({ diagram }: { diagram: LessonDiagram }) {
  const width = 660
  const count = Math.max(1, diagram.items.length)
  const gap = count > 3 ? 12 : 20
  const colW = Math.min(280, Math.floor((width - 40 - (count - 1) * gap) / count))
  const totalW = count * colW + (count - 1) * gap
  const startX = Math.max(20, (width - totalW) / 2)
  const labelMax = Math.max(8, Math.floor((colW - 16) / 7.5))
  const detailMax = Math.max(8, Math.floor((colW - 16) / 6.2))
  const labelLineH = 17
  const detailLineH = 14
  const layout = diagram.items.map((item) => {
    const label = wrap(item.label, labelMax)
    const detail = item.detail ? wrap(item.detail, detailMax) : []
    const labelBlock = label.length * labelLineH
    const detailBlock = detail.length ? 6 + detail.length * detailLineH : 0
    return { label, detail, needed: 16 + labelBlock + detailBlock + 14 }
  })
  const boxH = Math.max(88, ...layout.map((item) => item.needed))
  const height = 84 + boxH + 26
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={diagram.title}>
      <TextBlock lines={[diagram.title]} x={width / 2} y={26} anchor="middle" size={16} weight={600} />
      <line x1={width / 2} y1={48} x2={width / 2} y2={64} stroke="#5a554d" strokeWidth={2} />
      <line
        x1={startX + colW / 2}
        y1={64}
        x2={startX + (count - 1) * (colW + gap) + colW / 2}
        y2={64}
        stroke="#5a554d"
        strokeWidth={2}
      />
      {diagram.items.map((item, i) => {
        const x = startX + i * (colW + gap)
        const { label, detail } = layout[i]
        const detailY = 84 + 22 + label.length * labelLineH + 4
        return (
          <g key={i}>
            <line x1={x + colW / 2} y1={64} x2={x + colW / 2} y2={84} stroke="#5a554d" strokeWidth={2} />
            <rect x={x} y={84} width={colW} height={boxH} rx={12} fill="#22201c" stroke="#3a3630" />
            <TextBlock
              lines={label}
              x={x + colW / 2}
              y={84 + 24}
              lineHeight={labelLineH}
              anchor="middle"
              size={14}
              weight={600}
            />
            {detail.length > 0 && (
              <TextBlock
                lines={detail}
                x={x + colW / 2}
                y={detailY}
                lineHeight={detailLineH}
                anchor="middle"
                size={12}
                fill="#a8a297"
              />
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
  const left = 20
  const right = width - 20 - sideW
  const [a, b] = diagram.items
  const aLabel = wrap(a?.label ?? "", 28)
  const bLabel = wrap(b?.label ?? "", 28)
  const aDetail = a?.detail ? wrap(a.detail, 32) : []
  const bDetail = b?.detail ? wrap(b.detail, 32) : []
  const labelLineH = 18
  const detailLineH = 15
  const needed = (label: string[], detail: string[]) =>
    16 + label.length * labelLineH + (detail.length ? 6 + detail.length * detailLineH : 0) + 14
  const boxH = Math.max(118, needed(aLabel, aDetail), needed(bLabel, bDetail))
  const height = 52 + boxH + 26
  const detailY = (label: string[]) => 52 + 28 + label.length * labelLineH + 4
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={diagram.title}>
      <TextBlock lines={[diagram.title]} x={width / 2} y={26} anchor="middle" size={16} weight={600} />
      <rect x={left} y={52} width={sideW} height={boxH} rx={12} fill="#22201c" stroke="#3a3630" />
      <rect x={right} y={52} width={sideW} height={boxH} rx={12} fill="#22201c" stroke="#3a3630" />
      <circle cx={width / 2} cy={52 + boxH / 2} r={20} fill="#171614" stroke="#5a554d" />
      <text x={width / 2} y={52 + boxH / 2 + 5} textAnchor="middle" fontSize={12} fontWeight={600} fill="#e8e3d9">
        vs
      </text>
      <TextBlock lines={aLabel} x={left + 18} y={52 + 28} lineHeight={labelLineH} size={15} weight={600} />
      {aDetail.length > 0 && (
        <TextBlock
          lines={aDetail}
          x={left + 18}
          y={detailY(aLabel)}
          lineHeight={detailLineH}
          size={12}
          fill="#a8a297"
        />
      )}
      <TextBlock lines={bLabel} x={right + 18} y={52 + 28} lineHeight={labelLineH} size={15} weight={600} />
      {bDetail.length > 0 && (
        <TextBlock
          lines={bDetail}
          x={right + 18}
          y={detailY(bLabel)}
          lineHeight={detailLineH}
          size={12}
          fill="#a8a297"
        />
      )}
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
