"use client"

import React, { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { PageShell } from "@/components/ui/page-shell"
import {
  applyImport,
  backupFileName,
  buildBackup,
  parseBackup,
  planImport,
  serializeBackup,
  type ImportPlan,
  type LearningBackup,
} from "@/lib/backup"
import { buildProgress, type ProgressView, type TopicProgress } from "@/lib/progress"
import { loadReviewState, loadSessions, writeLearningState } from "@/lib/sessions"
import { buildWeekSummary, type WeekSummary } from "@/lib/week"

interface PendingImport {
  fileName: string
  backup: LearningBackup
  plan: ImportPlan
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-[18px] border border-line bg-night-2 px-4 py-4">
      <p className="tabular text-[28px] leading-none text-cream md:text-[32px]">{value}</p>
      <p className="mt-2 text-[13px] leading-snug text-stone">{label}</p>
    </div>
  )
}

function topicHonestLine(topic: TopicProgress): string {
  let current: string
  if (topic.nodesTotal === 0) {
    current = "Current node: none yet"
  } else if (topic.currentNodeTitle) {
    current = `Current node: ${topic.currentNodeTitle}`
  } else {
    current = "Current node: none, all nodes are mastered"
  }
  const shaky = topic.longestShakyNodeTitle
    ? `Shaky longest: ${topic.longestShakyNodeTitle}`
    : "Shaky longest: none"
  return `${current}. ${shaky}.`
}

export function ProgressDashboard() {
  const [view, setView] = useState<ProgressView | null>(null)
  const [week, setWeek] = useState<WeekSummary | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [pending, setPending] = useState<PendingImport | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [importNotice, setImportNotice] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const refresh = () => {
    const sessions = loadSessions()
    const reviewState = loadReviewState()
    setView(buildProgress(sessions, reviewState))
    setWeek(buildWeekSummary(sessions, reviewState))
  }

  useEffect(() => {
    refresh()
    setLoaded(true)
    const onChanged = () => refresh()
    window.addEventListener("everyday-teacher:sessions-changed", onChanged)
    window.addEventListener("storage", onChanged)
    return () => {
      window.removeEventListener("everyday-teacher:sessions-changed", onChanged)
      window.removeEventListener("storage", onChanged)
    }
  }, [])

  const handleExport = () => {
    const backup = buildBackup(loadSessions(), loadReviewState())
    const blob = new Blob([serializeBackup(backup)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = backupFileName(backup.exportedAt)
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setImportError(null)
    setImportNotice(
      `Backup file saved with ${backup.sessions.length} ${
        backup.sessions.length === 1 ? "topic" : "topics"
      }.`
    )
  }

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = ""
    if (!file) return
    setImportNotice(null)
    setImportError(null)
    setPending(null)
    try {
      const text = await file.text()
      const parsed = parseBackup(text)
      if (!parsed.ok) {
        setImportError(parsed.error)
        return
      }
      const plan = planImport(loadSessions(), parsed.backup)
      setPending({ fileName: file.name, backup: parsed.backup, plan })
    } catch {
      setImportError("Could not read that file. Nothing was changed.")
    }
  }

  const cancelImport = () => {
    setPending(null)
  }

  const confirmImport = () => {
    if (!pending) return
    const next = applyImport(loadSessions(), loadReviewState(), pending.backup)
    writeLearningState(next.sessions, next.reviewState)
    const total = pending.backup.sessions.length
    setImportNotice(
      `Imported ${total} ${total === 1 ? "topic" : "topics"} (${pending.plan.add.length} added, ${
        pending.plan.replace.length
      } replaced).`
    )
    setImportError(null)
    setPending(null)
    refresh()
  }

  const summary = view?.summary
  const topics = view?.topics ?? []

  return (
    <PageShell
      eyebrow="Your progress"
      title="Progress"
      description="Plain counts from this browser. Your learning stays on this machine unless you export it."
      actions={
        <>
          <button type="button" onClick={handleExport} className="btn-primary" disabled={!loaded}>
            Export my learning
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="btn-secondary"
            disabled={!loaded}
          >
            Import backup
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="sr-only"
            aria-label="Choose backup file"
            tabIndex={-1}
          />
        </>
      }
    >
      <div className="space-y-5">
        <section aria-label="Last 7 days" className="panel p-5 md:p-6">
          <h2 className="eyebrow">Last 7 days</h2>
          {!loaded || !week ? (
            <p role="status" aria-live="polite" className="mt-2 text-[14px] text-stone">
              Loading your week…
            </p>
          ) : !week.hasActivity ? (
            <p className="mt-2 text-[15px] leading-snug text-cream-muted">
              No activity in the last 7 days
            </p>
          ) : (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
              <Stat label="Answers given" value={week.answers} />
              <Stat label="Nodes mastered" value={week.nodesMastered} />
              <Stat label="Cards reviewed" value={week.cardsReviewed} />
              <Stat label="Days you did something" value={week.daysActive} />
            </div>
          )}
        </section>

        {importError && (
          <div
            role="alert"
            className="rounded-[16px] border border-line bg-night-2 px-4 py-3 text-[14px] leading-[1.5]"
            style={{ color: "#e08a7a" }}
          >
            {importError}
          </div>
        )}
        {importNotice && (
          <div
            role="status"
            className="rounded-[16px] border border-line bg-night-2 px-4 py-3 text-[14px] leading-[1.5]"
            style={{ color: "#a6c3a8" }}
          >
            {importNotice}
          </div>
        )}

        <section aria-label="Progress summary" className="panel p-5 md:p-6">
          {!loaded || !summary ? (
            <p role="status" aria-live="polite" className="text-[14px] text-stone">
              Loading your progress…
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
              <Stat label="Topics started" value={summary.topicsStarted} />
              <Stat label="Nodes mastered" value={summary.nodesMastered} />
              <Stat label="Open items" value={summary.openItems} />
              <Stat label="Cards due today" value={summary.cardsDueToday} />
            </div>
          )}
        </section>

        <section aria-label="Topics" className="space-y-3">
          <div className="flex items-end justify-between gap-3">
            <p className="eyebrow">Topics</p>
          </div>

          {!loaded ? (
            <p role="status" className="panel p-5 text-[14px] text-stone">
              Loading your topics…
            </p>
          ) : topics.length === 0 ? (
            <div className="panel flex flex-col items-center px-6 py-12 text-center md:py-14">
              <h2 className="t-title">No topics yet.</h2>
              <p className="t-body mt-2 max-w-[400px] text-stone">
                Start a chat on the Learn page. Your topics, mastered nodes, open items, and cards
                will show up here.
              </p>
              <Link href="/" className="btn-primary mt-6">
                Start learning
              </Link>
            </div>
          ) : (
            <ul className="space-y-3">
              {topics.map((topic) => (
                <li key={topic.id} className="panel px-5 py-4 sm:px-6 sm:py-5">
                  <div className="flex flex-col gap-3">
                    <Link
                      href={`/?session=${topic.id}`}
                      className="break-words text-[18px] font-medium leading-snug text-cream transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream"
                    >
                      {topic.title}
                    </Link>

                    <dl className="flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] leading-snug text-stone">
                      <div className="flex flex-wrap items-baseline gap-x-1.5">
                        <dt>Nodes mastered</dt>
                        <dd className="tabular text-cream">
                          {topic.nodesMastered} of {topic.nodesTotal}
                        </dd>
                      </div>
                      <div className="flex flex-wrap items-baseline gap-x-1.5">
                        <dt>Open items</dt>
                        <dd className="tabular text-cream">{topic.openItems}</dd>
                      </div>
                      <div className="flex flex-wrap items-baseline gap-x-1.5">
                        <dt>Cards due</dt>
                        <dd className="tabular text-cream">{topic.cardsDue}</dd>
                      </div>
                      <div className="flex flex-wrap items-baseline gap-x-1.5">
                        <dt>Last session</dt>
                        <dd className="tabular text-cream">
                          {new Date(topic.lastSessionAt).toLocaleDateString()}
                        </dd>
                      </div>
                    </dl>

                    <p className="text-[13px] leading-[1.55] text-cream-muted">
                      {topicHonestLine(topic)}
                    </p>

                    {(topic.mastered || topic.milestoneReady) && (
                      <p className="flex flex-wrap items-center gap-2 text-[13px]">
                        {topic.mastered ? (
                          <span className="rounded-full bg-cream px-2.5 py-1 text-[11px] font-medium text-night">
                            Mastered
                            {topic.masteredAt
                              ? ` · ${new Date(topic.masteredAt).toLocaleDateString()}`
                              : ""}
                          </span>
                        ) : (
                          <span className="rounded-full border border-cream/40 px-2.5 py-1 text-[11px] font-medium text-cream">
                            Ready for your milestone
                          </span>
                        )}
                      </p>
                    )}

                    {topic.defenses.length > 0 && (
                      <details className="rounded-[14px] border border-line bg-night-2 px-3 py-2">
                        <summary className="cursor-pointer text-[13px] font-medium text-cream">
                          Read defense
                        </summary>
                        <div className="mt-3 space-y-3 border-t border-line pt-3">
                          {topic.defenses.map((defense, index) => (
                            <div key={`${defense.date}:${index}`}>
                              <p className="text-[12px] text-stone">
                                {defense.passed ? "Passed" : "Not passed"} · {defense.outcome} ·{" "}
                                <span className="tabular">
                                  {new Date(defense.date).toLocaleDateString()}
                                </span>
                              </p>
                              <p className="mt-1 whitespace-pre-wrap break-words text-[14px] leading-[1.55] text-cream-muted">
                                {defense.text}
                              </p>
                              {defense.note && (
                                <p className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-[1.5] text-stone">
                                  {defense.note}
                                </p>
                              )}
                              {defense.weakestNodeTitles.length > 0 && (
                                <p className="mt-1 text-[12px] text-[#e08a7a]">
                                  Back to shaky: {defense.weakestNodeTitles.join(", ")}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </details>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {pending && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="import-preview-title"
            className="panel max-h-[85dvh] w-full max-w-[560px] overflow-y-auto p-5 sm:p-6"
          >
            <p className="eyebrow">Import preview</p>
            <h2 id="import-preview-title" className="t-title mt-2 break-words">
              Import {pending.fileName}?
            </h2>
            <p className="t-small mt-2 text-stone">
              Nothing has changed yet. Check what this file will add or replace, then choose Yes.
            </p>

            <div className="mt-4 space-y-3">
              <div className="rounded-[18px] border border-line bg-night-2 p-4">
                <p className="text-[14px] font-medium text-cream">
                  Will add {pending.plan.add.length}{" "}
                  {pending.plan.add.length === 1 ? "topic" : "topics"}
                </p>
                {pending.plan.add.length > 0 ? (
                  <ul className="mt-2 space-y-1 text-[13px] leading-snug text-stone">
                    {pending.plan.add.map((topic) => (
                      <li key={topic.id} className="break-words">
                        {topic.title}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-[13px] text-stone">No new topics.</p>
                )}
              </div>

              <div className="rounded-[18px] border border-line bg-night-2 p-4">
                <p className="text-[14px] font-medium text-cream">
                  Will replace {pending.plan.replace.length}{" "}
                  {pending.plan.replace.length === 1 ? "topic" : "topics"}
                </p>
                {pending.plan.replace.length > 0 ? (
                  <ul className="mt-2 space-y-1 text-[13px] leading-snug text-stone">
                    {pending.plan.replace.map((topic) => (
                      <li key={topic.id} className="break-words">
                        {topic.title}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-[13px] text-stone">No topics will be replaced.</p>
                )}
              </div>
            </div>

            <p className="mt-4 text-[13px] leading-[1.55] text-stone">
              Topics already in this browser that are not in the file stay as they are. Review
              progress for {pending.plan.reviewCardCount}{" "}
              {pending.plan.reviewCardCount === 1 ? "card" : "cards"} is included.
            </p>

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={cancelImport} className="btn-secondary">
                Cancel
              </button>
              <button type="button" onClick={confirmImport} className="btn-primary" autoFocus>
                Yes, import
              </button>
            </div>
          </section>
        </div>
      )}
    </PageShell>
  )
}
