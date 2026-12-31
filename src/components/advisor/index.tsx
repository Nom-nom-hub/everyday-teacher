"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { loadAIConfig } from "@/lib/ai/client-config"
import { readStreamLines, visibleStreamText } from "@/lib/stream"
import { RichText } from "@/components/markdown"
import { getSession, saveSession, type LearningSession } from "@/lib/sessions"
import type { LearningRecord } from "@/lib/record"
import { writeCourseWith } from "@/lib/course"
import {
  buildAdvisorAskContext,
  buildAdvisorGoals,
  buildAdvisorNextStep,
  detectPrerequisiteGaps,
  type AdvisorGoal,
} from "@/lib/advisor"
import {
  loadAdvisorMemory,
  rememberDecision,
  rememberSituation,
  saveAdvisorMemory,
  syncAdvisorGoals,
  type AdvisorMemory,
} from "@/lib/advisor-memory"
import {
  OFFICE_DURATIONS,
  OFFICE_WEEKDAYS,
  clearOfficeHours,
  formatOfficeHoursDate,
  formatOfficeHoursTime,
  isOfficeHoursDue,
  loadOfficeHours,
  nextOfficeHoursAt,
  OFFICE_HOURS_EVENT,
  saveOfficeHours,
  type OfficeHoursBooking,
} from "@/lib/office-hours"

function timeValue(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`
}

function defaultOfficeTime(now = new Date()): string {
  const next = new Date(now.getTime() + 5 * 60 * 1000)
  next.setSeconds(0, 0)
  return timeValue(next)
}

export function AdvisorPanel({
  sessions,
  record,
  onChanged,
}: {
  sessions: LearningSession[]
  record: LearningRecord
  onChanged?: () => void
}) {
  const [memory, setMemory] = useState<AdvisorMemory>(() => loadAdvisorMemory())
  const [editingGoal, setEditingGoal] = useState<string | null>(null)
  const [goalDraft, setGoalDraft] = useState("")
  const [courseLines, setCourseLines] = useState<Record<string, string>>({})
  const writingRef = useRef<Set<string>>(new Set())

  const [askInput, setAskInput] = useState("")
  const [askHistory, setAskHistory] = useState<{ role: "user" | "assistant"; content: string }[]>([])
  const [askAnswer, setAskAnswer] = useState("")
  const [askLoading, setAskLoading] = useState(false)
  const [askError, setAskError] = useState<string | null>(null)
  const [stageLine, setStageLine] = useState("Reading your record…")
  const askAbortRef = useRef<AbortController | null>(null)

  const [booking, setBooking] = useState<OfficeHoursBooking | null>(null)
  const [officeDay, setOfficeDay] = useState<number>(() => new Date().getDay())
  const [officeTime, setOfficeTime] = useState<string>(() => defaultOfficeTime())
  const [officeDuration, setOfficeDuration] = useState<number>(30)
  const [officeMessage, setOfficeMessage] = useState<string | null>(null)

  const goals = useMemo(() => buildAdvisorGoals(sessions, record), [sessions, record])
  const gaps = useMemo(() => detectPrerequisiteGaps(sessions), [sessions])
  const nextStep = useMemo(() => buildAdvisorNextStep(sessions, record, Date.now()), [sessions, record])

  // Keep the short memory in step with the saved goals.
  useEffect(() => {
    setMemory((prev) => {
      const synced = syncAdvisorGoals(prev, goals)
      return synced !== prev ? saveAdvisorMemory(synced) : prev
    })
  }, [goals])

  // Load the saved office hours booking and follow changes from other tabs.
  useEffect(() => {
    const refresh = () => {
      const saved = loadOfficeHours()
      setBooking(saved)
      if (saved) {
        setOfficeDay(saved.dayOfWeek)
        setOfficeTime(saved.time)
        setOfficeDuration(saved.durationMinutes)
      }
    }
    refresh()
    window.addEventListener(OFFICE_HOURS_EVENT, refresh)
    window.addEventListener("storage", refresh)
    return () => {
      window.removeEventListener(OFFICE_HOURS_EVENT, refresh)
      window.removeEventListener("storage", refresh)
    }
  }, [])

  useEffect(() => {
    return () => askAbortRef.current?.abort()
  }, [])

  function remember(next: AdvisorMemory) {
    const saved = saveAdvisorMemory(next)
    setMemory(saved)
    return saved
  }

  function startEditGoal(goal: AdvisorGoal) {
    setEditingGoal(goal.sessionId)
    setGoalDraft(goal.wording)
  }

  function saveGoalWording(goal: AdvisorGoal) {
    const session = getSession(goal.sessionId)
    if (!session?.program) return
    const wording = goalDraft.replace(/\s+/g, " ").trim().slice(0, 300)
    const nextProgram = {
      ...session.program,
      goal: { ...session.program.goal, why: wording },
      updatedAt: Date.now(),
    }
    saveSession({ ...session, program: nextProgram, updatedAt: Date.now() })
    setEditingGoal(null)
    remember(rememberDecision(memory, `Edited the goal for ${goal.title}.`))
    onChanged?.()
  }

  async function handleWriteCourse() {
    if (nextStep.kind !== "write" || !nextStep.sessionId || !nextStep.courseId) return
    const sessionId = nextStep.sessionId
    const courseId = nextStep.courseId
    const session = getSession(sessionId)
    const course = session?.program?.courses.find((item) => item.id === courseId)
    if (!session?.program || !course) return
    const key = `${sessionId}:${courseId}`
    if (writingRef.current.has(key)) return
    writingRef.current.add(key)
    setCourseLines((prev) => ({ ...prev, [key]: `Writing ${course.title}…` }))
    try {
      const result = await writeCourseWith({
        program: session.program,
        courseId,
        getProgram: () => getSession(sessionId)?.program ?? session.program!,
        onProgress: (line) => setCourseLines((prev) => ({ ...prev, [key]: line })),
        onProgram: (next) => {
          const latest = getSession(sessionId)
          if (latest) saveSession({ ...latest, program: next, updatedAt: Date.now() })
        },
      })
      if (result.ok) {
        remember(rememberDecision(memory, `Wrote the course ${course.title}.`))
      }
    } catch {
      // The next step keeps its plain wording and button if writing fails.
    } finally {
      writingRef.current.delete(key)
      setCourseLines((prev) => {
        const next = { ...prev }
        delete next[key]
        return next
      })
      onChanged?.()
    }
  }

  async function submitAsk(event: React.FormEvent) {
    event.preventDefault()
    const question = askInput.replace(/\s+/g, " ").trim().slice(0, 2000)
    if (!question || askLoading) return
    setAskInput("")
    setAskError(null)
    setAskAnswer("")
    setAskLoading(true)
    setStageLine("Reading your record…")
    const priorHistory = askHistory.slice(-6)
    setAskHistory((prev) => [...prev, { role: "user" as const, content: question }].slice(-8))
    const memoryWithSituation = remember(rememberSituation(memory, question))
    const context = buildAdvisorAskContext({
      record,
      goals,
      nextStep,
      gaps,
      memory: memoryWithSituation,
      now: Date.now(),
    })
    const controller = new AbortController()
    askAbortRef.current = controller
    let stageTimer: ReturnType<typeof setTimeout> | null = setTimeout(
      () => setStageLine("Still reading your record…"),
      6000
    )
    const clearStageTimer = () => {
      if (stageTimer) clearTimeout(stageTimer)
      stageTimer = null
    }
    try {
      const res = await fetch("/api/advisor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          stream: true,
          pathAdvisor: {
            question,
            context,
            history: priorHistory,
          },
          aiConfig: loadAIConfig(),
        }),
      })
      const contentType = res.headers?.get?.("content-type") || ""
      if (!res.ok) {
        let data: any = null
        try {
          data = await res.json()
        } catch {
          data = null
        }
        throw new Error(data?.error || `Request failed (${res.status})`)
      }
      let answer = ""
      if (contentType.includes("text/event-stream") && res.body?.getReader) {
        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let raw = ""
        let buffer = ""
        const handleEvents = (events: { delta?: string; error?: string }[]) => {
          for (const event of events) {
            if (typeof event.delta === "string" && event.delta) {
              if (stageTimer) {
                clearStageTimer()
                setStageLine("Writing an answer…")
              }
              raw += event.delta
              setAskAnswer(visibleStreamText(raw))
            } else if (event.error) {
              throw new Error(event.error)
            }
          }
        }
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const { events, rest } = readStreamLines(buffer)
          buffer = rest
          handleEvents(events)
        }
        buffer += decoder.decode()
        if (buffer.trim()) handleEvents(readStreamLines(`${buffer}\n`).events)
        answer = visibleStreamText(raw).trim()
        if (!answer) throw new Error("The advisor sent an empty reply.")
      } else {
        const data = await res.json()
        answer = String(data?.choices?.[0]?.message?.content || "").trim()
        if (!answer) throw new Error("The advisor sent an empty reply.")
      }
      setAskAnswer("")
      setAskHistory((prev) => [...prev, { role: "assistant" as const, content: answer }].slice(-8))
    } catch (error: any) {
      setAskAnswer("")
      if (error?.name === "AbortError") {
        setAskError("Stopped. You can ask again.")
      } else {
        setAskError(error?.message || "The advisor could not answer just now.")
      }
    } finally {
      clearStageTimer()
      setAskLoading(false)
      askAbortRef.current = null
    }
    // Keep the visible answer after a stopped request if some text arrived;
    // a successful reply is already in the thread above.
    // (Abort errors leave askAnswer with the partial streamed text.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }

  function stopAsk() {
    askAbortRef.current?.abort()
  }

  function bookOfficeHours() {
    if (!/^\d{2}:\d{2}$/.test(officeTime)) {
      setOfficeMessage("Pick a day and a time.")
      return
    }
    const saved = saveOfficeHours({
      dayOfWeek: officeDay,
      time: officeTime,
      durationMinutes: officeDuration,
      createdAt: Date.now(),
      ...(booking?.lastReviewedAt ? { lastReviewedAt: booking.lastReviewedAt } : {}),
      ...(booking?.handledOccurrence ? { handledOccurrence: booking.handledOccurrence } : {}),
    })
    if (!saved) {
      setOfficeMessage("Pick a valid day, time and length.")
      return
    }
    setBooking(saved)
    setOfficeMessage("Saved in this browser only. Nothing is sent anywhere.")
    remember(
      rememberDecision(
        memory,
        `${booking ? "Changed" : "Booked"} office hours to ${OFFICE_WEEKDAYS[saved.dayOfWeek]} at ${formatOfficeHoursTime(
          saved.time
        )} for ${saved.durationMinutes} minutes.`
      )
    )
  }

  function cancelOfficeHours() {
    clearOfficeHours()
    setBooking(null)
    setOfficeMessage("Office hours cancelled. Nothing is sent anywhere.")
    remember(rememberDecision(memory, "Cancelled office hours."))
  }

  const officeDue = Boolean(booking && isOfficeHoursDue(booking, Date.now()))
  const nextOccurrence = booking ? nextOfficeHoursAt(booking, Date.now()) : null
  const writeKey = `${nextStep.sessionId ?? ""}:${nextStep.courseId ?? ""}`
  const writeLine = courseLines[writeKey]
  const writingBlocked = Boolean(writeLine) || nextStep.kind !== "write"

  return (
    <div className="space-y-5" data-testid="advisor-panel">
      {/* Goals in the learner's own words */}
      <section className="panel px-5 py-4 sm:px-6 sm:py-5" aria-label="Your goals">
        <p className="eyebrow">Your goals</p>
        {goals.length === 0 ? (
          <p className="mt-3 text-[14px] leading-[1.6] text-stone">
            No saved program goals yet. Build a program and it will appear here.
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {goals.map((goal) => {
              const editing = editingGoal === goal.sessionId
              return (
                <li
                  key={goal.sessionId}
                  className="rounded-[14px] border border-line bg-night-2/60 px-3.5 py-3"
                  data-testid={`advisor-goal-${goal.sessionId}`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <h2 className="text-[16px] font-medium leading-snug text-cream">{goal.title}</h2>
                    <p className="text-[12px] text-stone">
                      Target level: <span className="capitalize text-cream-muted">{goal.targetLevel}</span>
                    </p>
                  </div>
                  <p className="mt-1 text-[13px] text-stone">{goal.progressLine}</p>
                  {editing ? (
                    <div className="mt-2">
                      <label
                        htmlFor={`goal-input-${goal.sessionId}`}
                        className="block text-[12px] text-stone"
                      >
                        Goal in your own words
                      </label>
                      <textarea
                        id={`goal-input-${goal.sessionId}`}
                        data-testid={`goal-input-${goal.sessionId}`}
                        value={goalDraft}
                        onChange={(event) => setGoalDraft(event.target.value)}
                        rows={2}
                        maxLength={300}
                        className="mt-1 w-full rounded-[12px] border border-line bg-night px-3 py-2 text-[14px] leading-[1.5] text-cream focus:border-cream/50 focus:outline-none"
                      />
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="btn-primary min-h-[36px] px-4 text-[13px]"
                          onClick={() => saveGoalWording(goal)}
                          data-testid={`save-goal-${goal.sessionId}`}
                        >
                          Save goal
                        </button>
                        <button
                          type="button"
                          className="btn-secondary min-h-[36px] px-4 text-[13px]"
                          onClick={() => setEditingGoal(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-2 flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                      <p
                        className="min-w-0 flex-1 break-words text-[14px] leading-[1.55] text-cream-muted"
                        data-testid={`goal-wording-${goal.sessionId}`}
                      >
                        {goal.wording}
                      </p>
                      <button
                        type="button"
                        className="btn-ghost shrink-0 min-h-[32px] px-2 text-[12px]"
                        onClick={() => startEditGoal(goal)}
                        data-testid={`edit-goal-${goal.sessionId}`}
                      >
                        Edit goal
                      </button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {/* One clear next step */}
      <section
        className="rounded-[22px] border border-line bg-panel px-5 py-5 sm:px-6 sm:py-6"
        aria-label="Next step"
        data-testid="advisor-next-step"
      >
        <p className="eyebrow">Next step</p>
        <h2 className="mt-2 break-words text-[22px] font-medium leading-snug text-cream sm:text-[25px]">
          {nextStep.title}
        </h2>
        <p className="mt-2 max-w-[640px] text-[15px] leading-[1.6] text-cream-muted">{nextStep.why}</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {nextStep.kind === "write" ? (
            <button
              type="button"
              className="btn-primary min-h-[44px] px-5 text-[14px]"
              disabled={writingBlocked}
              onClick={() => void handleWriteCourse()}
              data-testid="advisor-write-course"
            >
              {nextStep.buttonLabel}
            </button>
          ) : nextStep.href ? (
            <Link
              href={nextStep.href}
              className="btn-primary min-h-[44px] px-5 text-[14px]"
              data-testid="advisor-next-action"
            >
              {nextStep.buttonLabel}
            </Link>
          ) : null}
          {writeLine && (
            <p role="status" aria-live="polite" className="text-[13px] leading-snug text-stone">
              {writeLine}
            </p>
          )}
        </div>
      </section>

      {/* Prerequisite gaps */}
      <section className="panel px-5 py-4 sm:px-6 sm:py-5" aria-label="Where you are short">
        <p className="eyebrow">Where you are short</p>
        {gaps.length === 0 ? (
          <p className="mt-3 text-[14px] leading-[1.6] text-cream-muted" data-testid="advisor-no-gaps">
            No prerequisite gaps right now.
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {gaps.map((gap) => (
              <li key={gap.key} data-testid="advisor-gap" className="border-b border-line pb-3 last:border-b-0 last:pb-0">
                <p className="text-[14px] leading-[1.55] text-cream">
                  {gap.neededBy.length === 1
                    ? `${gap.neededBy[0]} needs ${gap.needsCourseTitle} first.`
                    : `${gap.neededBy.slice(0, -1).join(", ")} and ${gap.neededBy[gap.neededBy.length - 1]} need ${gap.needsCourseTitle} first.`}
                </p>
                <Link
                  href={gap.href}
                  className="mt-1 inline-block break-words text-[13px] leading-[1.55] text-cream-muted underline underline-offset-4 transition-colors hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream"
                >
                  Lesson {gap.lessonNumber} of {gap.needsCourseTitle}: {gap.lessonTitle}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Ask the advisor */}
      <section className="panel px-5 py-4 sm:px-6 sm:py-5" aria-label="Ask the advisor">
        <p className="eyebrow">Ask the advisor</p>
        <p className="mt-1 text-[13px] leading-[1.6] text-stone">
          Ask about your path, your week, or what to do next. It uses your real record and saved
          goals.
        </p>
        {(askHistory.length > 0 || askLoading || askAnswer) && (
          <div className="mt-3 space-y-3" data-testid="advisor-thread">
            {askHistory.map((message, index) => (
              <div
                key={index}
                className={
                  message.role === "user"
                    ? "ml-auto max-w-[92%] rounded-[14px] border border-line bg-night-2 px-3.5 py-2 text-[14px] leading-[1.55] text-cream"
                    : "max-w-[96%] text-[14px] leading-[1.65] text-cream-muted"
                }
              >
                {message.role === "user" ? message.content : <RichText text={message.content} />}
              </div>
            ))}
            {askLoading && (
              <div className="max-w-[96%]" data-testid="advisor-answer">
                {askAnswer ? (
                  <RichText text={askAnswer} />
                ) : (
                  <p role="status" aria-live="polite" className="text-[13px] text-stone">
                    {stageLine}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
        {askError && (
          <p role="alert" className="mt-3 text-[13px] leading-[1.55] text-[#e08a7a]">
            {askError}
          </p>
        )}
        <form onSubmit={(event) => void submitAsk(event)} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
          <label htmlFor="advisor-question" className="sr-only">
            Ask the advisor
          </label>
          <textarea
            id="advisor-question"
            data-testid="advisor-ask-input"
            value={askInput}
            onChange={(event) => setAskInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault()
                void submitAsk(event)
              }
            }}
            rows={2}
            maxLength={2000}
            placeholder="What should I do this week?"
            className="min-h-[48px] flex-1 resize-y rounded-[14px] border border-line bg-night px-3.5 py-2.5 text-[14px] leading-[1.5] text-cream placeholder:text-stone-dark focus:border-cream/50 focus:outline-none"
          />
          {askLoading ? (
            <button type="button" onClick={stopAsk} className="btn-secondary min-h-[44px] shrink-0 px-5 text-[14px]">
              Stop
            </button>
          ) : (
            <button
              type="submit"
              className="btn-primary min-h-[44px] shrink-0 px-5 text-[14px]"
              disabled={!askInput.trim()}
              data-testid="advisor-ask-submit"
            >
              Ask
            </button>
          )}
        </form>
        {memory.situation.length > 0 && (
          <p className="mt-2 text-[12px] leading-[1.5] text-stone">
            Remembered about your situation: {memory.situation.join("; ")}
          </p>
        )}
      </section>

      {/* Weekly office hours */}
      <section className="panel px-5 py-4 sm:px-6 sm:py-5" aria-label="Office hours">
        <p className="eyebrow">Office hours</p>
        <p className="mt-1 max-w-[680px] text-[13px] leading-[1.6] text-stone">
          Book a weekly review. When it arrives, Learn&apos;s Today card opens a short review of what
          you did and what to work on next. Missing it is fine: it waits. Nothing is sent anywhere.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
          <div>
            <label htmlFor="office-day" className="block text-[12px] text-stone">
              Day
            </label>
            <select
              id="office-day"
              data-testid="office-day"
              value={officeDay}
              onChange={(event) => setOfficeDay(Number(event.target.value))}
              className="mt-1 min-h-[42px] w-full rounded-[12px] border border-line bg-night px-3 text-[14px] text-cream focus:border-cream/50 focus:outline-none"
            >
              {OFFICE_WEEKDAYS.map((day, index) => (
                <option key={day} value={index}>
                  {day}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="office-time" className="block text-[12px] text-stone">
              Time
            </label>
            <input
              id="office-time"
              data-testid="office-time"
              type="time"
              value={officeTime}
              onChange={(event) => setOfficeTime(event.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-[12px] border border-line bg-night px-3 text-[14px] text-cream focus:border-cream/50 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="office-duration" className="block text-[12px] text-stone">
              How long
            </label>
            <select
              id="office-duration"
              data-testid="office-duration"
              value={officeDuration}
              onChange={(event) => setOfficeDuration(Number(event.target.value))}
              className="mt-1 min-h-[42px] w-full rounded-[12px] border border-line bg-night px-3 text-[14px] text-cream focus:border-cream/50 focus:outline-none"
            >
              {OFFICE_DURATIONS.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {minutes} minutes
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap gap-2 sm:justify-end">
            <button
              type="button"
              onClick={bookOfficeHours}
              className="btn-primary min-h-[42px] shrink-0 px-4 text-[13px]"
              data-testid="office-book-submit"
            >
              {booking ? "Update booking" : "Book office hours"}
            </button>
            {booking && (
              <button
                type="button"
                onClick={cancelOfficeHours}
                className="btn-ghost min-h-[42px] shrink-0 px-3 text-[13px]"
              >
                Cancel
              </button>
            )}
          </div>
        </div>
        {booking && (
          <div
            className="mt-3 rounded-[14px] border border-line bg-night-2/60 px-3.5 py-3 text-[13px] leading-[1.6] text-cream-muted"
            data-testid="office-booking-status"
          >
            <p className="text-cream">
              {OFFICE_WEEKDAYS[booking.dayOfWeek]} at {formatOfficeHoursTime(booking.time)} ·{" "}
              {booking.durationMinutes} minutes
            </p>
            <p className="mt-0.5 text-stone">
              {officeDue
                ? "Your review is ready on the Learn page."
                : nextOccurrence
                  ? `Next review: ${formatOfficeHoursDate(nextOccurrence)}`
                  : ""}
            </p>
          </div>
        )}
        {officeMessage && (
          <p role="status" aria-live="polite" className="mt-2 text-[12px] leading-[1.5] text-stone">
            {officeMessage}
          </p>
        )}
      </section>
    </div>
  )
}
