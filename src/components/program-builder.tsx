"use client"

import React, { useCallback, useEffect, useRef, useState } from "react"
import { loadAIConfig, loadLearnerProfile } from "@/lib/ai/client-config"
import {
  buildLessonTurn,
  courseLessonNodes,
  courseStatusLabel,
  writeCourseWith,
} from "@/lib/course"
import {
  DEFAULT_PACE,
  PROGRAM_STAGE_COPY,
  PROGRAM_STAGE_LABELS,
  PROGRAM_STAGE_ORDER,
  addOptionalCourse,
  applyPlacementResult,
  dropOptionalCourse,
  emptyProgramGoal,
  makeCourseId,
  newProgramId,
  normalizeCourse,
  normalizePlacementQuestions,
  normalizeProgram,
  normalizeProgramGoal,
  normalizeResearch,
  parseJsonObject,
  placementSummary,
  programTitle,
  programToNodes,
  resolvePrerequisites,
  setCourseObjective,
  setPace,
  setTargetLevel,
  updateCourse,
  type PlacementQuestion,
  type ProgramCourse,
  type ProgramGoal,
  type ProgramPlan,
  type ProgramResearchArea,
  type ProgramStageKey,
} from "@/lib/program"
import { getSession, newSessionId, saveSession, type LearningSession } from "@/lib/sessions"

interface ProgramBuilderProps {
  initialGoal: string
  sessionId?: string | null
  onClose: () => void
  onStarted: (sessionId: string) => void
}

const TARGET_OPTIONS = ["beginner", "intermediate", "advanced", "professional"]

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function fallbackQuestions(goal: ProgramGoal, course?: ProgramCourse): PlacementQuestion[] {
  const subject = goal.subject || "this subject"
  const basics = course?.modules?.[0] || `the basics of ${subject}`
  return [
    {
      id: "q1",
      question: `How confident are you with ${basics}?`,
      options: ["I am new to it", "I know a little", "I know it well"],
      answer: 2,
    },
    {
      id: "q2",
      question: `Have you used ${subject} ideas before?`,
      options: ["Never", "Once or twice", "Often"],
      answer: 2,
    },
    {
      id: "q3",
      question: "Can you explain a basic idea in your own words?",
      options: ["Not yet", "With help", "Yes, easily"],
      answer: 2,
    },
  ]
}

function CourseCard({
  course,
  index,
  busy,
  targetLevel,
  onObjective,
  onDepth,
  onRegenerate,
  onDrop,
  onWrite,
  writing,
}: {
  course: ProgramCourse
  index: number
  busy: boolean
  targetLevel: string
  onObjective: (courseId: string, value: string) => void
  onDepth: (courseId: string) => void
  onRegenerate: (courseId: string) => void
  onDrop: (courseId: string) => void
  onWrite: (courseId: string) => void
  writing: boolean
}) {
  const [objectiveOpen, setObjectiveOpen] = useState(Boolean(course.objective))
  const [objective, setObjective] = useState(course.objective ?? "")
  useEffect(() => {
    setObjective(course.objective ?? "")
    setObjectiveOpen(Boolean(course.objective))
  }, [course.id, course.objective])
  return (
    <li className="rounded-[16px] border border-line bg-night-2 px-4 py-4" data-testid={`program-course-${course.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[12px] uppercase tracking-wide text-stone">
            Course {index + 1} · {course.level}
            {course.optional ? " · optional" : ""}
          </p>
          <h3 className="mt-0.5 text-[17px] font-medium leading-snug text-cream">{course.title}</h3>
        </div>
        {course.optional && (
          <button type="button" className="btn-ghost px-3 text-[12px] hover:text-[#e08a7a]" disabled={busy} onClick={() => onDrop(course.id)}>
            Drop course
          </button>
        )}
      </div>
      <p className="mt-1.5 text-[14px] leading-snug text-stone">{course.scope}</p>
      {course.prerequisites.length > 0 && (
        <p className="mt-1.5 text-[12px] text-stone">Needs first: {course.prerequisites.join(", ")}</p>
      )}
      {course.objective && <p className="mt-1.5 text-[13px] text-cream">Your objective: {course.objective}</p>}
      <div className="mt-3">
        <p className="text-[12px] uppercase tracking-wide text-stone">
          {course.status === "ready" ? "Lessons written" : "Modules · lessons not yet written"}
        </p>
        <ul className="mt-1 flex flex-wrap gap-1.5">
          {(course.status === "ready" && course.lessons?.length ? course.lessons.map((l) => l.title) : course.modules).map((module, i) => (
            <li key={`${module}-${i}`} className="rounded-full border border-line px-2.5 py-1 text-[12px] text-cream/80">
              {module}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[12px] text-stone">{courseStatusLabel(course)}</p>
      </div>
      {course.status === "thin" && course.qa && course.qa.issues.length > 0 && (
        <div role="alert" className="mt-3 rounded-[12px] border border-[#e08a7a]/50 px-3 py-2 text-[13px] text-[#e08a7a]" data-testid={`course-qa-${course.id}`}>
          <p className="font-medium">This course did not pass the course check. It is not handed to you yet.</p>
          <ul className="mt-1 list-disc pl-5">
            {course.qa.issues.map((issue, i) => <li key={i}>{issue.message}</li>)}
          </ul>
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="btn-primary min-h-[36px] px-3 text-[12px]"
          disabled={busy || writing}
          onClick={() => onWrite(course.id)}
        >
          {writing
            ? "Writing…"
            : course.status === "thin"
              ? "Ask for more depth"
              : course.status === "ready"
                ? "Write this course again"
                : "Write this course"}
        </button>
        <button type="button" className="btn-secondary min-h-[36px] px-3 text-[12px]" disabled={busy} onClick={() => onDepth(course.id)}>
          More depth
        </button>
        <button type="button" className="btn-secondary min-h-[36px] px-3 text-[12px]" disabled={busy} onClick={() => onRegenerate(course.id)}>
          Regenerate this course
        </button>
        <button type="button" className="btn-ghost min-h-[36px] px-3 text-[12px]" disabled={busy} onClick={() => setObjectiveOpen((v) => !v)}>
          {course.objective ? "Edit my objective" : "Add my objective"}
        </button>
      </div>
      {objectiveOpen && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            aria-label={`Your objective for ${course.title}`}
            className="min-w-0 flex-1 rounded-[12px] border border-line bg-night px-3 py-2 text-[13px] text-cream"
            placeholder={`What do you want from this course? (target: ${targetLevel})`}
            value={objective}
            onChange={(e) => setObjective(e.target.value)}
          />
          <button
            type="button"
            className="btn-primary min-h-[36px] px-3 text-[12px]"
            disabled={busy}
            onClick={() => onObjective(course.id, objective)}
          >
            Save objective
          </button>
        </div>
      )}
    </li>
  )
}

export function ProgramBuilder({ initialGoal, sessionId, onClose, onStarted }: ProgramBuilderProps) {
  const [goalText, setGoalText] = useState(initialGoal)
  const [program, setProgram] = useState<ProgramPlan | null>(null)
  const programRef = useRef<ProgramPlan | null>(null)
  const sessionRef = useRef<string | null>(sessionId ?? null)
  const startedRef = useRef(false)
  const [goal, setGoal] = useState<ProgramGoal | null>(null)
  const [research, setResearch] = useState<ProgramResearchArea[]>([])
  const [formingCourses, setFormingCourses] = useState<ProgramCourse[]>([])
  const [stage, setStage] = useState<ProgramStageKey | null>(null)
  const [doneStages, setDoneStages] = useState<ProgramStageKey[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [questions, setQuestions] = useState<string[]>([])
  const [answerText, setAnswerText] = useState("")
  const [round, setRound] = useState(0)
  const [placementAnswers, setPlacementAnswers] = useState<number[]>([])
  const [addTitle, setAddTitle] = useState("")
  const [addScope, setAddScope] = useState("")
  const [courseLine, setCourseLine] = useState<string | null>(null)
  const [writingCourse, setWritingCourse] = useState<string | null>(null)
  const writingRef = useRef<Set<string>>(new Set())
  const pendingGoalRef = useRef<{ text: string; answers: string; round: number }>({ text: "", answers: "", round: 0 })

  const persist = useCallback((next: ProgramPlan): ProgramPlan => {
    const stamped = { ...next, updatedAt: Date.now() }
    programRef.current = stamped
    setProgram(stamped)
    const id = sessionRef.current || newSessionId()
    sessionRef.current = id
    const existing = getSession(id)
    const now = Date.now()
    const title = programTitle(stamped, existing?.title || goalText.trim() || "My program")
    const session: LearningSession = existing
      ? { ...existing, title, program: stamped, updatedAt: now, customTitle: true }
      : {
          id,
          title,
          createdAt: now,
          updatedAt: now,
          messages: [],
          nodes: programToNodes(stamped),
          evidence: [],
          task: null,
          cards: [],
          mastered: false,
          resumeDone: false,
          returnDueAt: null,
          flow: null,
          sources: [],
          masteredAt: null,
          defenses: [],
          milestone: null,
          teachBack: null,
          customTitle: true,
          program: stamped,
        }
    saveSession(session)
    return stamped
  }, [goalText])

  // Load a saved program opened from My Learning.
  useEffect(() => {
    if (sessionId) {
      const saved = getSession(sessionId)
      const loaded = saved?.program ? normalizeProgram(saved.program) : null
      if (loaded) {
        programRef.current = loaded
        setProgram(loaded)
        setGoal(loaded.goal)
        setResearch(loaded.research)
        setGoalText(loaded.goal.subject)
        setDoneStages([...PROGRAM_STAGE_ORDER])
        return
      }
    }
    if (initialGoal.trim() && !startedRef.current) {
      startedRef.current = true
      void runPipeline(initialGoal.trim(), "", 0)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId])

  async function callStage(stageKey: string, extra: Record<string, unknown> = {}) {
    const res = await fetch("/api/advisor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        programStage: stageKey,
        goalRequest: pendingGoalRef.current.text || goalText,
        answers: pendingGoalRef.current.answers,
        goal: programRef.current?.goal ?? goal,
        research: programRef.current?.research ?? research,
        courses: programRef.current?.courses ?? formingCourses,
        aiConfig: loadAIConfig(),
        profile: loadLearnerProfile(),
        ...extra,
      }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || data?.error) throw new Error(data?.error || "The planner could not be reached.")
    const content: string = data?.choices?.[0]?.message?.content ?? ""
    return { parsed: parseJsonObject(content), content }
  }

  async function runPipeline(text: string, answers: string, startRound: number) {
    if (busy) return
    pendingGoalRef.current = { text, answers, round: startRound }
    setBusy(true)
    setError(null)
    setQuestions([])
    setAnswerText("")
    setRound(startRound)
    try {
      // Stage 1: goal. Ask at most 2 questions if the goal is fuzzy.
      setStage("goal")
      setDoneStages([])
      const goalRes = await callStage("goal")
      const parsedGoal = goalRes.parsed ?? {}
      const nextGoal = normalizeProgramGoal(parsedGoal, text)
      const asked = Array.isArray(parsedGoal.questions)
        ? parsedGoal.questions.map((q: any) => String(q).trim()).filter(Boolean).slice(0, 2)
        : []
      const fuzzy = parsedGoal.fuzzy === true && asked.length > 0
      setGoal(nextGoal)
      if (fuzzy && startRound < 2 && !answers) {
        setQuestions(asked)
        setBusy(false)
        setStage("goal")
        return
      }
      setDoneStages(["goal"])

      // Stage 2: research.
      setStage("research")
      const researchRes = await callStage("research", { goal: nextGoal })
      const areas = normalizeResearch(researchRes.parsed?.areas ?? researchRes.parsed?.research)
      setResearch(areas)
      setDoneStages(["goal", "research"])

      // Stage 3: outline, with courses landing one by one on screen.
      setStage("outline")
      const outlineRes = await callStage("outline", { goal: nextGoal, research: areas })
      const rawCourses = Array.isArray(outlineRes.parsed?.courses) ? outlineRes.parsed.courses : []
      const courses: ProgramCourse[] = []
      for (const raw of rawCourses.slice(0, 12)) {
        const course = normalizeCourse(raw, courses.length)
        if (!course) continue
        if (courses.some((c) => c.id === course.id)) course.id = makeCourseId(courses.length)
        course.prerequisites = course.prerequisites.filter((id) => id !== course.id)
        courses.push(course)
      }
      if (courses.length === 0) throw new Error("The planner did not return courses. Try again.")
      setFormingCourses([])
      for (const course of courses) {
        await delay(110)
        setFormingCourses((prev) => [...prev, course])
      }
      const now = Date.now()
      const draft: ProgramPlan = {
        id: newProgramId(),
        goal: nextGoal,
        research: areas,
        courses,
        order: courses.map((c) => c.id),
        rejected: [],
        placement: { questions: [], result: null },
        pace: DEFAULT_PACE,
        createdAt: now,
        updatedAt: now,
      }
      persist(draft)
      setDoneStages(["goal", "research", "outline"])

      // Stage 4: prerequisites. The app rejects any course before its prerequisite.
      setStage("prerequisites")
      const prereqRes = await callStage("prerequisites", {
        goal: nextGoal,
        research: areas,
        courses: courses.map((c) => ({ id: c.id, title: c.title, prerequisites: c.prerequisites })),
      })
      const requirements = prereqRes.parsed?.prerequisites
      let withPrereqs = courses
      if (Array.isArray(requirements)) {
        withPrereqs = courses.map((course) => {
          const entry = requirements.find((r: any) => r && r.courseId === course.id)
          if (!entry || !Array.isArray(entry.requires)) return course
          const ids = entry.requires
            .map((x: any) => String(x).trim())
            .filter((id: string) => id && id !== course.id && courses.some((c) => c.id === id))
          return { ...course, prerequisites: ids }
        })
      }
      const resolved = resolvePrerequisites(withPrereqs)
      let next: ProgramPlan = {
        ...draft,
        courses: resolved.accepted,
        order: resolved.order,
        rejected: resolved.rejected,
      }
      persist(next)
      setDoneStages(["goal", "research", "outline", "prerequisites"])

      // Stage 5: placement check on the first course basics.
      setStage("placement")
      const placementRes = await callStage("placement", { goal: nextGoal, courses: next.courses.slice(0, 1) })
      let placementQuestions = normalizePlacementQuestions(placementRes.parsed?.questions)
      if (placementQuestions.length === 0) placementQuestions = fallbackQuestions(nextGoal, next.courses[0])
      next = { ...next, placement: { questions: placementQuestions, result: null } }
      persist(next)
      setDoneStages([...PROGRAM_STAGE_ORDER])
      setStage(null)
      setBusy(false)
    } catch (err: any) {
      setError(err?.message || "Something went wrong while building the plan.")
      setStage(null)
      setBusy(false)
    }
  }

  const submitAnswers = () => {
    const value = answerText.trim()
    if (!value) return
    const prev = pendingGoalRef.current
    const combined = [prev.answers, value].filter(Boolean).join("\n")
    void runPipeline(prev.text, combined, prev.round + 1)
  }

  async function editOneCourse(courseId: string, action: "more_depth" | "regenerate") {
    const current = programRef.current
    if (!current || busy) return
    setBusy(true)
    setError(null)
    setStage("outline")
    try {
      const course = current.courses.find((c) => c.id === courseId)
      const res = await callStage("course", {
        goal: current.goal,
        research: current.research,
        courses: current.courses,
        courseId,
        courseAction: action,
      })
      const rawCourse = res.parsed?.course ?? res.parsed
      const updated = normalizeCourse(rawCourse, current.courses.indexOf(course!))
      if (!updated || !course) throw new Error("The planner could not rebuild that course. Try again.")
      updated.id = course.id
      updated.optional = course.optional
      if (course.objective) updated.objective = course.objective
      if (action === "more_depth")       updated.title = course.title
      // New modules mean new lessons: the course must be written again.
      updated.lessons = []
      updated.status = "not_written"
      updated.qa = undefined
      const next = updateCourse(current, courseId, updated)
      persist(next)
    } catch (err: any) {
      setError(err?.message || "Could not update that course.")
    } finally {
      setStage(null)
      setBusy(false)
    }
  }

  async function writeCourse(courseId: string) {
    const current = programRef.current
    if (!current || writingRef.current.has(courseId)) return null
    writingRef.current.add(courseId)
    setWritingCourse(courseId)
    setError(null)
    setCourseLine("Writing " + (current.courses.find((c) => c.id === courseId)?.title ?? "course") + "…")
    try {
      const result = await writeCourseWith({
        program: current,
        courseId,
        getProgram: () => programRef.current ?? current,
        onProgress: (line) => setCourseLine(line),
        onProgram: (next) => {
          persist(next)
        },
      })
      if (!result.ok) {
        setError(null)
      }
      return result
    } catch (err: any) {
      setError(err?.message || "Could not write that course.")
      return null
    } finally {
      writingRef.current.delete(courseId)
      setWritingCourse(null)
      setCourseLine(null)
    }
  }

  async function handleStart() {
    if (busy || writingRef.current.size > 0) return
    const current = programRef.current
    if (!current) return
    setBusy(true)
    setError(null)
    try {
      const startId = current.placement.result?.startCourseId ?? current.courses[0]?.id
      if (!startId) return
      let readyProgram = current
      const before = current.courses.find((c) => c.id === startId)
      if (!before || before.status !== "ready" || !(before.lessons?.length)) {
        const result = await writeCourse(startId)
        if (!result?.ok) {
          // The course stayed thin and its issues are shown on the card.
          return
        }
        readyProgram = programRef.current ?? result.program
      }
      const readyCourse = readyProgram.courses.find((c) => c.id === startId)
      if (!readyCourse || !(readyCourse.lessons?.length)) return
      readyProgram = { ...readyProgram, activeCourseId: readyCourse.id }
      persist(readyProgram)
      const id = sessionRef.current || newSessionId()
      const existing = getSession(id)
      const now = Date.now()
      const firstTurn = buildLessonTurn(readyProgram, readyCourse, 0)
      const nodes = courseLessonNodes(readyCourse, 0)
      const session: LearningSession = existing
        ? {
            ...existing,
            title: programTitle(readyProgram, existing.title),
            program: readyProgram,
            messages: [firstTurn],
            nodes,
            evidence: [],
            task: null,
            cards: [],
            mastered: false,
            resumeDone: true,
            returnDueAt: null,
            flow: null,
            milestone: null,
            teachBack: null,
            customTitle: true,
            updatedAt: now,
          }
        : {
            id,
            title: programTitle(readyProgram, "My program"),
            createdAt: now,
            updatedAt: now,
            messages: [firstTurn],
            nodes,
            evidence: [],
            task: null,
            cards: [],
            mastered: false,
            resumeDone: true,
            returnDueAt: null,
            flow: null,
            sources: [],
            masteredAt: null,
            defenses: [],
            milestone: null,
            teachBack: null,
            customTitle: true,
            program: readyProgram,
          }
      saveSession(session)
      onStarted(id)
    } finally {
      setBusy(false)
    }
  }

  const stageLine = stage ? PROGRAM_STAGE_COPY[stage] : null
  const statusLine = courseLine ?? stageLine
  const orderedCourses = program
    ? [...program.courses].sort((a, b) => {
        const ai = program.order.indexOf(a.id)
        const bi = program.order.indexOf(b.id)
        return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi)
      })
    : []
  const reviewReady = Boolean(program) && !busy && !stageLine && questions.length === 0

  return (
    <div className="panel min-h-[560px] px-5 py-5 sm:px-7 sm:py-6" data-testid="program-builder">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[12px] uppercase tracking-wide text-stone">Program builder</p>
          <h2 className="mt-1 text-[22px] font-medium text-cream">
            {program ? programTitle(program, "Your program") : "Build a full program"}
          </h2>
          <p className="mt-1 text-[14px] text-stone">
            Watch the plan form stage by stage. Nothing is taught until you press Start now.
          </p>
        </div>
        <button type="button" className="btn-ghost px-3 text-[13px]" onClick={onClose}>
          Back to Learn
        </button>
      </div>

      {(busy || statusLine || !program) && (
        <div className="mt-4 rounded-[14px] border border-line bg-night-2 px-4 py-3" role="status" aria-live="polite" data-testid="program-stage-line">
          <p className="text-[14px] font-medium text-cream">{statusLine ?? (program ? "Plan ready." : "Starting your plan…")}</p>
          <ol className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px]">
            {PROGRAM_STAGE_ORDER.map((key) => (
              <li key={key} className={doneStages.includes(key) ? "text-cream" : stage === key ? "text-cream" : "text-stone"}>
                {doneStages.includes(key) ? "✓ " : stage === key ? "→ " : "○ "}
                {PROGRAM_STAGE_LABELS[key]}
              </li>
            ))}
          </ol>
        </div>
      )}

      {!program && !busy && questions.length === 0 && (
        <div className="mt-4">
          <label className="block text-[13px] text-stone" htmlFor="program-goal">
            What do you want to learn?
          </label>
          <textarea
            id="program-goal"
            className="mt-1 w-full rounded-[14px] border border-line bg-night px-3 py-2 text-[14px] text-cream"
            rows={3}
            placeholder="e.g. learn electrical engineering from absolute beginner to advanced professional level"
            value={goalText}
            onChange={(e) => setGoalText(e.target.value)}
          />
          <button
            type="button"
            className="btn-primary mt-2 px-5"
            disabled={!goalText.trim()}
            onClick={() => void runPipeline(goalText.trim(), "", 0)}
          >
            Build my program
          </button>
        </div>
      )}

      {goal && (
        <div className="mt-4 rounded-[16px] border border-line bg-night-2 px-4 py-3" data-testid="program-goal-block">
          <p className="text-[12px] uppercase tracking-wide text-stone">What I understood</p>
          <dl className="mt-2 grid gap-1 text-[14px] sm:grid-cols-2">
            <div><dt className="inline text-stone">Subject: </dt><dd className="inline text-cream">{goal.subject}</dd></div>
            <div><dt className="inline text-stone">Start: </dt><dd className="inline text-cream">{goal.startLevel}</dd></div>
            <div><dt className="inline text-stone">Target: </dt><dd className="inline text-cream">{goal.targetLevel}</dd></div>
            <div><dt className="inline text-stone">Why: </dt><dd className="inline text-cream">{goal.why || "not stated"}</dd></div>
            <div><dt className="inline text-stone">Time: </dt><dd className="inline text-cream">{goal.time || "not stated"}</dd></div>
          </dl>
        </div>
      )}

      {questions.length > 0 && (
        <div className="mt-4 rounded-[16px] border border-cream/40 bg-night-2 px-4 py-4" data-testid="program-questions">
          <p className="text-[13px] font-medium text-cream">A quick check before I build the plan:</p>
          <ul className="mt-1 list-disc pl-5 text-[14px] text-cream">
            {questions.map((q, i) => <li key={i}>{q}</li>)}
          </ul>
          <textarea
            aria-label="Your answers"
            className="mt-2 w-full rounded-[14px] border border-line bg-night px-3 py-2 text-[14px] text-cream"
            rows={2}
            placeholder="Your answers"
            value={answerText}
            onChange={(e) => setAnswerText(e.target.value)}
          />
          <button type="button" className="btn-primary mt-2 px-5" disabled={!answerText.trim()} onClick={submitAnswers}>
            Continue
          </button>
        </div>
      )}

      {research.length > 0 && (
        <div className="mt-4" data-testid="program-research">
          <p className="text-[12px] uppercase tracking-wide text-stone">Subjects a real program covers</p>
          <ul className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
            {research.map((area, i) => (
              <li key={`${area.area}-${i}`} className="rounded-[12px] border border-line px-3 py-2 text-[13px]">
                <span className="font-medium text-cream">{area.area}</span>
                {area.standards.length > 0 && <span className="block text-[12px] text-stone">{area.standards.join(" · ")}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {!program && formingCourses.length > 0 && (
        <div className="mt-4">
          <p className="text-[12px] uppercase tracking-wide text-stone">Courses landing</p>
          <ul className="mt-2 space-y-2" data-testid="program-forming">
            {formingCourses.map((course, index) => (
              <li key={course.id} className="rounded-[14px] border border-line bg-night-2 px-4 py-3">
                <p className="text-[12px] uppercase tracking-wide text-stone">Course {index + 1} · {course.level}</p>
                <p className="text-[16px] font-medium text-cream">{course.title}</p>
                <p className="text-[13px] text-stone">{course.scope}</p>
                <p className="mt-1 text-[12px] text-stone">Modules (not yet written): {course.modules.join(" · ")}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && (
        <div className="mt-4 rounded-[14px] border border-[#e08a7a]/50 px-4 py-3 text-[13px] text-[#e08a7a]" role="alert">
          {error}
          <button type="button" className="btn-secondary ml-3 min-h-[32px] px-3 text-[12px]" onClick={() => void runPipeline(goalText.trim(), pendingGoalRef.current.answers, pendingGoalRef.current.round)}>
            Try again
          </button>
        </div>
      )}

      {program && reviewReady && (
        <div className="mt-5" data-testid="program-review">
          <div className="flex flex-wrap items-end gap-3 rounded-[16px] border border-line bg-night-2 px-4 py-3">
            <label className="text-[13px] text-stone">
              Target level
              <select
                aria-label="Target level"
                className="ml-2 rounded-[10px] border border-line bg-night px-2 py-1.5 text-[13px] text-cream"
                value={program.goal.targetLevel}
                onChange={(e) => persist(setTargetLevel(programRef.current ?? program, e.target.value))}
              >
                {[...new Set([program.goal.targetLevel, ...TARGET_OPTIONS])].map((level) => (
                  <option key={level} value={level}>{level}</option>
                ))}
              </select>
            </label>
            <label className="text-[13px] text-stone">
              Pace
              <select
                aria-label="Lessons per week"
                className="ml-2 rounded-[10px] border border-line bg-night px-2 py-1.5 text-[13px] text-cream"
                value={program.pace}
                onChange={(e) => persist(setPace(programRef.current ?? program, Number(e.target.value)))}
              >
                {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <option key={n} value={n}>{n} {n === 1 ? "lesson" : "lessons"} a week</option>
                ))}
              </select>
            </label>
            <button type="button" className="btn-primary ml-auto px-5" onClick={() => void handleStart()} disabled={busy || Boolean(writingCourse)} data-testid="program-start">
              Start now
            </button>
          </div>

          {program.rejected.length > 0 && (
            <div className="mt-3 rounded-[14px] border border-line px-4 py-2 text-[13px] text-stone" data-testid="program-rejected">
              Re-checked the order and removed {program.rejected.length} course{program.rejected.length === 1 ? "" : "s"} that came before a prerequisite:
              <ul className="mt-1 list-disc pl-5">
                {program.rejected.map((r) => <li key={r.courseId}>{r.title} — {r.reason}</li>)}
              </ul>
            </div>
          )}

          <ul className="mt-4 space-y-3" data-testid="program-courses">
            {orderedCourses.map((course, index) => (
              <CourseCard
                key={course.id}
                course={course}
                index={index}
                busy={busy}
                targetLevel={program.goal.targetLevel}
                onObjective={(id, value) => persist(setCourseObjective(programRef.current ?? program, id, value))}
                onDepth={(id) => void editOneCourse(id, "more_depth")}
                onRegenerate={(id) => void editOneCourse(id, "regenerate")}
                onDrop={(id) => persist(dropOptionalCourse(programRef.current ?? program, id))}
                onWrite={(id) => void writeCourse(id)}
                writing={writingCourse === course.id}
              />
            ))}
          </ul>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <input
              aria-label="Optional course title"
              className="min-w-[180px] flex-1 rounded-[12px] border border-line bg-night px-3 py-2 text-[13px] text-cream"
              placeholder="Add an optional course (title)"
              value={addTitle}
              onChange={(e) => setAddTitle(e.target.value)}
            />
            <input
              aria-label="Optional course scope"
              className="min-w-[180px] flex-1 rounded-[12px] border border-line bg-night px-2.5 py-2 text-[13px] text-cream"
              placeholder="One-line scope (optional)"
              value={addScope}
              onChange={(e) => setAddScope(e.target.value)}
            />
            <button
              type="button"
              className="btn-secondary min-h-[38px] px-4 text-[13px]"
              disabled={!addTitle.trim() || busy}
              onClick={() => {
                const next = addOptionalCourse(programRef.current ?? program, addTitle, addScope)
                persist(next)
                setAddTitle("")
                setAddScope("")
              }}
            >
              Add optional course
            </button>
          </div>

          <div className="mt-5 rounded-[16px] border border-line bg-night-2 px-4 py-4" data-testid="program-placement">
            <p className="text-[12px] uppercase tracking-wide text-stone">Placement check · first course basics</p>
            {program.placement.questions.length === 0 ? (
              <p className="mt-1 text-[14px] text-stone">No placement questions were written. Start now begins at the first course.</p>
            ) : program.placement.result ? (
              <div className="mt-1">
                <p className="text-[14px] text-cream">{placementSummary(program.placement.result)}</p>
                <p className="mt-1 text-[13px] text-stone">
                  Start now opens: {orderedCourses.find((c) => c.id === program.placement.result?.startCourseId)?.title ?? orderedCourses[0]?.title}
                </p>
              </div>
            ) : (
              <div className="mt-2 space-y-3">
                {program.placement.questions.map((q, qi) => (
                  <fieldset key={q.id || qi}>
                    <legend className="text-[14px] text-cream">{qi + 1}. {q.question}</legend>
                    <div className="mt-1 flex flex-wrap gap-2">
                      {q.options.map((option, oi) => (
                        <label key={oi} className="flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-[13px] text-cream">
                          <input
                            type="radio"
                            name={`placement-${qi}`}
                            checked={placementAnswers[qi] === oi}
                            onChange={() => {
                              const next = [...placementAnswers]
                              next[qi] = oi
                              setPlacementAnswers(next)
                            }}
                          />
                          {option}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}
                <button
                  type="button"
                  className="btn-secondary min-h-[38px] px-4 text-[13px]"
                  disabled={placementAnswers.filter((a) => typeof a === "number").length < program.placement.questions.length}
                  onClick={() => {
                    const next = applyPlacementResult(programRef.current ?? program, placementAnswers)
                    persist(next)
                  }}
                >
                  Check placement
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
