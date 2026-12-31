import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render } from "@testing-library/react"
import { RichText } from "@/components/markdown"

afterEach(() => cleanup())

describe("RichText math and code", () => {
  it("renders inline and display math as KaTeX, not LaTeX source", () => {
    const { container } = render(
      <RichText text={"A fixed cost is $x = 10$ dollars.\n\n$$\\frac{a}{b} = 2$$"} />
    )
    expect(container.querySelector(".katex")).toBeTruthy()
    expect(container.querySelector(".katex-display")).toBeTruthy()
    expect(container.textContent).not.toContain("$x = 10$")
    expect(container.textContent).not.toContain("$$")
    expect(container.textContent).toContain("A fixed cost is")
  })

  it("renders a fenced code block with language and copy button", () => {
    const { container } = render(<RichText text={"Try this:\n\n```python\nprint('hi')\n```"} />)
    expect(container.querySelector('[data-code-block="python"]')).toBeTruthy()
    expect(container.querySelector(".language-python")?.textContent).toBe("print('hi')")
    expect(container.textContent).toContain("Copy")
  })

  it("does not turn prices into math", () => {
    const { container } = render(<RichText text={"Rent is $12 - $7 = $5 per hour."} />)
    expect(container.querySelector(".katex")).toBeNull()
    expect(container.textContent).toContain("$12 - $7 = $5")
    cleanup()
    const second = render(
      <RichText text={"Rent is $600 and a bag of flour costs $5 each month."} />
    )
    expect(second.container.querySelector(".katex")).toBeNull()
    expect(second.container.textContent).toContain("$600 and a bag of flour costs $5")
  })
})
