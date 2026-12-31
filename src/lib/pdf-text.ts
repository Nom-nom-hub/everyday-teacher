// Extract text from a PDF in the browser. The file never leaves this device.
// The pdf.js worker is served locally from /public/pdf.worker.min.mjs.

export async function extractPdfText(data: ArrayBuffer): Promise<string> {
  const pdfjs = await import("pdfjs-dist")
  if (pdfjs.GlobalWorkerOptions.workerSrc !== "/pdf.worker.min.mjs") {
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs"
  }
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(data),
    useWorkerFetch: false,
  })
  const pdf = await loadingTask.promise
  try {
    const pages: string[] = []
    const pageCount = Math.min(pdf.numPages, 60)
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
      const page = await pdf.getPage(pageNumber)
      const content = await page.getTextContent()
      const pieces: string[] = []
      for (const item of content.items) {
        if ("str" in item && typeof item.str === "string" && item.str.trim()) {
          pieces.push(item.str.trim())
        }
      }
      pages.push(pieces.join(" "))
    }
    return pages
      .join("\n\n")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  } finally {
    await loadingTask.destroy()
  }
}
