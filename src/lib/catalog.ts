// Catalog of the learner's courses, grouped by department.
import type { CourseStatus } from "./course"
import { ensureProgramDepartments, inferDepartment } from "./program"
import type { LearningSession } from "./sessions"

export interface CatalogCourseEntry {
  key: string
  sessionId: string
  programId: string
  programTitle: string
  courseId: string
  title: string
  department: string
  level: string
  moduleCount: number
  lessonCount: number
  status: CourseStatus
  statusLabel: string
  openHref: string | null
}

export interface DepartmentGroup {
  department: string
  courses: CatalogCourseEntry[]
}

export function catalogStatusLabel(status: CourseStatus | undefined): string {
  if (status === "ready") return "Ready"
  if (status === "writing") return "Writing"
  if (status === "thin") return "Thin — needs more depth"
  return "Not written yet"
}

export function buildCatalog(sessions: LearningSession[]): DepartmentGroup[] {
  const groups = new Map<string, DepartmentGroup>()
  for (const session of sessions) {
    if (!session.program) continue
    const program = ensureProgramDepartments(session.program)
    const order = program.order.length
      ? [
          ...program.order
            .map((id) => program.courses.find((course) => course.id === id))
            .filter(Boolean),
          ...program.courses.filter((course) => !program.order.includes(course.id)),
        ]
      : program.courses
    for (const course of order) {
      if (!course) continue
      const status: CourseStatus = course.status ?? "not_written"
      const lessonCount = course.lessons?.length ?? 0
      const department = (course.department || inferDepartment(program.goal.subject, course.title)).trim()
      const entry: CatalogCourseEntry = {
        key: `${session.id}:${course.id}`,
        sessionId: session.id,
        programId: program.id,
        programTitle: program.goal.subject || session.title,
        courseId: course.id,
        title: course.title,
        department,
        level: course.level,
        moduleCount: course.modules.length,
        lessonCount,
        status,
        statusLabel: catalogStatusLabel(status),
        openHref:
          status === "ready" && lessonCount > 0
            ? `/?session=${encodeURIComponent(session.id)}&course=${encodeURIComponent(course.id)}`
            : null,
      }
      const key = department.toLowerCase()
      const group = groups.get(key) ?? { department, courses: [] }
      group.courses.push(entry)
      groups.set(key, group)
    }
  }
  return Array.from(groups.values()).sort((a, b) => a.department.localeCompare(b.department))
}
