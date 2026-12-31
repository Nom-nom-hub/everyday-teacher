"use client"

import React, { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"

// Calm Maestro-style top bar shared by every screen.
export function NavMenu() {
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const pathname = usePathname()

  const menuItems = [
    { label: "Learn", href: "/" },
    { label: "Review", href: "/review" },
    { label: "My Learning", href: "/my-learning" },
    { label: "Progress", href: "/progress" },
    { label: "Settings", href: "/settings" },
  ]

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`)

  const closeMenu = () => setIsMenuOpen(false)

  return (
    <header className="relative z-40 shrink-0">
      <div className="mx-auto flex h-[60px] w-full max-w-[1240px] items-center justify-between px-4 sm:px-6 md:h-[68px]">
        <Link
          href="/"
          className="rounded-full text-[17px] font-semibold tracking-[-0.02em] text-cream transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream focus-visible:ring-offset-4 focus-visible:ring-offset-night"
          onClick={closeMenu}
        >
          Everyday Teacher
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
          {menuItems.map((item) => {
            const active = isActive(item.href)
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`relative rounded-full px-4 py-2 text-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream ${
                  active ? "text-cream" : "text-stone hover:text-cream"
                }`}
              >
                {item.label}
                {active && (
                  <span
                    className="absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-cream"
                    aria-hidden="true"
                  />
                )}
              </Link>
            )
          })}
        </nav>

        <button
          type="button"
          onClick={() => setIsMenuOpen((open) => !open)}
          className="flex h-11 w-11 items-center justify-center rounded-full text-cream transition-colors hover:bg-panel focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream md:hidden"
          aria-label={isMenuOpen ? "Close menu" : "Open menu"}
          aria-expanded={isMenuOpen}
        >
          <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            {isMenuOpen ? (
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M6 18L18 6M6 6l12 12" />
            ) : (
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M4 7h16M4 12h16M4 17h16" />
            )}
          </svg>
        </button>
      </div>

      {isMenuOpen && (
        <nav
          className="absolute left-4 right-4 top-[56px] z-50 rounded-[20px] border border-line bg-panel p-2 md:hidden"
          aria-label="Main"
        >
          {menuItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={closeMenu}
              aria-current={isActive(item.href) ? "page" : undefined}
              className={`flex min-h-[44px] items-center rounded-full px-4 text-[15px] transition-colors ${
                isActive(item.href) ? "bg-cream text-night" : "text-stone hover:bg-panel-2 hover:text-cream"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  )
}
