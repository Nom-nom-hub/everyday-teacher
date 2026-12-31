"use client"

import React, { useEffect, useState } from "react"
import Link from "next/link"
import { PageShell } from "@/components/ui/page-shell"
import { NODE_BAR_COLORS } from "@/components/mastery-path"
import { masteredCount, shakyCount } from "@/lib/mastery"
import { milestoneAvailable, topicMasteredAt } from "@/lib/milestone"
import { collectOpenItems, isReturnDue } from "@/lib/revision"
import {
  deleteSession,
  getDueCards,
  loadSessions,
  type LearningSession,
} from "@/lib/sessions"

export function MyLearningDashboard() {
  const [sessions, setSessions] = useState<LearningSession[]>([])
  const [dueCount, setDueCount] = useState(0)
  const [openCount, setOpenCount] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [confirmId, setConfirmId] = useState<string | null>(null)

  const refresh = () => {
    const all = loadSessions()
    setSessions(all)
    setDueCount(getDueCards(all).length)
    setOpenCount(collectOpenItems(all).length)
  }

  useEffect(() => {
    refresh()
    setLoaded(true)
    window.addEventListener("everyday-teacher:sessions-changed", refresh)
    return () => window.removeEventListener("everyday-teacher:sessions-changed", refresh)
  }, [])

  const handleDelete = (id: string) => {
    deleteSession(id)
    setConfirmId(null)
    refresh()
  }

  return (
    <PageShell
      eyebrow="Your notebook"
      title="My Learning"
      description="Every topic you have started, kept in this browser. Pick up where you left off, or open the chat as history."
      actions={
        <>
          {openCount + dueCount > 0 && (
            <Link href="/review" className="btn-secondary">
              Review ({openCount + dueCount})
            </Link>
          )}
          <Link href="/" className="btn-primary">
            + New topic
          </Link>
        </>
      }
    >
      {!loaded ? (
        <div role="status" aria-live="polite" className="panel p-8 text-center text-[15px] text-stone">
          Loading your notes…
        </div>
      ) : sessions.length === 0 ? (
        <div className="panel flex flex-col items-center px-6 py-14 text-center md:py-16">
          <h2 className="t-title">Nothing here yet.</h2>
          <p className="t-body mt-2 max-w-[400px] text-stone">
            Start a chat on the Learn page. Your topics will appear here, each
            with its mastery path.
          </p>
          <Link href="/" className="btn-primary mt-6">
            Start learning
          </Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {sessions.map((session) => {
            const date = new Date(session.updatedAt)
            const totalNodes = session.nodes.length
            const solid = masteredCount(session.nodes)
            const shaky = shakyCount(session.nodes)
            const isMastered = session.mastered
            const masteredAt = topicMasteredAt(session)
            const readyForMilestone = milestoneAvailable(session)
            const returnDue = isReturnDue(session)
            // Continue asks for the welcome-back recap once, or starts a due
            // spaced return. A plain open or reload never calls the teacher.
            const program = session.program
            const planOnly = Boolean(program && session.messages.length === 0)
            const continueHref = planOnly
              ? `/?session=${session.id}&program=1`
              : returnDue || (!isMastered && !session.resumeDone)
                ? `/?session=${session.id}&continue=1`
                : `/?session=${session.id}`

            return (
              <li key={session.id} className="panel px-5 py-4 sm:px-6 sm:py-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/?session=${session.id}`}
                      className="line-clamp-2 break-words text-[18px] font-medium leading-snug text-cream transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream"
                    >
                      {session.title}
                    </Link>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                          isMastered ? "bg-cream text-night" : "border border-line text-stone"
                        }`}
                      >
                        {isMastered
                          ? `Mastered${masteredAt ? ` · ${new Date(masteredAt).toLocaleDateString()}` : ""}`
                          : readyForMilestone
                            ? "Milestone ready"
                            : "In progress"}
                      </span>
                      {returnDue && (
                        <span className="rounded-full border border-cream/40 px-2.5 py-1 text-[11px] font-medium text-cream">
                          Return due
                        </span>
                      )}
                      {program && (
                        <span className="rounded-full border border-line px-2.5 py-1 text-[11px] font-medium text-cream">
                          Program
                        </span>
                      )}
                    </div>

                    {program && (
                      <div className="mt-2 text-[13px] text-stone" data-testid="program-summary">
                        <p>
                          <span className="tabular">{program.courses.length}</span>{" "}
                          {program.courses.length === 1 ? "course" : "courses"}
                          {" · "}target {program.goal.targetLevel}
                          {" · "}
                          <span className="tabular">{program.pace}</span>{" "}
                          {program.pace === 1 ? "lesson" : "lessons"} a week
                        </p>
                        <p className="mt-0.5 text-[12px]">
                          {program.placement.result
                            ? `Placement: ${program.placement.result.score}/${program.placement.result.total}`
                            : program.placement.questions.length > 0
                              ? `Placement check: ${program.placement.questions.length} questions ready`
                              : "Placement check not written yet"}
                          {" · "}
                          {program.research.length} subject areas
                        </p>
                      </div>
                    )}

                    {totalNodes > 0 && (
                      <>
                        <p className="mt-2 text-[13px] text-stone">
                          <span className="tabular">{solid}</span> of{" "}
                          <span className="tabular">{totalNodes}</span> solid
                          {shaky > 0 && (
                            <>
                              <span className="mx-2" aria-hidden="true">
                                ·
                              </span>
                              <span className="tabular">{shaky}</span> shaky
                            </>
                          )}
                        </p>
                        <div className="mt-2 flex max-w-[300px] gap-1" aria-hidden="true">
                          {session.nodes.map((node) => (
                            <span
                              key={node.id}
                              className={`h-1.5 flex-1 rounded-full ${NODE_BAR_COLORS[node.state]}`}
                            />
                          ))}
                        </div>
                      </>
                    )}

                    <p className="mt-2 text-[13px] text-stone">
                      {session.cards.length > 0 && (
                        <>
                          <span className="tabular">{session.cards.length}</span>{" "}
                          {session.cards.length === 1 ? "card" : "cards"}
                          <span className="mx-2" aria-hidden="true">
                            ·
                          </span>
                        </>
                      )}
                      <span className="tabular">{session.messages.length}</span>{" "}
                      {session.messages.length === 1 ? "message" : "messages"}
                      <span className="mx-2" aria-hidden="true">
                        ·
                      </span>
                      Last active <span className="tabular">{date.toLocaleDateString()}</span>
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-stretch">
                    {readyForMilestone && (
                      <div className="w-full rounded-[16px] border border-cream/40 bg-night-2 px-4 py-3">
                        <p className="text-[13px] font-medium leading-snug text-cream">
                          Ready for your milestone
                        </p>
                        <p className="mt-1 text-[12px] leading-snug text-stone">
                          All nodes are mastered. Three tasks, then a defense.
                        </p>
                        <Link
                          href={`/?session=${session.id}&milestone=1`}
                          className="btn-primary mt-2.5 min-h-[44px] px-4 text-[13px]"
                        >
                          {session.milestone ? "Continue milestone" : "Start milestone"}
                        </Link>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                    {confirmId === session.id ? (
                      <>
                        <span className="text-[13px] text-stone">Delete this topic?</span>
                        <button
                          type="button"
                          onClick={() => handleDelete(session.id)}
                          className="btn-danger px-4 text-[13px]"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmId(null)}
                          className="btn-secondary px-4 text-[13px]"
                        >
                          Keep
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => setConfirmId(session.id)}
                          className="btn-ghost px-3 text-[13px] hover:text-[#e08a7a]"
                        >
                          Delete
                        </button>
                        <Link href={continueHref} className="btn-primary px-5 text-[14px]">
                          {planOnly ? "Review plan" : returnDue || !isMastered ? "Continue" : "Review chat"}
                        </Link>
                        {program && !planOnly && (
                          <Link href={`/?session=${session.id}&program=1`} className="btn-secondary px-4 text-[13px]">
                            Open plan
                          </Link>
                        )}
                      </>
                    )}
                    </div>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </PageShell>
  )
}
