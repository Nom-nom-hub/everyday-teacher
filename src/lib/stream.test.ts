import { describe, it, expect } from "vitest"
import {
  SLOW_AFTER_MS,
  STAGE_LINES,
  WAITING_LINES,
  readStreamLines,
  visibleStreamText,
} from "@/lib/stream"

describe("stream helpers", () => {
  it("uses the four honest stage lines and changes the waiting line over time", () => {
    expect(STAGE_LINES).toEqual({
      readingAnswer: "Reading your answer…",
      writingExplanation: "Writing the explanation…",
      checkingReasoning: "Checking your reasoning…",
      makingPath: "Making your path…",
    })
    expect(SLOW_AFTER_MS).toBe(10000)
    const texts = WAITING_LINES.map((line) => line.text)
    expect(new Set(texts).size).toBe(texts.length)
    expect(texts.join(" ")).not.toMatch(/still working/i)
    expect(WAITING_LINES.map((line) => line.afterMs)).toEqual([2500, 6000, 10000])
  })

  it("reads server-sent events split across chunks", () => {
    const first = readStreamLines('data: {"delta":"A budget "}\n\ndata: {"del')
    expect(first.events).toEqual([{ delta: "A budget " }])
    expect(first.rest).toBe('data: {"del')

    const second = readStreamLines(`${first.rest}ta":"starts with income."}\n\ndata: {"done":true}\n\n`)
    expect(second.events).toEqual([
      { delta: "starts with income." },
      { done: true },
    ])
    expect(second.rest).toBe("")
  })

  it("keeps errors readable and ignores damaged lines", () => {
    const { events } = readStreamLines(
      'data: not json\n\ndata: {"error":"Server busy","code":"BUSY"}\n\n'
    )
    expect(events).toEqual([{ error: "Server busy", code: "BUSY" }])
  })

  it("shows streamed text while hiding cut-off hidden meta comments", () => {
    expect(visibleStreamText("  \nA budget has ")).toBe("A budget has ")
    expect(visibleStreamText('A budget has parts.<!--meta {"phase":"ch')).toBe(
      "A budget has parts."
    )
    expect(visibleStreamText('A budget has parts.<!--meta {"phase":"check"}-->')).toBe(
      "A budget has parts."
    )
  })
})
