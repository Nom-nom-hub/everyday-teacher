import React from "react"
import { describe, it, expect } from "vitest"
import { render } from "@testing-library/react"
import { LessonDiagramView } from "@/components/lesson-diagram"

const longLabel = "Gate input; drain output; provides voltage gain in a common-source stage"
const longDetail =
  "The gate voltage controls the drain current through the channel, and the load resistor turns that current into an output voltage."

function partsSvg(label: string, detail: string) {
  const { container } = render(
    <LessonDiagramView
      diagram={{
        kind: "parts",
        title: "Field-effect transistor",
        items: [
          { label, detail },
          { label: "Source", detail: "Carrier source terminal." },
          { label: "Drain", detail: "Carrier drain terminal." },
        ],
      }}
    />
  )
  return container
}

describe("lesson diagram labels", () => {
  it("wraps a long label fully and grows the box, with no ellipsis", () => {
    const shortBox = partsSvg("Gate", "Input").querySelector("rect")!
    const longBox = partsSvg(longLabel, longDetail).querySelector("rect")!
    expect(Number(longBox.getAttribute("height"))).toBeGreaterThan(Number(shortBox.getAttribute("height")))

    const container = partsSvg(longLabel, longDetail)
    const fullText = [...container.querySelectorAll("tspan")]
      .map((span) => span.textContent)
      .join(" ")
      .replace(/\s+/g, " ")
    expect(fullText).toContain(longLabel)
    expect(fullText).toContain(longDetail)
    expect(container.textContent).not.toContain("…")
  })
})
