"use client"

import React, { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { PageShell } from "@/components/ui/page-shell"
import {
  cardKey,
  collectCards,
  getDueCards,
  loadReviewState,
  loadSessions,
  pruneReviewState,
  recordReview,
  type Flashcard,
} from "@/lib/sessions"

export default function ReviewPage() {
  const [cards, setCards] = useState<Flashcard[]>([])
  const [dueCards, setDueCards] = useState<Flashcard[]>([])
  const [totalCards, setTotalCards] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [index, setIndex] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [reviewedCount, setReviewedCount] = useState(0)
  const [nextDue, setNextDue] = useState<number | null>(null)

  const refresh = () => {
    const sessions = loadSessions()
    pruneReviewState(sessions)
    const all = collectCards(sessions)
    const due = getDueCards(sessions)
    setTotalCards(all.length)
    setDueCards(due)
    setCards(due)
    setIndex(0)
    setRevealed(false)
    setReviewedCount(0)

    const state = loadReviewState()
    const future = all
      .map((c) => state[cardKey(c)]?.dueAt)
      .filter((t): t is number => typeof t === "number" && t > Date.now())
    setNextDue(future.length ? Math.min(...future) : null)
  }

  useEffect(() => {
    refresh()
    setLoaded(true)
    const onSessionsChanged = () => refresh()
    window.addEventListener("everyday-teacher:sessions-changed", onSessionsChanged)
    window.addEventListener("storage", onSessionsChanged)
    return () => {
      window.removeEventListener("everyday-teacher:sessions-changed", onSessionsChanged)
      window.removeEventListener("storage", onSessionsChanged)
    }
  }, [])

  const current = cards[index]
  const finished = loaded && dueCards.length > 0 && index >= dueCards.length

  const answer = (result: "got" | "again") => {
    if (!current) return
    recordReview(current, result)
    setReviewedCount((n) => n + 1)
    if (result === "again") {
      setCards((prev) => [...prev, current])
    }
    setIndex((i) => i + 1)
    setRevealed(false)
  }

  const upcoming = useMemo(() => {
    if (nextDue && nextDue > Date.now()) {
      return new Date(nextDue).toLocaleDateString()
    }
    return null
  }, [nextDue])

  const progress = cards.length > 0 ? Math.min(100, Math.round((index / cards.length) * 100)) : 0

  return (
    <PageShell
      eyebrow="Spaced review"
      title="Review"
      description="Short reviews of cards from your lessons help you remember them for longer."
      actions={
        <span className="badge h-11 px-4">
          {loaded ? `${totalCards} saved` : "Loading"}
        </span>
      }
    >
      <section className="panel px-5 py-7 sm:px-8 md:px-10 md:py-9">
        {!loaded ? (
          <p role="status" className="text-center text-[15px] text-stone">
            Loading your cards…
          </p>
        ) : totalCards === 0 ? (
          <div className="flex flex-col items-center py-8 text-center md:py-10">
            <h2 className="t-title">No cards yet.</h2>
            <p className="t-body mt-2 max-w-[400px] text-stone">
              When you learn a topic, the teacher saves key ideas as flashcards.
              They show up here for review.
            </p>
            <Link href="/" className="btn-primary mt-6">
              Start learning
            </Link>
          </div>
        ) : dueCards.length === 0 || finished ? (
          <div className="flex flex-col items-center py-8 text-center md:py-10">
            <h2 className="t-title">
              {finished && reviewedCount > 0 ? "Review complete." : "You are all caught up."}
            </h2>
            <p className="t-body mt-2 max-w-[420px] text-stone">
              {reviewedCount > 0
                ? `You reviewed ${reviewedCount} ${reviewedCount === 1 ? "card" : "cards"}. Cards marked "Again" come back in a few minutes.`
                : "No cards are due right now."}
              {upcoming ? ` Next review: ${upcoming}.` : ""}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {dueCards.length > 0 && (
                <button type="button" onClick={refresh} className="btn-primary">
                  Review again
                </button>
              )}
              <Link href="/" className="btn-secondary">
                Back to Learn
              </Link>
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-[620px]">
            <div className="mb-2.5 flex items-center justify-between text-[13px] text-stone">
              <span>
                Card <span className="tabular">{index + 1}</span> of{" "}
                <span className="tabular">{cards.length}</span>
              </span>
              <span>
                Reviewed <span className="tabular">{reviewedCount}</span>
              </span>
            </div>
            <div className="mb-5 h-1 w-full overflow-hidden rounded-full bg-night-2" aria-hidden="true">
              <div className="h-full rounded-full bg-cream transition-all" style={{ width: `${progress}%` }} />
            </div>

            <button
              type="button"
              onClick={() => setRevealed((r) => !r)}
              aria-label={revealed ? "Hide answer" : "Reveal answer"}
              className="flex min-h-[220px] w-full flex-col items-center justify-center rounded-[20px] border border-line bg-night-2 px-6 py-8 text-center transition-colors hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream"
            >
              <span className="eyebrow mb-3">{revealed ? "Answer" : "Question"}</span>
              <span className="break-words text-[22px] leading-snug text-cream md:text-[24px]">
                {revealed ? current?.a : current?.q}
              </span>
              {!revealed && (
                <span className="mt-5 text-[13px] text-stone-dark">
                  Think of the answer, then open it to check
                </span>
              )}
            </button>

            {revealed ? (
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <button type="button" onClick={() => answer("again")} className="btn-secondary flex-1">
                  Again
                </button>
                <button type="button" onClick={() => answer("got")} className="btn-primary flex-1">
                  Got it
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setRevealed(true)} className="btn-primary mt-4 w-full">
                Show answer
              </button>
            )}
          </div>
        )}
      </section>
    </PageShell>
  )
}
