"use client"

import React, { useCallback, useEffect, useState } from "react"
import { loadSessions, saveSession } from "@/lib/sessions"
import { loadAdvisorMemory, rememberDecision, saveAdvisorMemory } from "@/lib/advisor-memory"
import {
  buildStruggleCard,
  loadQuietSignals,
  quietStruggleSignal,
  type StruggleSignal,
} from "@/lib/struggle"

// One quiet support card on Learn, above the Today card. It only appears
// when saved data shows a real struggle signal.
export function StruggleCard() {
  const [signal, setSignal] = useState<StruggleSignal | null>(null)

  const refresh = useCallback(() => {
    setSignal(buildStruggleCard(loadSessions(), Date.now(), loadQuietSignals()))
  }, [])

  useEffect(() => {
    refresh()
    const onRefresh = () => refresh()
    window.addEventListener("everyday-teacher:sessions-changed", onRefresh)
    window.addEventListener("storage", onRefresh)
    window.addEventListener("focus", onRefresh)
    const timer = window.setInterval(refresh, 60000)
    return () => {
      window.removeEventListener("everyday-teacher:sessions-changed", onRefresh)
      window.removeEventListener("storage", onRefresh)
      window.removeEventListener("focus", onRefresh)
      window.clearInterval(timer)
    }
  }, [refresh])

  if (!signal) return null

  const handleNotNow = () => {
    quietStruggleSignal(signal.key)
    refresh()
  }

  const handleCutWeek = () => {
    const session = loadSessions().find((item) => item.id === signal.sessionId)
    if (!session?.program) {
      refresh()
      return
    }
    const now = Date.now()
    saveSession({
      ...session,
      program: { ...session.program, pace: 1, updatedAt: now },
      updatedAt: now,
    })
    const memory = loadAdvisorMemory()
    saveAdvisorMemory(rememberDecision(memory, "Cut this week down to one lesson."))
    quietStruggleSignal(signal.key)
    refresh()
  }

  return (
    <section
      aria-label="Support"
      data-testid="struggle-card"
      className="mb-3 shrink-0 rounded-[18px] border border-line bg-night-2 px-4 py-3.5 sm:px-5 sm:py-4"
    >
      <p className="eyebrow">A quiet note</p>
      <p className="mt-1.5 text-[15px] leading-[1.55] text-cream">{signal.notice}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {signal.actions.map((action, index) =>
          action.id === "cut_week" ? (
            <button
              key={action.id}
              type="button"
              onClick={handleCutWeek}
              className="btn-secondary min-h-[40px] px-4 text-[13px]"
            >
              {action.label}
            </button>
          ) : (
            <a
              key={action.id}
              href={action.href}
              className={`${
                index === 0 ? "btn-primary" : "btn-secondary"
              } inline-flex min-h-[40px] items-center px-4 text-[13px]`}
            >
              {action.label}
            </a>
          )
        )}
        <button
          type="button"
          onClick={handleNotNow}
          className="ml-auto inline-flex min-h-[40px] items-center rounded-[12px] px-2 text-[13px] text-stone transition-colors hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream"
        >
          Not now
        </button>
      </div>
    </section>
  )
}
