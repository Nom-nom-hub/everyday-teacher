import React from "react"
import { NavMenu } from "@/components/ui/nav-menu"

interface PageShellProps {
  eyebrow: string
  title: string
  description?: string
  actions?: React.ReactNode
  children: React.ReactNode
}

// Shared page frame: same max width, header rhythm, and type scale on
// My Learning, Review, and Settings.
export function PageShell({ eyebrow, title, description, actions, children }: PageShellProps) {
  return (
    <div className="min-h-dvh bg-night">
      <NavMenu />
      <main className="page-shell">
        <header className="flex flex-col gap-5 pb-7 pt-3 sm:flex-row sm:items-end sm:justify-between md:pb-8 md:pt-5">
          <div className="min-w-0">
            <p className="eyebrow">{eyebrow}</p>
            <h1 className="t-display mt-3">{title}</h1>
            {description && <p className="t-body mt-3 max-w-[500px] text-stone">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
        </header>
        {children}
      </main>
    </div>
  )
}
