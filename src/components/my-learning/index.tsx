"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { PageShell } from "@/components/ui/page-shell"
import { NODE_BAR_COLORS } from "@/components/mastery-path"
import { masteredCount, shakyCount } from "@/lib/mastery"
import { milestoneAvailable, topicMasteredAt } from "@/lib/milestone"
import { collectOpenItems, isReturnDue } from "@/lib/revision"
import {
  deleteSession,
  getDueCards,
  getSession,
  loadSessions,
  saveSession,
  type LearningSession,
} from "@/lib/sessions"
import { buildCatalog } from "@/lib/catalog"
import {
  buildLearningRecord,
  buildRecordExport,
  formatRecordDate,
  RECORD_NOT_ACCREDITED_LINE,
  type RecordExportModel,
} from "@/lib/record"
import { ensureProgramDepartments } from "@/lib/program"
import { writeCourseWith } from "@/lib/course"
import { AdvisorPanel } from "@/components/advisor"

type MyLearningTab = "courses" | "record" | "advisor"

function RecordPrintLayout({ model }: { model: RecordExportModel }) {
  return (
    <article className="record-print" data-testid="record-print">
      <h1>{model.title}</h1>
      <p className="record-print-disclaimer">{model.disclaimer}</p>
      <p className="record-print-made">Made on {model.madeOn}.</p>
      {model.blocks.map((block, index) => (
        <section key={index}>
          <h2>{block.heading}</h2>
          {block.lines.map((line, lineIndex) => (
            <p key={lineIndex}>{line}</p>
          ))}
        </section>
      ))}
    </article>
  )
}

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "department"
}

export function MyLearningDashboard() {
  const [sessions, setSessions] = useState<LearningSession[]>([])
  const [dueCount, setDueCount] = useState(0)
  const [openCount, setOpenCount] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [tab, setTab] = useState<MyLearningTab>("courses")
  const [courseLines, setCourseLines] = useState<Record<string, string>>({})
  const writingRef = useRef<Set<string>>(new Set())
  const [exportMadeAt, setExportMadeAt] = useState<number>(() => Date.now())

  const refresh = () => {
    const all = loadSessions()
    let changed = false
    for (const session of all) {
      if (!session.program) continue
      const filled = ensureProgramDepartments(session.program)
      if (filled !== session.program) {
        // Existing programs get their departments filled in on next open,
        // without touching lessons, plan or pace.
        saveSession({ ...session, program: filled })
        changed = true
      }
    }
    const nextAll = changed ? loadSessions() : all
    setSessions(nextAll)
    setDueCount(getDueCards(nextAll).length)
    setOpenCount(collectOpenItems(nextAll).length)
  }

  useEffect(() => {
    refresh()
    const wanted = new URLSearchParams(window.location.search).get("tab")
    if (wanted === "courses" || wanted === "record" || wanted === "advisor") setTab(wanted)
    setLoaded(true)
    window.addEventListener("everyday-teacher:sessions-changed", refresh)
    return () => window.removeEventListener("everyday-teacher:sessions-changed", refresh)
  }, [])

  const departments = useMemo(() => buildCatalog(sessions), [sessions])
  const record = useMemo(() => buildLearningRecord(sessions), [sessions])
  const exportModel = useMemo(() => buildRecordExport(record, exportMadeAt), [record, exportMadeAt])
  const nonProgramSessions = sessions.filter((session) => !session.program)

  const handleDelete = (id: string) => {
    deleteSession(id)
    setConfirmId(null)
    refresh()
  }

  async function handleWriteCourse(sessionId: string, courseId: string) {
    const key = `${sessionId}:${courseId}`
    if (writingRef.current.has(key)) return
    const session = getSession(sessionId)
    if (!session?.program) return
    writingRef.current.add(key)
    setCourseLines((prev) => ({ ...prev, [key]: "Writing…" }))
    try {
      await writeCourseWith({
        program: session.program,
        courseId,
        getProgram: () => getSession(sessionId)?.program ?? session.program!,
        onProgress: (line) => setCourseLines((prev) => ({ ...prev, [key]: line })),
        onProgram: (next) => {
          const latest = getSession(sessionId)
          if (latest) saveSession({ ...latest, program: next, updatedAt: Date.now() })
        },
      })
    } catch {
      // The course card shows the plain status; no screen-wide takeover here.
    } finally {
      writingRef.current.delete(key)
      setCourseLines((prev) => {
        const next = { ...prev }
        delete next[key]
        return next
      })
    }
  }

  const handleExport = () => {
    const stamp = Date.now()
    setExportMadeAt(stamp)
    window.setTimeout(() => window.print(), 50)
  }

  return (
    <>
      <div className="no-print">
        <PageShell
          eyebrow="Your notebook"
          title="My Learning"
          description="Your courses by department, and a record of what you have done in this browser."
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
          <div role="tablist" aria-label="My Learning sections" className="mb-5 flex gap-1 border-b border-line">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "courses"}
              data-testid="tab-courses"
              onClick={() => setTab("courses")}
              className={`min-h-[42px] px-4 text-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream ${
                tab === "courses"
                  ? "-mb-px border-b-2 border-cream font-medium text-cream"
                  : "text-stone hover:text-cream"
              }`}
            >
              Courses
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "record"}
              data-testid="tab-record"
              onClick={() => setTab("record")}
              className={`min-h-[42px] px-4 text-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream ${
                tab === "record"
                  ? "-mb-px border-b-2 border-cream font-medium text-cream"
                  : "text-stone hover:text-cream"
              }`}
            >
              Record
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "advisor"}
              data-testid="tab-advisor"
              onClick={() => setTab("advisor")}
              className={`min-h-[42px] px-4 text-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream ${
                tab === "advisor"
                  ? "-mb-px border-b-2 border-cream font-medium text-cream"
                  : "text-stone hover:text-cream"
              }`}
            >
              Advisor
            </button>
          </div>

          {!loaded ? (
            <div role="status" aria-live="polite" className="panel p-8 text-center text-[15px] text-stone">
              Loading your notes…
            </div>
          ) : tab === "courses" ? (
            departments.length === 0 && nonProgramSessions.length === 0 ? (
              <div className="panel flex flex-col items-center px-6 py-14 text-center md:py-16">
                <h2 className="t-title">Nothing here yet.</h2>
                <p className="t-body mt-2 max-w-[400px] text-stone">
                  Start a chat on the Learn page or build a program. Your courses and topics will
                  appear here.
                </p>
                <Link href="/" className="btn-primary mt-6">
                  Start learning
                </Link>
              </div>
            ) : (
              <div className="space-y-5">
                {departments.length > 0 && (
                  <div className="space-y-4" data-testid="catalog-departments">
                    {departments.map((group) => (
                      <section
                        key={group.department}
                        className="panel px-5 py-4 sm:px-6 sm:py-5"
                        data-testid={`department-${slug(group.department)}`}
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                          <h2 className="t-section text-cream">{group.department}</h2>
                          <p className="text-[13px] text-stone">
                            <span className="tabular">{group.courses.length}</span>{" "}
                            {group.courses.length === 1 ? "course" : "courses"}
                          </p>
                        </div>
                        <ul className="mt-3 divide-y divide-line">
                          {group.courses.map((course) => {
                            const line = courseLines[course.key]
                            const busy = course.status === "writing" || Boolean(line)
                            return (
                              <li
                                key={course.key}
                                className="flex flex-col gap-2 py-3 first:pt-1 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-5"
                                data-testid={`catalog-course-${course.sessionId}-${course.courseId}`}
                              >
                                <div className="min-w-0">
                                  {course.openHref ? (
                                    <Link
                                      href={course.openHref}
                                      className="break-words text-[16px] font-medium leading-snug text-cream underline-offset-4 transition-opacity hover:opacity-80 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream"
                                    >
                                      {course.title}
                                    </Link>
                                  ) : (
                                    <p className="break-words text-[16px] font-medium leading-snug text-cream">
                                      {course.title}
                                    </p>
                                  )}
                                  {course.status === "not_written" ? (
                                    <p className="mt-1 text-[13px] text-stone">Not written yet</p>
                                  ) : (
                                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-stone">
                                      <span className="capitalize">{course.level}</span>
                                      <span aria-hidden="true">·</span>
                                      <span className="tabular">
                                        {course.lessonCount}{" "}
                                        {course.lessonCount === 1 ? "lesson" : "lessons"}
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      <span
                                        className={
                                          course.status === "ready"
                                            ? "text-cream-muted"
                                            : course.status === "thin"
                                              ? "text-[#e08a7a]"
                                              : "text-stone"
                                        }
                                      >
                                        {course.statusLabel}
                                      </span>
                                    </p>
                                  )}
                                  {line && (
                                    <p
                                      role="status"
                                      aria-live="polite"
                                      className="mt-1 text-[12px] leading-snug text-cream-muted"
                                    >
                                      {line}
                                    </p>
                                  )}
                                </div>
                                {course.status === "ready" && course.openHref ? (
                                  <Link
                                    href={course.openHref}
                                    className="inline-flex min-h-[36px] shrink-0 items-center gap-1 self-start px-2 text-[13px] text-stone underline-offset-4 transition-colors hover:text-cream hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream sm:self-auto"
                                    data-testid={`catalog-open-${course.sessionId}-${course.courseId}`}
                                  >
                                    Open <span aria-hidden="true">›</span>
                                  </Link>
                                ) : (
                                  course.status !== "ready" && (
                                    <button
                                      type="button"
                                      className="btn-secondary min-h-[36px] shrink-0 self-start px-3.5 text-[13px] sm:self-auto"
                                      disabled={busy}
                                      onClick={() => void handleWriteCourse(course.sessionId, course.courseId)}
                                      data-testid={`catalog-write-${course.sessionId}-${course.courseId}`}
                                    >
                                      {course.status === "thin" ? "Ask for more depth" : "Write this course"}
                                    </button>
                                  )
                                )}
                              </li>
                            )
                          })}
                        </ul>
                      </section>
                    ))}
                  </div>
                )}

                {nonProgramSessions.length > 0 && (
                  <section className="space-y-3" aria-label="Your topics">
                    <h2 className="eyebrow px-1">Your topics</h2>
                    <ul className="space-y-3">
                      {nonProgramSessions.map((session) => {
                        const date = new Date(session.updatedAt)
                        const totalNodes = session.nodes.length
                        const solid = masteredCount(session.nodes)
                        const shaky = shakyCount(session.nodes)
                        const isMastered = session.mastered
                        const masteredAt = topicMasteredAt(session)
                        const readyForMilestone = milestoneAvailable(session)
                        const returnDue = isReturnDue(session)
                        const continueHref =
                          returnDue || (!isMastered && !session.resumeDone)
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
                                </div>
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
                                  Last active <span className="tabular">{date.toLocaleDateString()}</span>
                                </p>
                              </div>
                              <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-stretch">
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
                                        {returnDue || !isMastered ? "Continue" : "Review chat"}
                                      </Link>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  </section>
                )}
              </div>
            )
          ) : tab === "record" ? (
            <div className="space-y-5" data-testid="record-panel">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                <p
                  className="max-w-[760px] text-[13px] leading-[1.6] text-stone"
                  data-testid="record-disclaimer"
                >
                  {RECORD_NOT_ACCREDITED_LINE}
                </p>
                {record.hasActivity && (
                  <button
                    type="button"
                    onClick={handleExport}
                    className="btn-ghost shrink-0 self-start px-3 text-[13px] sm:self-auto"
                    data-testid="export-record-pdf"
                  >
                    Export as PDF
                  </button>
                )}
              </div>

              {!record.hasActivity ? (
                <div className="panel px-5 py-8 sm:px-6" data-testid="record-empty">
                  <p className="text-[15px] leading-[1.6] text-cream-muted">Nothing recorded yet.</p>
                </div>
              ) : (
                <>
                  <section className="panel px-5 py-4 sm:px-6 sm:py-5" aria-label="Record totals">
                    <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4" data-testid="record-totals">
                      {[
                        ["Courses finished", record.totals.coursesFinished],
                        ["Lessons read", record.totals.lessonsRead],
                        ["Checks passed", record.totals.checksPassed],
                        ["Active days", record.totals.activeDays],
                      ].map(([label, value]) => (
                        <div key={String(label)}>
                          <dt className="text-[12px] text-stone">{label}</dt>
                          <dd className="tabular mt-1 text-[26px] leading-none text-cream">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>

                  <div className="space-y-4">
                    {record.programs.map((program) => (
                      <section
                        key={program.sessionId}
                        className="panel px-5 py-4 sm:px-6 sm:py-5"
                        data-testid={`record-program-${program.sessionId}`}
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                          <h2 className="t-section text-cream">{program.title}</h2>
                          <p className="text-[13px] text-stone">
                            Target level: {program.targetLevel}
                          </p>
                        </div>
                        <p className="mt-1 text-[13px] leading-[1.6] text-stone">
                          Goal: {program.why || program.title}
                          {" · "}Started {formatRecordDate(program.startedAt)}
                        </p>

                        <ul className="mt-3 space-y-3">
                          {program.courses.map((course) => {
                            const passed = course.evidence.filter((item) => item.passed)
                            return (
                              <li
                                key={course.courseId}
                                className="rounded-[14px] border border-line bg-night-2/60 px-3.5 py-3"
                                data-testid={`record-course-${course.courseId}`}
                              >
                                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                                  <p className="text-[15px] font-medium leading-snug text-cream">
                                    {course.title}
                                  </p>
                                  <p className="text-[12px] text-stone">
                                    <span className="capitalize">{course.level}</span>
                                    {" · "}
                                    <span className="tabular">{course.lessonsRead}</span> of{" "}
                                    <span className="tabular">{course.lessonTotal}</span>{" "}
                                    {course.lessonTotal === 1 ? "lesson" : "lessons"} read
                                    {course.finished ? " · Finished" : ""}
                                  </p>
                                </div>
                                {course.results.length > 0 && (
                                  <div className="mt-2">
                                    <p className="eyebrow">Mastery results</p>
                                    <ul className="mt-1 space-y-0.5 text-[13px] leading-[1.6] text-cream-muted">
                                      {course.results.map((result, index) => (
                                        <li key={index}>
                                          <span className="text-cream">{result.result}</span>
                                          {" — "}
                                          {result.lessonTitle}
                                          {" · "}
                                          <span className="text-stone">{formatRecordDate(result.date)}</span>
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                                {passed.length > 0 && (
                                  <div className="mt-2">
                                    <p className="eyebrow">Evidence checks passed</p>
                                    <ul className="mt-1 space-y-0.5 text-[13px] leading-[1.6] text-cream-muted">
                                      {passed.map((item, index) => (
                                        <li key={index}>
                                          {item.lessonTitle}
                                          {" · "}
                                          <span className="text-stone">{formatRecordDate(item.date)}</span>
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                              </li>
                            )
                          })}
                        </ul>
                      </section>
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : (
            <AdvisorPanel sessions={sessions} record={record} onChanged={refresh} />
          )}
        </PageShell>
      </div>
      <RecordPrintLayout model={exportModel} />
    </>
  )
}
