"use client"

import React, { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { PageShell } from "@/components/ui/page-shell"
import { collectOpenItems, type OpenItem } from "@/lib/revision"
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
  const [openItems, setOpenItems] = useState<OpenItem[]>([])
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
    setOpenItems(collectOpenItems(sessions))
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
      description="Open items to revise, then saved cards to keep fresh. Nothing here is a score."
      actions={
        <span className="badge h-11 px-4">
          {loaded ? `${openItems.length} open · ${totalCards} saved` : "Loading"}
        </span>
      }
    >
      <div className="space-y-5">
        <section className="panel p-5 md:p-6" aria-label="Open items">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="eyebrow">Open items</p>
              <p className="mt-1.5 max-w-[500px] text-[14px] leading-[1.55] text-stone">
                Nodes whose last result was not solid. Revise one: explain the idea in your own words,
                then handle one fresh case. It leaves this list only after both.
              </p>
            </div>
            {loaded && openItems.length > 0 && (
              <span className="tabular text-[12px] text-stone">
                {openItems.length} open
              </span>
            )}
          </div>

          {!loaded ? (
            <p role="status" aria-live="polite" className="mt-5 text-[14px] text-stone">
              Loading open items…
            </p>
          ) : openItems.length === 0 ? (
            <p className="mt-5 rounded-[16px] border border-line bg-night-2 px-4 py-4 text-[14px] leading-[1.55] text-cream-muted">
              No open items right now. When a node gets Nearly there, Not yet, Not sure, or A mix-up,
              it appears here.
            </p>
          ) : (
            <ul className="mt-5 divide-y divide-line border-t border-line">
              {openItems.map((item) => (
                <li
                  key={`${item.sessionId}:${item.nodeId}`}
                  className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
                >
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-[16px] font-medium leading-snug text-cream">
                      {item.nodeTitle}
                    </p>
                    <p className="mt-1 break-words text-[13px] leading-snug text-stone">
                      {item.sessionTitle}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="badge px-2.5 py-1 text-[12px]">{item.lastResult}</span>
                      <span className="text-[13px] text-stone">
                        Last result <span className="tabular">{new Date(item.date).toLocaleDateString()}</span>
                      </span>
                    </div>
                  </div>
                  <Link
                    href={`/?session=${item.sessionId}&revise=${item.nodeIndex}`}
                    className="btn-primary min-h-[44px] shrink-0 px-5 text-[14px]"
                  >
                    Revise this node
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section id="saved-cards" className="panel px-5 py-7 sm:px-8 md:px-10 md:py-9" aria-label="Saved cards">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="eyebrow">Saved cards</p>
              <p className="mt-1.5 text-[14px] leading-[1.55] text-stone">
                Short question and answer cards from your lessons.
              </p>
            </div>
            <span className="tabular text-[12px] text-stone">
              {loaded ? `${totalCards} saved` : "Loading"}
            </span>
          </div>

          {!loaded ? (
            <p role="status" className="text-center text-[15px] text-stone">
              Loading your cards…
            </p>
          ) : totalCards === 0 ? (
            <div className="flex flex-col items-center py-8 text-center md:py-10">
              <h2 className="t-title">No cards yet.</h2>
              <p className="t-body mt-2 max-w-[400px] text-stone">
                When you learn a topic, the teacher saves key ideas as flashcards. They show up here for
                review.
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

              <div className="rounded-[20px] border border-line bg-night-2 px-6 py-7 md:py-8">
                <p className="eyebrow mb-3 text-center">Question</p>
                <p className="break-words text-center text-[22px] leading-snug text-cream md:text-[24px]">
                  {current?.q}
                </p>
                {revealed ? (
                  <>
                    <div className="my-5 h-px w-full bg-line" aria-hidden="true" />
                    <p className="eyebrow mb-2">Answer</p>
                    <p className="break-words text-[18px] leading-[1.55] text-cream-muted md:text-[19px]">
                      {current?.a}
                    </p>
                    <div className="mt-6 flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => answer("again")}
                        className="btn-secondary min-h-[44px] px-5 text-[14px]"
                      >
                        Again
                      </button>
                      <button
                        type="button"
                        onClick={() => answer("got")}
                        className="btn-primary min-h-[44px] px-5 text-[14px]"
                      >
                        Got it
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="mt-5 flex flex-col items-center gap-2">
                    <p className="text-[13px] text-stone-dark">
                      Think of the answer, then open it to check
                    </p>
                    <button
                      type="button"
                      onClick={() => setRevealed(true)}
                      className="btn-primary min-h-[44px] px-5 text-[14px]"
                    >
                      Show answer
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </PageShell>
  )
}
