import { describe, expect, it } from "vitest"
import {
  MAX_IMAGE_BYTES,
  imageMessageContent,
  isImageFile,
  readImageFile,
} from "@/lib/images"

describe("image attach", () => {
  it("accepts image types and extensions", () => {
    expect(isImageFile({ type: "image/png", name: "sum.png" })).toBe(true)
    expect(isImageFile({ type: "", name: "work.JPG" })).toBe(true)
    expect(isImageFile({ type: "application/pdf", name: "notes.pdf" })).toBe(false)
    expect(isImageFile({ type: "text/plain", name: "notes.txt" })).toBe(false)
  })

  it("rejects non-images and images over the size limit", async () => {
    const pdf = new File(["%PDF"], "notes.pdf", { type: "application/pdf" })
    await expect(readImageFile(pdf)).rejects.toThrow(/PNG/)
    const big = new File([new Uint8Array(MAX_IMAGE_BYTES + 1)], "big.png", { type: "image/png" })
    await expect(readImageFile(big)).rejects.toThrow(/too large/)
  })

  it("reads an image as a data URL and builds a vision message", async () => {
    const png = new File([new Uint8Array([137, 80, 78, 71])], "sum.png", { type: "image/png" })
    const image = await readImageFile(png)
    expect(image.name).toBe("sum.png")
    expect(image.dataUrl.startsWith("data:image/png;base64,")).toBe(true)
    const content = imageMessageContent("", image)
    expect(content[0]).toEqual({ type: "text", text: "Here is a photo of my work. Please look at it and help me." })
    expect(content[1]).toEqual({ type: "image_url", image_url: { url: image.dataUrl } })
    const withText = imageMessageContent("Check my sum", image)
    expect(withText[0].type === "text" && withText[0].text).toBe("Check my sum")
  })
})
