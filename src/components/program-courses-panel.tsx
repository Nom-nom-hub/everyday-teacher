"use client"

import React from "react"
import { courseStatusLabel } from "@/lib/course"
import type { ProgramPlan } from "@/lib/program"

export function ProgramCoursesPanel({
  program,
  activeCourseId,
  courseLines,
  onWrite,
  onClose,
}: {
  program: ProgramPlan
  activeCourseId?: string | null
  courseLines: Record<string, string>
  onWrite: (courseId: string) => void
  onClose?: () => void
}) {
  const ordered = [...program.courses].sort((a, b) => {
    const ai = program.order.indexOf(a.id)
    const bi = program.order.indexOf(b.id)
    return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi)
  })
  return (
    <section className="panel-soft p-3 text-[13px]" data-testid="program-courses-panel" aria-label="Course plan">
      <div className="flex items-center justify-between gap-2">
        <p className="eyebrow">Course plan</p>
        {onClose && (
          <button type="button" onClick={onClose} className="text-[12px] text-stone underline-offset-2 hover:underline">
            Close
          </button>
        )}
      </div>
      <p className="mt-1 text-[12px] text-stone">
        {program.goal.targetLevel} level · {program.pace} lessons a week
      </p>
      <ul className="mt-2 space-y-2">
        {ordered.map((course, index) => {
          const status = course.status ?? "not_written"
          const line = courseLines[course.id]
          const active = activeCourseId === course.id
          return (
            <li
              key={course.id}
              className={`rounded-[12px] border px-2.5 py-2 ${
                active ? "border-cream/40 bg-night-2" : "border-line bg-night-2/60"
              }`}
              data-testid={`course-row-${course.id}`}
            >
              <p className="text-[12px] leading-snug text-cream">
                <span className="text-stone">{index + 1}.</span> {course.title}
                {active ? " · now" : ""}
              </p>
              <p className="mt-0.5 text-[11px] text-stone">{courseStatusLabel(course)}</p>
              {course.status === "thin" && course.qa && course.qa.issues.length > 0 && (
                <div
                  role="alert"
                  className="mt-1.5 rounded-[10px] border border-[#e08a7a]/50 px-2 py-1.5 text-[12px] leading-snug text-[#e08a7a]"
                  data-testid={`course-qa-${course.id}`}
                >
                  <p className="font-medium">This course did not pass the course check. It is not handed to you yet.</p>
                  <ul className="mt-1 list-disc pl-4">
                    {course.qa.issues.slice(0, 4).map((issue, i) => (
                      <li key={i}>{issue.message}</li>
                    ))}
                  </ul>
                </div>
              )}
              {line && (
                <p role="status" className="mt-1 text-[11px] leading-snug text-cream-muted">
                  {line}
                </p>
              )}
              <button
                type="button"
                className="btn-secondary mt-1.5 min-h-[32px] px-2.5 text-[12px]"
                disabled={Boolean(line) || status === "writing"}
                onClick={() => onWrite(course.id)}
                data-testid={`write-course-${course.id}`}
              >
                {status === "thin"
                  ? "Ask for more depth"
                  : status === "ready"
                    ? "Write this course again"
                    : "Write this course"}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
