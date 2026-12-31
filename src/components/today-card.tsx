"use client"

import React, { useEffect, useState } from "react"
import { loadReviewState, loadSessions } from "@/lib/sessions"
import { buildTodayPlan, type TodayPlan } from "@/lib/today"
import { loadOfficeHours, OFFICE_HOURS_EVENT } from "@/lib/office-hours"

// One calm card on Learn with the single best next thing to do. It renders
// nothing when there is nothing to do.
export function TodayCard() {
  const [plan, setPlan] = useState<TodayPlan | null>(null)

  useEffect(() => {
    const refresh = () =>
      setPlan(buildTodayPlan(loadSessions(), loadReviewState(), Date.now(), loadOfficeHours()))
    refresh()
    window.addEventListener("everyday-teacher:sessions-changed", refresh)
    window.addEventListener(OFFICE_HOURS_EVENT, refresh)
    window.addEventListener("storage", refresh)
    window.addEventListener("focus", refresh)
    // A booked review can arrive while the page stays open. Check calmly.
    const timer = window.setInterval(refresh, 15000)
    return () => {
      window.removeEventListener("everyday-teacher:sessions-changed", refresh)
      window.removeEventListener(OFFICE_HOURS_EVENT, refresh)
      window.removeEventListener("storage", refresh)
      window.removeEventListener("focus", refresh)
      window.clearInterval(timer)
    }
  }, [])

  if (!plan || plan.kind === "none") return null

  return (
    <section
      aria-label="Today"
      className="mb-3 shrink-0 rounded-[18px] border border-line bg-panel px-4 py-3.5 sm:px-5 sm:py-4"
    >
      <p className="eyebrow">Today</p>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
        <p className="min-w-0 flex-1 text-[15px] leading-snug text-cream">{plan.line}</p>
        {/* A plain link reloads the page, so Learn reads the session or
            revision in the URL and opens straight into it. */}
        <a href={plan.href} className="btn-primary min-h-[44px] shrink-0 px-5 text-[14px]">
          {plan.buttonLabel}
        </a>
      </div>
      {plan.items.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] leading-snug text-stone">
          {plan.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
    </section>
  )
}
