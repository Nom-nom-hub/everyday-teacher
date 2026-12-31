import React from "react"

// Minimal, safe Markdown renderer for AI replies.
// Supports headings, bullet lists, numbered lists, bold, italic, inline code,
// and paragraph breaks. No raw HTML is rendered.

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = []
  const pattern = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`)/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  let i = 0

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index))
    }
    const token = match[0]
    if (token.startsWith("**")) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${i++}`} className="font-semibold text-cream">
          {token.slice(2, -2)}
        </strong>
      )
    } else if (token.startsWith("*")) {
      nodes.push(
        <em key={`${keyPrefix}-i-${i++}`} className="italic">
          {token.slice(1, -1)}
        </em>
      )
    } else {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${i++}`}
          className="rounded-md bg-night-2 px-1.5 py-0.5 font-mono text-[0.85em] text-cream"
        >
          {token.slice(1, -1)}
        </code>
      )
    }
    lastIndex = match.index + token.length
  }
  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex))
  }
  return nodes
}

export function RichText({ text }: { text: string }) {
  // Never show a leftover hidden state comment to the learner.
  const visible = text.replace(/<!--[\s\S]*?-->/g, "").replace(/<!--[\s\S]*$/, "")
  const lines = visible.replace(/\r\n/g, "\n").split("\n")
  const blocks: React.ReactNode[] = []
  let listItems: string[] = []
  let listOrdered = false

  const flushList = () => {
    if (listItems.length === 0) return
    const items = listItems.map((item, i) => (
      <li key={i} className="break-words leading-[1.6] marker:text-stone">
        {renderInline(item, `li-${blocks.length}-${i}`)}
      </li>
    ))
    blocks.push(
      listOrdered ? (
        <ol key={`l-${blocks.length}`} className="ml-5 list-decimal space-y-1.5">
          {items}
        </ol>
      ) : (
        <ul key={`l-${blocks.length}`} className="ml-5 list-disc space-y-1.5">
          {items}
        </ul>
      )
    )
    listItems = []
  }

  lines.forEach((rawLine, lineIndex) => {
    const line = rawLine.trimEnd()
    const trimmed = line.trim()

    if (!trimmed) {
      flushList()
      return
    }

    const heading = trimmed.match(/^(#{1,4})\s+(.*)$/)
    if (heading) {
      flushList()
      const level = heading[1].length
      const content = renderInline(heading[2], `h-${lineIndex}`)
      blocks.push(
        <h4
          key={`h-${lineIndex}`}
          className={
            level <= 2
              ? "pt-1 text-[18px] font-medium leading-snug text-cream"
              : "pt-1 text-[12px] font-medium uppercase tracking-[0.04em] text-stone"
          }
        >
          {content}
        </h4>
      )
      return
    }

    const bullet = trimmed.match(/^[-*•]\s+(.*)$/)
    if (bullet) {
      if (listOrdered) flushList()
      listOrdered = false
      listItems.push(bullet[1])
      return
    }

    const numbered = trimmed.match(/^\d+[.)]\s+(.*)$/)
    if (numbered) {
      if (!listOrdered) flushList()
      listOrdered = true
      listItems.push(numbered[1])
      return
    }

    flushList()
    blocks.push(
      <p key={`p-${lineIndex}`} className="break-words leading-[1.65]">
        {renderInline(trimmed, `p-${lineIndex}`)}
      </p>
    )
  })
  flushList()

  return <div className="min-w-0 space-y-3 break-words text-[16px] leading-[1.6] text-cream-muted">{blocks}</div>
}
