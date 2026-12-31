import type { Metadata, Viewport } from "next"
import "katex/dist/katex.min.css"
import "./globals.css"

export const metadata: Metadata = {
  title: "Everyday Teacher",
  description: "AI-first school for practical life skills",
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#1a1a1a",
  interactiveWidget: "resizes-content",
}

export default function RootLayout({
  children
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  )
}
