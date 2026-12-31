"use client"

import React, { useMemo, useState } from "react"
import katex from "katex"

// Safe Markdown renderer for AI replies.
// Supports headings, lists, bold, italic, inline code, fenced code blocks with
// a language label and Copy, and inline/display math through KaTeX. No raw
// HTML is rendered.

function looksLikeInlineMath(expr: string): boolean {
  const s = expr.trim()
  if (!s) return false
  if (/[\\^_{}=]/.test(s)) return true
  // A dollar amount followed by prose and another dollar amount is money,
  // not math. Real inline math only has single-letter variables or short
  // function names.
  const words = s.match(/[A-Za-z]+/g) || []
  if (words.some((word) => word.length > 1 && !/^(sin|cos|tan|log|ln|sqrt|pi)$/i.test(word))) {
    return false
  }
  if (words.length > 0) return true
  if (/[+\-*/]/.test(s) && /\d/.test(s)) {
    // Avoid treating money like "$12 - $" as math.
    if (/^\d[\d,.]*\s*[-+*/]\s*$/.test(s)) return false
    return true
  }
  return false
}

function MathView({ expr, display }: { expr: string; display: boolean }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(expr, {
        throwOnError: false,
        displayMode: display,
        strict: "ignore",
      })
    } catch {
      return ""
    }
  }, [expr, display])

  if (!html) {
    return <code className="rounded-md bg-night-2 px-1.5 py-0.5 font-mono text-[0.85em]">{expr}</code>
  }
  if (display) {
    return (
      <div
        className="my-1 min-w-0 overflow-x-auto py-1 text-cream"
        aria-label={`Math: ${expr}`}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    )
  }
  return (
    <span
      className="inline-block max-w-full overflow-x-auto align-middle text-cream"
      aria-label={`Math: ${expr}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}

function CodeBlock({ code, language }: { code: string; language: string }) {
  const [copied, setCopied] = useState(false)
  const label = language || "code"

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="overflow-hidden rounded-[14px] border border-line bg-night" data-code-block={label}>
      <div className="flex items-center justify-between gap-2 border-b border-line bg-night-2 px-3 py-1.5">
        <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-stone">{label}</span>
        <button
          type="button"
          onClick={() => void copy()}
          className="min-h-[32px] rounded-full px-2 text-[12px] text-stone transition-colors hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream"
          aria-label={`Copy ${label} code`}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 text-[13px] leading-[1.55] text-cream">
        <code className={`language-${label}`}>{code}</code>
      </pre>
    </div>
  )
}

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = []
  const pattern = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\\\([\s\S]+?\\\)|\$[^$\n]+?\$)/g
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
    } else if (token.startsWith("`")) {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${i++}`}
          className="rounded-md bg-night-2 px-1.5 py-0.5 font-mono text-[0.85em] text-cream"
        >
          {token.slice(1, -1)}
        </code>
      )
    } else if (token.startsWith("\\(")) {
      nodes.push(<MathView key={`${keyPrefix}-m-${i++}`} expr={token.slice(2, -2)} display={false} />)
    } else {
      const expr = token.slice(1, -1)
      if (looksLikeInlineMath(expr)) {
        nodes.push(<MathView key={`${keyPrefix}-m-${i++}`} expr={expr} display={false} />)
      } else {
        nodes.push(token)
      }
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

  let i = 0
  while (i < lines.length) {
    const line = lines[i].trimEnd()
    const trimmed = line.trim()

    if (!trimmed) {
      flushList()
      i++
      continue
    }

    // Fenced code block with optional language.
    if (trimmed.startsWith("```")) {
      flushList()
      const language = trimmed.slice(3).trim().split(/\s+/)[0] || ""
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i])
        i++
      }
      if (i < lines.length) i++
      blocks.push(
        <CodeBlock
          key={`code-${blocks.length}-${i}`}
          code={codeLines.join("\n")}
          language={language}
        />
      )
      continue
    }

    // Display math: $$ ... $$ or \[ ... \].
    if (trimmed.startsWith("$$")) {
      flushList()
      const rest = trimmed.slice(2)
      const sameLineEnd = rest.lastIndexOf("$$")
      if (sameLineEnd >= 0) {
        blocks.push(
          <MathView key={`dm-${blocks.length}-${i}`} expr={rest.slice(0, sameLineEnd)} display />
        )
        i++
        continue
      }
      const mathLines = [rest]
      i++
      while (i < lines.length) {
        const current = lines[i]
        const end = current.indexOf("$$")
        if (end >= 0) {
          mathLines.push(current.slice(0, end))
          i++
          break
        }
        mathLines.push(current)
        i++
      }
      blocks.push(
        <MathView key={`dm-${blocks.length}-${i}`} expr={mathLines.join("\n")} display />
      )
      continue
    }

    if (trimmed.startsWith("\\[")) {
      flushList()
      const rest = trimmed.slice(2)
      const sameLineEnd = rest.indexOf("\\]")
      if (sameLineEnd >= 0) {
        blocks.push(
          <MathView key={`dm-${blocks.length}-${i}`} expr={rest.slice(0, sameLineEnd)} display />
        )
        i++
        continue
      }
      const mathLines = [rest]
      i++
      while (i < lines.length) {
        const current = lines[i]
        const end = current.indexOf("\\]")
        if (end >= 0) {
          mathLines.push(current.slice(0, end))
          i++
          break
        }
        mathLines.push(current)
        i++
      }
      blocks.push(
        <MathView key={`dm-${blocks.length}-${i}`} expr={mathLines.join("\n")} display />
      )
      continue
    }

    const heading = trimmed.match(/^(#{1,4})\s+(.*)$/)
    if (heading) {
      flushList()
      const level = heading[1].length
      const content = renderInline(heading[2], `h-${i}`)
      blocks.push(
        <h4
          key={`h-${i}`}
          className={
            level <= 2
              ? "pt-1 text-[18px] font-medium leading-snug text-cream"
              : "pt-1 text-[12px] font-medium uppercase tracking-[0.04em] text-stone"
          }
        >
          {content}
        </h4>
      )
      i++
      continue
    }

    const bullet = trimmed.match(/^[-*•]\s+(.*)$/)
    if (bullet) {
      if (listOrdered) flushList()
      listOrdered = false
      listItems.push(bullet[1])
      i++
      continue
    }

    const numbered = trimmed.match(/^\d+[.)]\s+(.*)$/)
    if (numbered) {
      if (!listOrdered) flushList()
      listOrdered = true
      listItems.push(numbered[1])
      i++
      continue
    }

    flushList()
    blocks.push(
      <p key={`p-${i}`} className="break-words leading-[1.65]">
        {renderInline(trimmed, `p-${i}`)}
      </p>
    )
    i++
  }
  flushList()

  return <div className="min-w-0 space-y-3 break-words text-[16px] leading-[1.6] text-cream-muted">{blocks}</div>
}
