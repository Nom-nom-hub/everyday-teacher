// Attach one image of the learner's work to a chat turn.

export const MAX_IMAGE_BYTES = 6 * 1024 * 1024

export interface ChatImage {
  dataUrl: string
  name: string
}

const IMAGE_EXT = /\.(png|jpe?g|webp|gif)$/i

export function isImageFile(file: { type?: string; name?: string }): boolean {
  if (file.type && file.type.startsWith("image/")) return true
  return Boolean(file.name && IMAGE_EXT.test(file.name))
}

export function readImageFile(file: File): Promise<ChatImage> {
  return new Promise((resolve, reject) => {
    if (!isImageFile(file)) {
      reject(new Error("Use a PNG, JPG, WebP, or GIF image."))
      return
    }
    if (typeof file.size === "number" && file.size > MAX_IMAGE_BYTES) {
      reject(new Error("That image is too large. Use one under 6 MB."))
      return
    }
    const reader = new FileReader()
    reader.onerror = () => reject(new Error("Could not read that image."))
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : ""
      if (!dataUrl.startsWith("data:image/")) {
        reject(new Error("Could not read that image."))
        return
      }
      resolve({ dataUrl, name: file.name || "work.png" })
    }
    reader.readAsDataURL(file)
  })
}

// The OpenAI-compatible vision message content for one image turn.
export function imageMessageContent(text: string, image: ChatImage) {
  return [
    {
      type: "text" as const,
      text: text.trim() || "Here is a photo of my work. Please look at it and help me.",
    },
    {
      type: "image_url" as const,
      image_url: { url: image.dataUrl },
    },
  ]
}
