"use client"

import React, { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { loadAIConfig, loadLearnerProfile } from "@/lib/ai/client-config"
import { MODEL_REFUSED_MESSAGE, isModelRefusal } from "@/lib/ai/models"
import { RichText } from "@/components/markdown"
import { TodayCard } from "@/components/today-card"
import { StruggleCard } from "@/components/struggle-card"
import { OfficeHoursReviewCard } from "@/components/office-hours-review"
import {
  acknowledgeOfficeHoursOccurrence,
  loadOfficeHours,
} from "@/lib/office-hours"
import { buildOfficeHoursReview, type OfficeHoursReview } from "@/lib/advisor"
import { MasteryPathList, MasteryPathPanel, NODE_BAR_COLORS } from "@/components/mastery-path"
import { ResultCard } from "@/components/result-card"
import { LessonDiagramView } from "@/components/lesson-diagram"
import { LessonPathHeader } from "@/components/lesson-path"
import { QuickCheckCard } from "@/components/quick-check"
import { splitTeacherReply } from "@/lib/learning-meta"
import { askBackCount, isFreeFormAsk, isVagueAnswer, nextAskBackAction } from "@/lib/chat-asks"
import { buildTopicMemory } from "@/lib/memory"
import {
  imageMessageContent,
  isImageFile,
  readImageFile,
  type ChatImage,
} from "@/lib/images"
import {
  latestCheckTask,
  nextLessonNodeIndex,
  nextStuckAction,
  quickCheckPending,
  reteachCount,
  splitNodeInState,
} from "@/lib/lesson"
import {
  SLOW_AFTER_MS,
  STAGE_LINES,
  WAITING_LINES,
  readStreamLines,
  visibleStreamText,
} from "@/lib/stream"
import {
  buildPathFirstTurn,
  canStartPath,
  dropPathNode,
  extractPathPlanFromRaw,
  movePathNode,
  planTitle,
  renamePathNode,
} from "@/lib/path-builder"
import { browserHasVoice, toSpeechText } from "@/lib/speech"
import {
  addTeachBackQuestion,
  answerTeachBackQuestion,
  applyMilestoneOutcome,
  applyTeachBackVerdict,
  canTeachBackNode,
  currentMilestoneTask,
  currentTeachBackQuestion,
  finishTeachBackState,
  milestoneAvailable,
  normalizeMilestoneTasks,
  recordMilestoneAnswer,
  recordMilestoneDefense,
  startMilestoneState,
  startTeachBackState,
  teachBackNeedsMoreQuestions,
} from "@/lib/milestone"
import {
  CONFIDENCES,
  appendEvidence,
  attachEvidenceResult,
  buildCheckSubmission,
  buildMasteryPayload,
  carriedDoneFlag,
  currentCheckNodeIndex,
  deriveState,
  emptyLessonState,
  getCheckProgress,
  getNextMoveOptions,
  isResultWord,
  masteredCount,
  mergeMeta,
  shakyCount,
  type Confidence,
  type EvidenceRecord,
  type LessonState,
  type MasteryNode,
  type NextMoveId,
  type PathPlan,
} from "@/lib/mastery"
import {
  buildReturnPrompt,
  buildRevisionPrompt,
  isReturnDue,
  makeReturnFlow,
  makeRevisionFlow,
  nextReturnDueAt,
} from "@/lib/revision"
import {
  MAX_SOURCES,
  addSourceToList,
  buildSourcesPayload,
  makeSourceDoc,
  removeSourceFromList,
  sourceFileKind,
  type SourceDoc,
} from "@/lib/sources"
import { ProgramBuilder } from "@/components/program-builder"
import { ProgramCoursesPanel } from "@/components/program-courses-panel"
import {
  buildLessonTurn,
  courseLessonNodes,
  findCourse,
  nextCourseId,
  prefetchTargets,
  writeCourseWith,
} from "@/lib/course"
import type { ProgramPlan } from "@/lib/program"
import {
  getSession,
  loadSessions,
  makeSessionTitle,
  newSessionId,
  saveSession,
  type ChatTurn,
  type DefenseRecord,
  type LearningFlow,
  type LearningSession,
  type MilestoneState,
  type TeachBackState,
} from "@/lib/sessions"

const SUGGESTIONS = [
  "Teach me how to make a monthly budget",
  "Explain how credit scores work",
  "Help me prepare for a job interview",
  "How do I spot an online scam?",
]

const STARTER_GOALS = ["budgeting basics", "read a payslip", "prepare for an interview"]

const QUICK_ACTIONS = [
  { label: "Quiz me", prompt: "Quiz me on what we have covered so far. Ask one question at a time." },
  { label: "Example", prompt: "Give me a concrete everyday example of the last idea." },
  { label: "Simpler", prompt: "Explain the last idea again in simpler words." },
  { label: "Summary", prompt: "Summarize what I have learned so far in a few short bullets." },
]

interface CheckResultPayload {
  nodeIndex: number
  answer: string
  reasoning: string
  confidence: Confidence
}

interface RevisionCasePayload {
  nodeIndex: number
  nodeTitle: string
  explanation: string
  kind: "return" | "revision"
}

interface MilestoneNodePayload {
  index: number
  title: string
}

interface MilestoneDefensePayload {
  topicTitle: string
  nodes: MilestoneNodePayload[]
  tasks: { nodeTitle: string; task: string; answer: string }[]
  defense: string
}

interface TeachBackStartPayload {
  nodeIndex: number
  nodeTitle: string
}

interface TeachBackAnswerPayload {
  nodeIndex: number
  nodeTitle: string
  questionNumber: number
  question: string
  answer: string
  more: boolean
}

interface LastMistakePayload {
  nodeIndex: number
  nodeTitle: string
  result: string
  answer: string
  reasoning: string
}

interface StuckPayload {
  nodeIndex: number
  nodeTitle: string
  round: number
}

interface SplitNodePayload {
  nodeIndex: number
  nodeTitle: string
}

interface RequestOptions {
  resume?: boolean
  checkResult?: CheckResultPayload
  nextMove?: NextMoveId
  stuck?: StuckPayload
  splitNode?: SplitNodePayload
  lastMistake?: LastMistakePayload
  checkStage?: { stage: "answer" | "reasoning"; nodeIndex: number }
  // The stage line shown once text starts arriving (e.g. writing vs checking).
  streamStage?: string
  // Lesson-only fields the app adds to the saved turn meta.
  injectMeta?: { reteach?: { nodeIndex: number; round: number } }
  preserveNodes?: boolean
  aside?: boolean
  simplify?: boolean
  imageWork?: boolean
  askBack?: {
    nodeIndex: number
    stage: "answer" | "reasoning"
    count: number
    smallerStep: boolean
  }
  revisionCase?: RevisionCasePayload
  milestonePrep?: { nodes: MilestoneNodePayload[] }
  milestoneDefense?: MilestoneDefensePayload
  teachBackStart?: TeachBackStartPayload
  teachBackAnswer?: TeachBackAnswerPayload
}

const RESULT_LINE =
  /^\s*(?:\*\*)?Result:\s*(?:Solid|Nearly there|Not yet|Not sure|A mix-up)(?:\*\*)?\s*[\r\n]*/i

function stripResultHeadline(text: string): string {
  return text.replace(RESULT_LINE, "").trim()
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length
}

export function LearningChat() {
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [turns, setTurns] = useState<ChatTurn[]>([])
  const [lessonState, setLessonState] = useState<LessonState>(() => emptyLessonState())
  const [evidence, setEvidence] = useState<EvidenceRecord[]>([])
  const [input, setInput] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [stageLine, setStageLine] = useState<string>(STAGE_LINES.readingAnswer)
  const [streamText, setStreamText] = useState("")
  const [slowWaiting, setSlowWaiting] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [hasKey, setHasKey] = useState(false)
  const [flow, setFlow] = useState<LearningFlow | null>(null)
  const [returnDueAt, setReturnDueAt] = useState<number | null>(null)
  const [sources, setSources] = useState<SourceDoc[]>([])
  const [masteredAt, setMasteredAt] = useState<number | null>(null)
  const [defenses, setDefenses] = useState<DefenseRecord[]>([])
  const [milestone, setMilestone] = useState<MilestoneState | null>(null)
  const [teachBack, setTeachBack] = useState<TeachBackState | null>(null)
  const [startMilestoneRequested, setStartMilestoneRequested] = useState(false)
  const milestoneAutoStartedRef = useRef(false)
  const [showSourceDialog, setShowSourceDialog] = useState(false)
  const [sourceName, setSourceName] = useState("")
  const [sourceText, setSourceText] = useState("")
  const [sourceError, setSourceError] = useState<string | null>(null)
  const [sourceBusy, setSourceBusy] = useState(false)
  const [sourceDragOver, setSourceDragOver] = useState(false)
  const [ready, setReady] = useState(false)
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)
  const [simplifyingIndex, setSimplifyingIndex] = useState<number | null>(null)
  const [pendingImage, setPendingImage] = useState<ChatImage | null>(null)
  const [imageError, setImageError] = useState<string | null>(null)
  const [imageBusy, setImageBusy] = useState(false)
  const [showCards, setShowCards] = useState(false)
  const [mapOpen, setMapOpen] = useState(false)
  const [cardIndex, setCardIndex] = useState(0)
  const [cardFlipped, setCardFlipped] = useState(false)
  const [readAloud, setReadAloud] = useState(false)
  const [voiceOk, setVoiceOk] = useState(false)
  const [speakingIndex, setSpeakingIndex] = useState<number | null>(null)
  const [showPathDialog, setShowPathDialog] = useState(false)
  const [pathStage, setPathStage] = useState<"pick" | "outline">("pick")
  const [pathSources, setPathSources] = useState<SourceDoc[]>([])
  const [pathPicked, setPathPicked] = useState<string[]>([])
  const [pathPlan, setPathPlan] = useState<PathPlan | null>(null)
  const [pathBusy, setPathBusy] = useState(false)
  const [showProgramBuilder, setShowProgramBuilder] = useState(false)
  const [programInitialGoal, setProgramInitialGoal] = useState("")
  const [programSessionId, setProgramSessionId] = useState<string | null>(null)
  const [program, setProgram] = useState<ProgramPlan | null>(null)
  const [officeReview, setOfficeReview] = useState<OfficeHoursReview | null>(null)
  const [autoReteachNode, setAutoReteachNode] = useState<number | null>(null)
  const [focusQuickCheckTurn, setFocusQuickCheckTurn] = useState<number | null>(null)
  const autoReteachHandledRef = useRef<string | null>(null)
  const programRef = useRef<ProgramPlan | null>(null)
  const sessionIdRef = useRef<string | null>(null)
  const [courseLines, setCourseLines] = useState<Record<string, string>>({})
  const writingCoursesRef = useRef<Set<string>>(new Set())
  const [pathError, setPathError] = useState<string | null>(null)
  const [pathName, setPathName] = useState("")
  const [pathText, setPathText] = useState("")
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const prefetchRef = useRef<{ nodeIndex: number; raw: string } | null>(null)
  const prefetchAbortRef = useRef<AbortController | null>(null)
  const streamTextRef = useRef("")
  const sourceFileRef = useRef<HTMLInputElement>(null)
  const pathFileRef = useRef<HTMLInputElement>(null)
  const sourcesRef = useRef<SourceDoc[]>([])
  const autoReadRef = useRef(-1)
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null)
  // The session id that already started a welcome-back recap in this mount.
  const resumedForSessionRef = useRef<string | null>(null)

  const stopSpeaking = useCallback(() => {
    try {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel()
      }
    } catch {
      // The browser has no speech. Nothing to stop.
    }
    utteranceRef.current = null
    setSpeakingIndex(null)
  }, [])

  const speakText = useCallback((index: number, raw: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return
    const text = toSpeechText(raw)
    if (!text) return
    const Utterance = (window as unknown as { SpeechSynthesisUtterance?: typeof SpeechSynthesisUtterance })
      .SpeechSynthesisUtterance
    if (typeof Utterance !== "function") return
    const synth = window.speechSynthesis
    try {
      synth.cancel()
      const utterance = new Utterance(text)
      utterance.lang = "en-US"
      utterance.onend = () => {
        if (utteranceRef.current === utterance) {
          utteranceRef.current = null
          setSpeakingIndex(null)
        }
      }
      utterance.onerror = utterance.onend
      utteranceRef.current = utterance
      setSpeakingIndex(index)
      synth.speak(utterance)
    } catch {
      utteranceRef.current = null
      setSpeakingIndex(null)
    }
  }, [])

  const toggleSpeak = useCallback(
    (index: number, raw: string) => {
      if (speakingIndex === index) {
        stopSpeaking()
        return
      }
      speakText(index, raw)
    },
    [speakingIndex, speakText, stopSpeaking]
  )

  useEffect(() => {
    setHasKey(Boolean(loadAIConfig().apiKey))
    setReadAloud(loadLearnerProfile().readAloud === true)
    const updateVoice = () => setVoiceOk(browserHasVoice())
    updateVoice()
    window.addEventListener("voiceschanged", updateVoice)
    const synth = (window as unknown as { speechSynthesis?: SpeechSynthesis }).speechSynthesis
    synth?.addEventListener?.("voiceschanged", updateVoice)
    return () => {
      window.removeEventListener("voiceschanged", updateVoice)
      synth?.removeEventListener?.("voiceschanged", updateVoice)
    }
  }, [])

  // Read each finished teacher reply when the learner turned read-aloud on.
  useEffect(() => {
    if (!ready || isLoading || !readAloud || !voiceOk) return
    const last = turns.length - 1
    if (last < 0) return
    const turn = turns[last]
    if (turn.role !== "assistant") return
    if (autoReadRef.current >= last) return
    autoReadRef.current = last
    speakText(last, turn.content)
  }, [turns, isLoading, ready, readAloud, voiceOk, speakText])

  // After 20 seconds with nothing arrived, say so plainly and show Stop.
  useEffect(() => {
    if (!isLoading) {
      setSlowWaiting(false)
      return
    }
    const timer = window.setTimeout(() => {
      if (!streamTextRef.current) setSlowWaiting(true)
    }, SLOW_AFTER_MS)
    return () => window.clearTimeout(timer)
  }, [isLoading])

  // Moving to another page or topic stops the voice.
  useEffect(() => {
    return () => {
      try {
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          window.speechSynthesis.cancel()
        }
      } catch {
        // Nothing to stop.
      }
    }
  }, [])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const id = params.get("session")
    const wantsContinue = params.get("continue") === "1"
    const reviseParam = params.get("revise")
    const courseParam = params.get("course")
    const lessonParam = params.get("lesson")
    const reteachParam = params.get("reteach")
    const quickcheckParam = params.get("quickcheck")

    // Office hours from Learn's Today card: show the short review built from
    // the real record, then mark this weekly occurrence handled once.
    if (params.get("office") === "1") {
      const now = Date.now()
      const savedBooking = loadOfficeHours()
      const review = buildOfficeHoursReview(loadSessions(), savedBooking, now)
      acknowledgeOfficeHoursOccurrence(now)
      window.history.replaceState(null, "", "/")
      stopSpeaking()
      setOfficeReview(review)
      setReady(true)
      return
    }

    if (id) {
      const session = getSession(id)
      if (session) {
        // A saved program opens in the program builder when asked from My Learning
        // or before the first lesson has started.
        if (session.program && (params.get("program") === "1" || session.messages.length === 0)) {
          setProgramInitialGoal(session.program.goal.subject || session.title)
          setProgramSessionId(session.id)
          setShowProgramBuilder(true)
          setReady(true)
          return
        }
        const loadedProgram = session.program ?? null
        programRef.current = loadedProgram
        sessionIdRef.current = session.id
        setProgram(loadedProgram)

        // Opening a ready course from the My Learning catalog opens its first
        // lesson directly, without an API call and without moving any plan.
        if (loadedProgram && courseParam) {
          const targetCourse = loadedProgram.courses.find((course) => course.id === courseParam)
          if (targetCourse && targetCourse.status === "ready" && (targetCourse.lessons?.length ?? 0) > 0) {
            const rawLessonIndex = Number(lessonParam)
            const lessonIndex =
              lessonParam !== null && Number.isInteger(rawLessonIndex) && rawLessonIndex >= 0
                ? Math.min(rawLessonIndex, (targetCourse.lessons?.length ?? 1) - 1)
                : 0
            const nextProgram = { ...loadedProgram, activeCourseId: targetCourse.id }
            programRef.current = nextProgram
            setProgram(nextProgram)
            const turn = buildLessonTurn(nextProgram, targetCourse, lessonIndex)
            const nextTurns = [turn]
            const nextState = deriveState(nextTurns)
            window.history.replaceState(null, "", `/?session=${session.id}`)
            stopSpeaking()
            autoReadRef.current = 0
            setSessionId(session.id)
            setTurns(nextTurns)
            setLessonState(nextState)
            if (reteachParam !== null) setAutoReteachNode(lessonIndex)
            if (quickcheckParam !== null) setFocusQuickCheckTurn(0)
            const existingEvidence = session.evidence ?? []
            setEvidence(existingEvidence)
            setFlow(null)
            setReturnDueAt(session.returnDueAt ?? null)
            setMasteredAt(null)
            setDefenses([])
            setMilestone(null)
            setTeachBack(null)
            const loadedSources = session.sources ?? []
            sourcesRef.current = loadedSources
            setSources(loadedSources)
            setReady(true)
            persist(session.id, nextTurns, nextState, existingEvidence, { flow: null, resumeDone: true })
            maybePrefetchForLesson(targetCourse.id, lessonIndex)
            return
          }
        }
        const hasTurnMeta = session.messages.some((m) => m.role === "assistant" && m.meta)
        let loadedTurns = session.messages
        if (!hasTurnMeta && session.nodes.length > 0) {
          const lastAssistant = [...loadedTurns].reverse().find((m) => m.role === "assistant")
          if (lastAssistant) {
            loadedTurns = loadedTurns.map((m) =>
              m === lastAssistant
                ? {
                    ...m,
                    meta: {
                      milestones: session.nodes.map((n) => n.title),
                      nodes: session.nodes.map((n, index) => ({ index, state: n.state })),
                      phase: "teach" as const,
                      practiceTask: session.task?.text ?? "",
                      flashcards: session.cards,
                      mastered: session.mastered,
                    },
                  }
                : m
            )
          }
        }
        const derived = carriedDoneFlag(deriveState(loadedTurns), {
          ...emptyLessonState(),
          nodes: session.nodes,
          task: session.task,
          cards: session.cards,
          mastered: session.mastered,
        })
        const withStored = {
          ...derived,
          task: derived.task ?? session.task,
          cards: derived.cards.length > 0 ? derived.cards : session.cards,
          mastered: derived.mastered || session.mastered,
        }

        const now = Date.now()
        const savedFlow = session.flow ?? null
        const cleanUrl = `/?session=${session.id}`

        const openFlowView = (
          nextTurns: ChatTurn[],
          nextState: LessonState,
          nextFlow: LearningFlow,
          overrides: { resumeDone?: boolean } = {}
        ) => {
          window.history.replaceState(null, "", cleanUrl)
          stopSpeaking()
          autoReadRef.current = nextTurns.length - 1
          setSessionId(session.id)
          setTurns(nextTurns)
          setLessonState(nextState)
          setEvidence(session.evidence)
          setFlow(nextFlow)
          setReturnDueAt(session.returnDueAt ?? null)
          setMasteredAt(session.masteredAt ?? null)
          setDefenses(session.defenses ?? [])
          setMilestone(session.milestone ?? null)
          setTeachBack(session.teachBack ?? null)
          const loadedSources = session.sources ?? []
          sourcesRef.current = loadedSources
          setSources(loadedSources)
          setReady(true)
          persist(session.id, nextTurns, nextState, session.evidence, {
            flow: nextFlow,
            resumeDone: overrides.resumeDone,
          })
        }

        // Revision from the Revision page: start a short chat on one node with
        // no API call. The learner explains it first; then one fresh case runs.
        if (reviseParam !== null) {
          const reviseIndex = Number(reviseParam)
          const node = Number.isInteger(reviseIndex) ? session.nodes[reviseIndex] : undefined
          if (node) {
            const revisionFlow = makeRevisionFlow(node.id, node.title, now)
            const promptTurn: ChatTurn = {
              role: "assistant",
              content: buildRevisionPrompt(node.title),
              meta: { phase: "teach", flow: "revision" },
            }
            const nextTurns = [...loadedTurns, promptTurn]
            const nextState = mergeMeta(withStored, promptTurn.meta as any)
            openFlowView(nextTurns, nextState, revisionFlow)
            return
          }
        }

        // Later-day spaced return: bring back their own past answer and ask the
        // exact question before any new teaching on that node. This is local,
        // so a plain reload still never calls the teacher.
        const checkOpen = getCheckProgress(loadedTurns).open
        const lastEvidence = session.evidence[session.evidence.length - 1]
        if (
          wantsContinue &&
          !savedFlow &&
          !checkOpen &&
          lastEvidence &&
          isReturnDue(session, now)
        ) {
          const node =
            session.nodes.find((n) => n.id === lastEvidence.nodeId) ??
            session.nodes.find((n) => n.state !== "mastered")
          if (node) {
            const returnFlow = makeReturnFlow(node.id, node.title, lastEvidence.answer, now)
            const promptTurn: ChatTurn = {
              role: "assistant",
              content: buildReturnPrompt(lastEvidence.answer),
              meta: { phase: "teach", flow: "return" },
            }
            const nextTurns = [...loadedTurns, promptTurn]
            const nextState = mergeMeta(withStored, promptTurn.meta as any)
            openFlowView(nextTurns, nextState, returnFlow, { resumeDone: true })
            return
          }
        }

        // A plain open or reload never calls the teacher. Only Continue from
        // My Learning asks for a recap, and only once per session. A saved flow
        // or a spaced return open never starts a new recap.
        const shouldResume =
          wantsContinue &&
          !savedFlow &&
          !session.milestone &&
          !session.teachBack &&
          loadedTurns.length > 0 &&
          !session.mastered &&
          !session.resumeDone &&
          resumedForSessionRef.current !== session.id

        const wantsMilestone = params.get("milestone") === "1"
        if (reteachParam !== null) {
          const reteachIndex = Number(reteachParam)
          if (Number.isInteger(reteachIndex) && withStored.nodes[reteachIndex]) {
            setAutoReteachNode(reteachIndex)
          }
        }
        if (quickcheckParam !== null) {
          const quickIndex = Number(quickcheckParam)
          const wantedIndex = Number.isInteger(quickIndex) ? quickIndex : null
          let targetTurn = -1
          for (let i = loadedTurns.length - 1; i >= 0; i--) {
            const turn = loadedTurns[i]
            if (turn.role !== "assistant" || !turn.meta?.quickCheck) continue
            if (
              wantedIndex !== null &&
              (turn.meta.checkNode === wantedIndex ||
                turn.meta.programLesson?.lessonIndex === wantedIndex)
            ) {
              targetTurn = i
              break
            }
            if (targetTurn < 0) targetTurn = i
          }
          if (targetTurn >= 0) setFocusQuickCheckTurn(targetTurn)
        }
        if (
          wantsContinue ||
          reviseParam !== null ||
          wantsMilestone ||
          reteachParam !== null ||
          quickcheckParam !== null
        ) {
          window.history.replaceState(null, "", cleanUrl)
        }

        setSessionId(session.id)
        stopSpeaking()
        autoReadRef.current = loadedTurns.length - 1
        setTurns(loadedTurns)
        setLessonState(withStored)
        setEvidence(session.evidence)
        setFlow(savedFlow)
        setReturnDueAt(session.returnDueAt ?? null)
        setMasteredAt(session.masteredAt ?? null)
        setDefenses(session.defenses ?? [])
        setMilestone(session.milestone ?? null)
        setTeachBack(session.teachBack ?? null)
        if (wantsMilestone && !savedFlow && !session.milestone) {
          milestoneAutoStartedRef.current = false
          setStartMilestoneRequested(true)
        }
        const loadedSources = session.sources ?? []
        sourcesRef.current = loadedSources
        setSources(loadedSources)
        setReady(true)
        if (loadedProgram?.activeCourseId) {
          const lastLesson = [...loadedTurns]
            .reverse()
            .find((t) => t.role === "assistant" && t.meta?.programLesson)
          maybePrefetchForLesson(
            loadedProgram.activeCourseId,
            lastLesson?.meta?.programLesson?.lessonIndex ?? 0
          )
        }

        if (shouldResume) {
          resumedForSessionRef.current = session.id
          void resumeSession({ ...session, messages: loadedTurns }, withStored, session.evidence)
        }
        return
      }
      // Session no longer exists (for example, deleted in another tab).
      window.history.replaceState(null, "", "/")
      setError("That topic is not saved in this browser anymore. Start a new topic below.")
      setReady(true)
      return
    }
    setReady(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [turns, isLoading])

  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`
  }, [input])

  useEffect(() => {
    if (!mapOpen && !showSourceDialog && !showPathDialog) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMapOpen(false)
        setShowSourceDialog(false)
        if (showPathDialog) closePathDialog()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapOpen, showSourceDialog, showPathDialog])

  const persist = useCallback(
    (
      id: string | null,
      messages: ChatTurn[],
      state: LessonState,
      savedEvidence: EvidenceRecord[],
      overrides: {
        resumeDone?: boolean
        flow?: LearningFlow | null
        returnDueAt?: number | null
        sources?: SourceDoc[]
        masteredAt?: number | null
        defenses?: DefenseRecord[]
        milestone?: MilestoneState | null
        teachBack?: TeachBackState | null
      } = {}
    ): string => {
      const existing = id ? getSession(id) : null
      const firstUser = messages.find((m) => m.role === "user" && !m.meta?.aside)
      const idToUse = id || newSessionId()
      const now = Date.now()
      const title = existing?.customTitle
        ? existing.title
        : firstUser
          ? makeSessionTitle(firstUser.content)
          : "New learning chat"
      const session: LearningSession = {
        id: idToUse,
        title,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        messages,
        nodes: state.nodes,
        evidence: savedEvidence,
        task: state.task,
        cards: state.cards,
        mastered: state.mastered,
        resumeDone: overrides.resumeDone ?? existing?.resumeDone ?? false,
        returnDueAt:
          overrides.returnDueAt !== undefined
            ? overrides.returnDueAt
            : existing?.returnDueAt ?? null,
        flow: overrides.flow !== undefined ? overrides.flow : existing?.flow ?? null,
        sources: overrides.sources !== undefined ? overrides.sources : existing?.sources ?? [],
        masteredAt:
          overrides.masteredAt !== undefined ? overrides.masteredAt : existing?.masteredAt ?? null,
        defenses: overrides.defenses !== undefined ? overrides.defenses : existing?.defenses ?? [],
        milestone: overrides.milestone !== undefined ? overrides.milestone : existing?.milestone ?? null,
        teachBack: overrides.teachBack !== undefined ? overrides.teachBack : existing?.teachBack ?? null,
        memory: buildTopicMemory({
          turns: messages,
          nodes: state.nodes,
          profile: loadLearnerProfile(),
          evidence: savedEvidence,
        }),
        ...(existing?.customTitle ? { customTitle: true } : {}),
        // A saved program stays as approved. Course writing updates it through
        // saveProgramToSession; chat questions never touch it.
        ...(programRef.current || existing?.program
          ? { program: (programRef.current ?? existing?.program)! }
          : {}),
      }
      saveSession(session)
      sessionIdRef.current = idToUse
      return idToUse
    },
    []
  )

  const saveProgramToSession = (next: ProgramPlan): ProgramPlan => {
    const stamped = { ...next, updatedAt: Date.now() }
    programRef.current = stamped
    setProgram(stamped)
    const id = sessionIdRef.current
    if (id) {
      const existing = getSession(id)
      if (existing) saveSession({ ...existing, program: stamped, updatedAt: Date.now() })
    }
    return stamped
  }

  async function writeProgramCourse(courseId: string, options: { quiet?: boolean } = {}) {
    const current = programRef.current
    if (!current || writingCoursesRef.current.has(courseId)) return null
    const title = current.courses.find((c) => c.id === courseId)?.title ?? "course"
    writingCoursesRef.current.add(courseId)
    setCourseLines((prev) => ({ ...prev, [courseId]: `Writing ${title}…` }))
    try {
      const result = await writeCourseWith({
        program: current,
        courseId,
        getProgram: () => programRef.current ?? current,
        onProgress: (line) => setCourseLines((prev) => ({ ...prev, [courseId]: line })),
        onProgram: (next) => saveProgramToSession(next),
      })
      if (!result.ok && !options.quiet) {
        setNotice("The course check found thin parts. Open the course plan to see what needs more depth.")
      }
      return result
    } catch (err: any) {
      if (!options.quiet) setNotice(err?.message || "Could not write that course.")
      return null
    } finally {
      writingCoursesRef.current.delete(courseId)
      setCourseLines((prev) => {
        const next = { ...prev }
        delete next[courseId]
        return next
      })
    }
  }

  function maybePrefetchForLesson(courseId: string, lessonIndex: number) {
    const current = programRef.current
    if (!current) return
    const target = prefetchTargets(current, courseId, lessonIndex)
    if (target.lessonIndex !== null) {
      if (!writingCoursesRef.current.has(courseId)) void writeProgramCourse(courseId, { quiet: true })
    } else if (target.courseId) {
      if (!writingCoursesRef.current.has(target.courseId)) void writeProgramCourse(target.courseId, { quiet: true })
    }
  }

  async function advanceProgramLesson(history: ChatTurn[]): Promise<boolean> {
    const current = programRef.current
    if (!current) return false
    const lastTurn = [...history]
      .reverse()
      .find((t) => t.role === "assistant" && t.meta?.programLesson)
    const marker =
      lastTurn?.meta?.programLesson ??
      (current.activeCourseId
        ? { courseId: current.activeCourseId, lessonIndex: lessonState.checkNode ?? 0 }
        : null)
    if (!marker) return false
    const found = findCourse(current, marker.courseId)
    if (!found) return false
    let nextProgram = current
    let course = found.course
    const nextIndex = marker.lessonIndex + 1

    if (nextIndex >= (course.lessons?.length ?? 0)) {
      const nextId = nextCourseId(current, course.id)
      if (!nextId) {
        setNotice("You reached the end of your program.")
        return true
      }
      let nextCourse = findCourse(current, nextId)?.course
      if (!nextCourse) return true
      if (nextCourse.status !== "ready" || !(nextCourse.lessons?.length)) {
        setStageLine(`Writing ${nextCourse.title}…`)
        setIsLoading(true)
        await writeProgramCourse(nextId)
        nextProgram = programRef.current ?? nextProgram
        nextCourse = findCourse(nextProgram, nextId)?.course ?? nextCourse
      }
      if (nextCourse.status !== "ready" || !(nextCourse.lessons?.length)) {
        setNotice("The next course did not pass the course check. Open the course plan to see what is thin.")
        return true
      }
      nextProgram = { ...nextProgram, activeCourseId: nextId }
      saveProgramToSession(nextProgram)
      const turn = buildLessonTurn(nextProgram, nextCourse, 0)
      const nextTurns = [...history, turn]
      const nextState = deriveState(nextTurns)
      setTurns(nextTurns)
      setLessonState(nextState)
      setFlow(null)
      persist(sessionIdRef.current, nextTurns, nextState, evidence, { flow: null })
      maybePrefetchForLesson(nextId, 0)
      return true
    }

    if (!course.lessons?.[nextIndex]) {
      setStageLine(`Writing the next lesson of ${course.title}…`)
      setIsLoading(true)
      await writeProgramCourse(course.id)
      nextProgram = programRef.current ?? nextProgram
      course = findCourse(nextProgram, course.id)?.course ?? course
    }
    if (!course.lessons?.[nextIndex]) {
      setNotice("The next lesson is not ready yet. Open the course plan to write this course.")
      return true
    }
    const turn = buildLessonTurn(nextProgram, course, nextIndex, lessonState.nodes)
    const nextTurns = [...history, turn]
    const nextState = deriveState(nextTurns)
    setTurns(nextTurns)
    setLessonState(nextState)
    setFlow(null)
    persist(sessionIdRef.current, nextTurns, nextState, evidence, { flow: null })
    maybePrefetchForLesson(course.id, nextIndex)
    return true
  }

  const cancelPrefetch = () => {
    prefetchAbortRef.current?.abort()
    prefetchAbortRef.current = null
    prefetchRef.current = null
  }

  // Build the next node's lesson in the background while the learner works
  // on the current one, so "Next node" opens at once.
  const startPrefetchNext = (
    stateAfter: LessonState,
    turnsAfter: ChatTurn[],
    fromNode: number,
    evidenceBase: EvidenceRecord[]
  ) => {
    const nextIndex = nextLessonNodeIndex(stateAfter, fromNode)
    if (nextIndex === null || nextIndex === fromNode) return
    const nextNode = stateAfter.nodes[nextIndex]
    if (!nextNode) return
    prefetchAbortRef.current?.abort()
    const controller = new AbortController()
    prefetchAbortRef.current = controller
    prefetchRef.current = null
    const profile = loadLearnerProfile()
    const history = turnsAfter
      .filter((turn) => !turn.meta?.aside)
      .slice(-8)
      .map(({ role, content }) => ({ role, content }))
    void fetch("/api/advisor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        messages: history,
        stream: false,
        prefetchNext: { nodeIndex: nextIndex, nodeTitle: nextNode.title },
        mastery: buildMasteryPayload(stateAfter),
        aiConfig: loadAIConfig(),
        profile,
        topicMemory: buildTopicMemory({
          turns: turnsAfter,
          nodes: stateAfter.nodes,
          profile,
          evidence: evidenceBase,
        }),
      }),
    })
      .then(async (res) => {
        if (!res.ok) return
        const data = await res.json().catch(() => null)
        const raw = data?.choices?.[0]?.message?.content
        if (
          typeof raw === "string" &&
          raw.trim() &&
          prefetchAbortRef.current === controller
        ) {
          prefetchRef.current = { nodeIndex: nextIndex, raw }
        }
      })
      .catch(() => {
        // Background work: a failure is silent. The normal request still runs.
      })
      .finally(() => {
        if (prefetchAbortRef.current === controller) prefetchAbortRef.current = null
      })
  }

  const startNewChat = () => {
    cancelPrefetch()
    resumedForSessionRef.current = null
    milestoneAutoStartedRef.current = false
    setStartMilestoneRequested(false)
    stopSpeaking()
    autoReadRef.current = -1
    setSessionId(null)
    setTurns([])
    setLessonState(emptyLessonState())
    setEvidence([])
    setInput("")
    setError(null)
    setNotice(null)
    setPendingImage(null)
    setImageError(null)
    setSimplifyingIndex(null)
    setStreamText("")
    setSlowWaiting(false)
    abortRef.current?.abort()
    setFlow(null)
    setReturnDueAt(null)
    setMasteredAt(null)
    setDefenses([])
    setMilestone(null)
    setTeachBack(null)
    sourcesRef.current = []
    setSources([])
    setShowSourceDialog(false)
    setSourceName("")
    setSourceText("")
    setSourceError(null)
    setShowPathDialog(false)
    setPathStage("pick")
    setPathSources([])
    setPathPicked([])
    setPathPlan(null)
    setPathBusy(false)
    setPathError(null)
    setPathName("")
    setPathText("")
    setShowCards(false)
    setMapOpen(false)
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", "/")
    }
    inputRef.current?.focus()
  }

  const saveSources = (next: SourceDoc[]) => {
    sourcesRef.current = next
    setSources(next)
    const savedId = persist(sessionId, turns, lessonState, evidence, { sources: next })
    if (!sessionId) {
      setSessionId(savedId)
      window.history.replaceState(null, "", `/?session=${savedId}`)
    }
  }

  const addSourceDoc = (doc: SourceDoc | null, emptyMessage: string): boolean => {
    const current = sourcesRef.current
    if (current.length >= MAX_SOURCES) {
      setSourceError(`You can keep up to ${MAX_SOURCES} sources per topic. Remove one first.`)
      return false
    }
    if (!doc) {
      setSourceError(emptyMessage)
      return false
    }
    saveSources(addSourceToList(current, doc))
    setSourceError(null)
    return true
  }

  const handleSourceFile = async (file: File) => {
    const kind = sourceFileKind(file.name)
    if (!kind) {
      setSourceError("Use a .md, .txt, or .pdf file.")
      return
    }
    if (sourcesRef.current.length >= MAX_SOURCES) {
      setSourceError(`You can keep up to ${MAX_SOURCES} sources per topic. Remove one first.`)
      return
    }
    setSourceError(null)
    setSourceBusy(true)
    try {
      let text = ""
      if (kind === "pdf") {
        const { extractPdfText } = await import("@/lib/pdf-text")
        text = await extractPdfText(await file.arrayBuffer())
      } else {
        text = await file.text()
      }
      const doc = makeSourceDoc({ name: file.name, text })
      const added = addSourceDoc(
        doc,
        kind === "pdf" ? "No readable text was found in that PDF." : "That file is empty."
      )
      if (added) {
        setShowSourceDialog(false)
        setSourceName("")
        setSourceText("")
      }
    } catch {
      setSourceError(
        kind === "pdf"
          ? "Could not read that PDF in this browser. Check that it is not password protected."
          : "Could not read that file."
      )
    } finally {
      setSourceBusy(false)
      if (sourceFileRef.current) sourceFileRef.current.value = ""
    }
  }

  const handleAddPastedSource = () => {
    const doc = makeSourceDoc({ name: sourceName, text: sourceText })
    if (addSourceDoc(doc, "Paste some text to add a source.")) {
      setSourceName("")
      setSourceText("")
      setSourceError(null)
      setShowSourceDialog(false)
    }
  }

  const removeSource = (id: string) => {
    saveSources(removeSourceFromList(sourcesRef.current, id))
  }

  const onSourceDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer?.types?.includes("Files")) {
      e.preventDefault()
      setSourceDragOver(true)
    }
  }

  const onSourceDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setSourceDragOver(false)
    const file = e.dataTransfer?.files?.[0]
    if (file) void handleSourceFile(file)
  }

  const requestReply = async (
    history: ChatTurn[],
    stateForRequest: LessonState,
    options: RequestOptions = {}
  ): Promise<string> => {
    const controller = new AbortController()
    abortRef.current = controller
    streamTextRef.current = ""
    setStreamText("")
    setSlowWaiting(false)
    let stageTimers: Array<ReturnType<typeof setTimeout>> = []
    const clearStageTimers = () => {
      for (const timer of stageTimers) clearTimeout(timer)
      stageTimers = []
    }
    if (options.streamStage) {
      stageTimers = WAITING_LINES.map((line) =>
        setTimeout(() => setStageLine(line.text), line.afterMs)
      )
    }
    const stopTimer = setTimeout(() => setSlowWaiting(true), SLOW_AFTER_MS)
    try {
      const res = await fetch("/api/advisor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          messages: history.map(({ role, content, image }) => ({
            role,
            content: image ? imageMessageContent(content, image) : content,
          })),
          stream: true,
          aside: options.aside === true,
          simplify: options.simplify === true,
          imageWork: options.imageWork === true,
          askBack: options.askBack,
          topicMemory: buildTopicMemory({
            turns: history,
            nodes: stateForRequest.nodes,
            profile: loadLearnerProfile(),
            evidence,
          }),
          resume: options.resume === true,
          checkResult: options.checkResult,
          nextMove: options.nextMove,
          stuck: options.stuck,
          splitNode: options.splitNode,
          lastMistake: options.lastMistake,
          checkStage: options.checkStage,
          revisionCase: options.revisionCase,
          milestonePrep: options.milestonePrep,
          milestoneDefense: options.milestoneDefense,
          teachBackStart: options.teachBackStart,
          teachBackAnswer: options.teachBackAnswer,
          sources:
            options.milestonePrep ||
            options.milestoneDefense ||
            options.teachBackStart ||
            options.teachBackAnswer
              ? []
              : buildSourcesPayload(sourcesRef.current),
          mastery: buildMasteryPayload(stateForRequest),
          aiConfig: loadAIConfig(),
          profile: loadLearnerProfile(),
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
        const requestError = new Error(data?.error || `Request failed (${res.status})`) as Error & {
          code?: string
        }
        requestError.code = typeof data?.code === "string" ? data.code : undefined
        throw requestError
      }

      // Streaming replies arrive as server-sent events. A plain JSON reply
      // (older servers and fetch mocks) still works below.
      if (contentType.includes("text/event-stream") && res.body?.getReader) {
        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let raw = ""
        let buffer = ""
        let stageSet = false
        const handleEvents = (events: { delta?: string; done?: boolean; error?: string; code?: string }[]) => {
          for (const event of events) {
            if (typeof event.delta === "string" && event.delta) {
              raw += event.delta
              if (!stageSet) {
                stageSet = true
                clearStageTimers()
                if (options.streamStage) {
                  const nextStage = options.streamStage
                  setStageLine((prev) => (nextStage !== prev ? nextStage : ""))
                }
              }
              const visible = visibleStreamText(raw)
              streamTextRef.current = visible
              setStreamText(visible)
            } else if (event.error) {
              const streamError = new Error(event.error) as Error & { code?: string }
              streamError.code = event.code
              throw streamError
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
        if (buffer.trim()) {
          const { events } = readStreamLines(`${buffer}\n`)
          handleEvents(events)
        }
        if (!raw) throw new Error("Empty reply")
        return raw
      }

      let data: any = null
      try {
        data = await res.json()
      } catch {
        data = null
      }
      return data?.choices?.[0]?.message?.content || ""
    } finally {
      clearStageTimers()
      clearTimeout(stopTimer)
      abortRef.current = null
      streamTextRef.current = ""
      setStreamText("")
    }
  }

  const stopReply = () => {
    abortRef.current?.abort()
    cancelPrefetch()
  }

  const describeError = (err: any) => {
    const message = typeof err?.message === "string" ? err.message : ""
    if (
      err?.code === "MODEL_REFUSED" ||
      err?.code === "model_not_free" ||
      message === MODEL_REFUSED_MESSAGE ||
      isModelRefusal(message)
    ) {
      return MODEL_REFUSED_MESSAGE
    }
    if (message.includes("API key")) {
      return "No usable FreeAI API key found. Add or check your key in Settings."
    }
    if (/failed to fetch|network|load failed/i.test(message)) {
      return "Could not reach the local teacher service. Check that the server is running and try again."
    }
    return "The teacher could not respond right now. Check your connection and key, then try again."
  }

  const applyReply = (
    historyBefore: ChatTurn[],
    raw: string,
    baseState: LessonState,
    id: string | null,
    evidenceBase: EvidenceRecord[],
    options: {
      resumeDone?: boolean
      allowResult?: boolean
      flow?: LearningFlow | null
      returnDueAt?: number | null
      injectMeta?: Partial<NonNullable<ChatTurn["meta"]>>
      preserveNodes?: boolean
    } = {}
  ) => {
    let { text, meta } = splitTeacherReply(raw)
    if (options.injectMeta) meta = { ...meta, ...options.injectMeta }

    // A neutral checking or result reply must not carry a quick check or task forward.
    if (meta.phase === "checking" || isResultWord(meta.resultWord)) {
      meta = { ...meta, quickCheck: undefined, checkTask: undefined, diagram: undefined }
    }

    // A result only counts after the learner has picked a confidence.
    // If the teacher tries to judge early, keep the check open and hide it.
    if (options.allowResult !== true) {
      const hadResult = Boolean(meta.resultWord) || RESULT_LINE.test(text)
      const checkNode = typeof meta.checkNode === "number" ? meta.checkNode : undefined
      meta = {
        ...meta,
        resultWord: undefined,
        nextMoves: undefined,
        recommendedMove: undefined,
        recommendedReason: undefined,
        mastered: undefined,
        nodes: meta.nodes?.filter((u) => u.state === "learning" || u.state === "not_started"),
      }
      if (hadResult) {
        text = "Thanks. Pick your confidence when you are ready."
        meta = { phase: "checking", ...(checkNode !== undefined ? { checkNode } : {}) }
      } else if (meta.phase === "result") {
        meta = { ...meta, phase: "checking" }
      }
    }

    // A graded result closes the check even when the lesson model left its
    // check-phase fields behind or wrote the move lines as visible text.
    if (isResultWord(meta.resultWord)) {
      const parsedMoves = text.match(/\*\*nextMoves\*\*:\s*\[([^\]]+)\]/i)
      const moveIds = ["another_way", "worked_example", "try_again", "next_node"] as const
      type MoveId = (typeof moveIds)[number]
      const visibleMoves = parsedMoves
        ? ((parsedMoves[1].match(/[a-z_]+/g) ?? []).filter((m) =>
            (moveIds as readonly string[]).includes(m)
          ) as MoveId[])
        : undefined
      const parsedRecommended = text.match(/\*\*recommendedMove\*\*:\s*([a-z_]+)/i)?.[1]
      const recommendedMove = parsedRecommended && (moveIds as readonly string[]).includes(parsedRecommended)
        ? (parsedRecommended as MoveId)
        : undefined
      const parsedReason = text.match(/\*\*recommendedReason\*\*:\s*(.+)/i)
      meta = {
        ...meta,
        phase: "result",
        quickCheck: undefined,
        checkTask: undefined,
        diagram: undefined,
        nextMoves: meta.nextMoves?.length ? meta.nextMoves : visibleMoves,
        recommendedMove: meta.recommendedMove ?? recommendedMove,
        recommendedReason: meta.recommendedReason ?? parsedReason?.[1]?.trim(),
      }
      text = text
        .replace(/^\s*\*\*(?:nextMoves|recommendedMove|recommendedReason)\*\*:.*(?:\r?\n|$)/gim, "")
        .trimEnd()
    }

    const nextTurns: ChatTurn[] = [...historyBefore, { role: "assistant", content: text, meta }]
    let nextState = carriedDoneFlag(deriveState(nextTurns), baseState)
    if (options.preserveNodes) {
      nextState = { ...nextState, nodes: baseState.nodes, mastered: baseState.mastered }
    }

    let nextEvidence = evidenceBase
    if (isResultWord(meta.resultWord)) {
      const index =
        typeof meta.checkNode === "number" && nextState.nodes[meta.checkNode]
          ? meta.checkNode
          : nextState.checkNode ?? baseState.checkNode
      let nodeId =
        index !== null && index !== undefined && nextState.nodes[index]
          ? nextState.nodes[index].id
          : undefined
      if (!nodeId) nodeId = evidenceBase[evidenceBase.length - 1]?.nodeId
      if (nodeId) nextEvidence = attachEvidenceResult(evidenceBase, nodeId, meta.resultWord)
    }

    // A revision or spaced return ends when the fresh case gets its result.
    // Only the fresh-case path can reach a result after the explanation.
    let nextFlow = options.flow !== undefined ? options.flow : flow
    if (nextFlow && isResultWord(meta.resultWord) && nextFlow.explanation) {
      const flowNodeIndex = nextState.nodes.findIndex((n) => n.id === nextFlow?.nodeId)
      const resultIndex =
        typeof meta.checkNode === "number" ? meta.checkNode : nextState.checkNode
      if (flowNodeIndex >= 0 && (resultIndex === null || resultIndex === flowNodeIndex)) {
        nextFlow = null
      }
    }
    const nextReturnDueAt =
      options.returnDueAt !== undefined ? options.returnDueAt : returnDueAt

    setTurns(nextTurns)
    setLessonState(nextState)
    setEvidence(nextEvidence)
    setFlow(nextFlow)
    setReturnDueAt(nextReturnDueAt)
    const savedId = persist(id, nextTurns, nextState, nextEvidence, {
      resumeDone: options.resumeDone,
      flow: nextFlow,
      returnDueAt: nextReturnDueAt,
    })
    if (savedId && savedId !== id) {
      setSessionId(savedId)
      window.history.replaceState(null, "", `/?session=${savedId}`)
    }

    // Pre-build the next node's lesson when a lesson is shown. Course lessons
    // use the course-level writer instead, never the free-form AI prefetch.
    if (!programRef.current && !options.preserveNodes && !nextFlow && nextState.phase !== "result") {
      const lastTurn = nextTurns[nextTurns.length - 1]
      const lastMeta = lastTurn?.meta
      if (
        lastTurn?.role === "assistant" &&
        !lastMeta?.aside &&
        lastMeta?.phase !== "result" &&
        (lastMeta?.quickCheck || lastMeta?.checkTask)
      ) {
        const fromNode =
          typeof lastMeta.checkNode === "number" ? lastMeta.checkNode : nextState.checkNode
        if (fromNode !== null && fromNode !== undefined) {
          startPrefetchNext(nextState, nextTurns, fromNode, nextEvidence)
        }
      }
    }
  }

  // A free-form ask, an image of work, or an ask-back. These keep the lesson,
  // quick check, and evidence check exactly where they were.
  const applyAside = (
    historyBefore: ChatTurn[],
    raw: string,
    baseState: LessonState,
    id: string | null,
    evidenceBase: EvidenceRecord[],
    injectMeta: Partial<NonNullable<ChatTurn["meta"]>> = {}
  ) => {
    let { text } = splitTeacherReply(raw)
    if (!text.trim()) text = "I am here. Tell me which part is unclear."
    const meta = { aside: true, ...injectMeta }
    const nextTurns: ChatTurn[] = [...historyBefore, { role: "assistant", content: text, meta }]
    setTurns(nextTurns)
    const savedId = persist(id, nextTurns, baseState, evidenceBase)
    if (savedId && savedId !== id) {
      setSessionId(savedId)
      window.history.replaceState(null, "", `/?session=${savedId}`)
    }
  }

  const resumeSession = async (
    session: LearningSession,
    baseState: LessonState,
    evidenceBase: EvidenceRecord[]
  ) => {
    if (session.messages.length === 0) return
    cancelPrefetch()
    setIsLoading(true)
    setStageLine(STAGE_LINES.readingAnswer)
    setError(null)
    try {
      const raw = await requestReply(session.messages, baseState, {
        resume: true,
        streamStage: STAGE_LINES.writingExplanation,
      })
      if (resumedForSessionRef.current !== session.id) return
      applyReply(session.messages, raw, baseState, session.id, evidenceBase, {
        resumeDone: true,
        allowResult: baseState.phase === "result",
      })
    } catch (err: any) {
      setError(describeError(err))
    } finally {
      setIsLoading(false)
    }
  }

  // The learner explained the idea (or what they would change and why).
  // Save that answer, then ask for one fresh case on the same node.
  const submitFlowExplanation = async (text: string) => {
    if (!flow || flow.stage !== "explain" || isLoading) return
    const nodeIndex = lessonState.nodes.findIndex((n) => n.id === flow.nodeId)
    const node = nodeIndex >= 0 ? lessonState.nodes[nodeIndex] : undefined
    if (!node) {
      setFlow(null)
      return
    }
    const now = Date.now()
    const dueAt = nextReturnDueAt(now)
    const caseFlow: LearningFlow = { ...flow, stage: "case", explanation: text }
    const userTurn: ChatTurn = { role: "user", content: text }
    const history: ChatTurn[] = [...turns, userTurn]
    let nextEvidence = evidence
    if (flow.kind === "return") {
      const prior = [...evidence].reverse().find((record) => record.nodeId === flow.nodeId)
      const record: Omit<EvidenceRecord, "result"> = {
        nodeId: flow.nodeId,
        answer: text,
        reasoning: text,
        confidence: prior?.confidence ?? "Medium",
        date: now,
        process: "Spaced return · what they would change and why",
      }
      if (node.title) record.nodeTitle = node.title
      nextEvidence = appendEvidence(evidence, record)
    }

    setError(null)
    setTurns(history)
    setInput("")
    setEvidence(nextEvidence)
    setFlow(caseFlow)
    setReturnDueAt(dueAt)
    setIsLoading(true)
    setNotice(null)
    setStageLine(STAGE_LINES.readingAnswer)
    persist(sessionId, history, lessonState, nextEvidence, { flow: caseFlow, returnDueAt: dueAt })

    try {
      const raw = await requestReply(history, lessonState, {
        streamStage: STAGE_LINES.writingExplanation,
        revisionCase: {
          nodeIndex,
          nodeTitle: node.title,
          explanation: text,
          kind: flow.kind,
        },
      })
      applyReply(history, raw, lessonState, sessionId, nextEvidence, {
        flow: caseFlow,
        returnDueAt: dueAt,
      })
    } catch (err: any) {
      if (err?.name === "AbortError") {
        setNotice("Stopped. Your message is still here.")
      } else {
        setError(describeError(err))
        setTurns(turns)
        setEvidence(evidence)
        setFlow(flow)
        setReturnDueAt(returnDueAt)
        setInput(text)
        persist(sessionId, turns, lessonState, evidence, { flow, returnDueAt })
      }
    } finally {
      setIsLoading(false)
    }
  }

  const beginMilestone = async () => {
    if (isLoading || milestone || teachBack || flow) return
    if (!milestoneAvailable({ nodes: lessonState.nodes, mastered: lessonState.mastered })) return
    cancelPrefetch()
    setError(null)
    setIsLoading(true)
    setStageLine(STAGE_LINES.makingPath)
    try {
      const raw = await requestReply(turns, lessonState, {
        streamStage: STAGE_LINES.makingPath,
        milestonePrep: {
          nodes: lessonState.nodes.map((node, index) => ({ index, title: node.title })),
        },
      })
      const { meta } = splitTeacherReply(raw)
      const tasks = normalizeMilestoneTasks(meta.milestoneTasks, lessonState.nodes)
      if (tasks.length === 0) throw new Error("No milestone tasks")
      const next = startMilestoneState(tasks, Date.now())
      setMilestone(next)
      setInput("")
      persist(sessionId, turns, lessonState, evidence, { milestone: next })
    } catch (err: any) {
      setError(describeError(err))
    } finally {
      setIsLoading(false)
    }
  }

  const submitMilestoneInput = async (text: string) => {
    if (!milestone || isLoading) return
    if (milestone.stage === "tasks") {
      const next = recordMilestoneAnswer(milestone, text)
      setMilestone(next)
      setInput("")
      persist(sessionId, turns, lessonState, evidence, { milestone: next })
      return
    }

    setError(null)
    setIsLoading(true)
    setStageLine(STAGE_LINES.checkingReasoning)
    try {
      const raw = await requestReply(turns, lessonState, {
        streamStage: STAGE_LINES.checkingReasoning,
        milestoneDefense: {
          topicTitle: turns.find((turn) => turn.role === "user")
            ? makeSessionTitle(turns.find((turn) => turn.role === "user")!.content)
            : "This topic",
          nodes: lessonState.nodes.map((node, index) => ({ index, title: node.title })),
          tasks: milestone.tasks.map((task, index) => ({
            nodeTitle: task.nodeTitle,
            task: task.task,
            answer: milestone.answers[index] ?? "",
          })),
          defense: text,
        },
      })
      const { text: visibleText, meta } = splitTeacherReply(raw)
      if (!isResultWord(meta.resultWord)) throw new Error("No milestone outcome")
      const now = Date.now()
      const note = stripResultHeadline(visibleText)
      const result = applyMilestoneOutcome({
        nodes: lessonState.nodes,
        defenseText: text,
        outcome: meta.resultWord,
        note,
        weakestIndices: meta.weakestNodes,
        now,
      })
      const nextState: LessonState = {
        ...lessonState,
        nodes: result.nodes,
        mastered: result.mastered,
        phase: "teach",
        checkNode: null,
        resultWord: null,
        nextMoves: [],
        recommendedMove: null,
        recommendedReason: "",
      }
      const nextDefenses = [...defenses, result.defense]
      const weakestLine =
        !result.defense.passed && result.weakestNodeTitles.length > 0
          ? `\n\nBack to shaky: ${result.weakestNodeTitles.join(", ")}.`
          : ""
      const nextTurns: ChatTurn[] = [
        ...turns,
        { role: "user", content: text },
        {
          role: "assistant",
          content: `${visibleText.trim()}${weakestLine}`,
          meta: { phase: "teach", flow: "milestone" },
        },
      ]
      const dueAt = nextReturnDueAt(now)
      setTurns(nextTurns)
      setLessonState(nextState)
      setDefenses(nextDefenses)
      setMasteredAt(result.masteredAt)
      setMilestone(null)
      setReturnDueAt(dueAt)
      setInput("")
      persist(sessionId, nextTurns, nextState, evidence, {
        defenses: nextDefenses,
        masteredAt: result.masteredAt,
        milestone: null,
        returnDueAt: dueAt,
      })
    } catch (err: any) {
      setError(describeError(err))
      setInput(text)
      persist(sessionId, turns, lessonState, evidence, { milestone })
    } finally {
      setIsLoading(false)
    }
  }

  const startTeachBack = async (node: MasteryNode) => {
    if (isLoading || milestone || teachBack || flow || getCheckProgress(turns).open) return
    if (!canTeachBackNode(node)) return
    const nodeIndex = lessonState.nodes.findIndex((item) => item.id === node.id)
    if (nodeIndex < 0) return
    cancelPrefetch()
    setError(null)
    setIsLoading(true)
    setStageLine(STAGE_LINES.writingExplanation)
    const initial = startTeachBackState(node, Date.now())
    try {
      const raw = await requestReply(turns, lessonState, {
        streamStage: STAGE_LINES.writingExplanation,
        teachBackStart: { nodeIndex, nodeTitle: node.title },
      })
      const { text } = splitTeacherReply(raw)
      const question = text.trim().replace(/^["“]+|["”]+$/g, "").trim()
      if (!question) throw new Error("No teach-back question")
      const next = addTeachBackQuestion(initial, question)
      const nextTurns: ChatTurn[] = [
        ...turns,
        { role: "assistant", content: question, meta: { phase: "teach", flow: "teach_back" } },
      ]
      setTurns(nextTurns)
      setTeachBack(next)
      setInput("")
      persist(sessionId, nextTurns, lessonState, evidence, { teachBack: next })
    } catch (err: any) {
      setError(describeError(err))
    } finally {
      setIsLoading(false)
    }
  }

  const submitTeachBackAnswer = async (text: string) => {
    if (!teachBack || teachBack.stage !== "asking" || isLoading) return
    const nodeIndex = lessonState.nodes.findIndex((node) => node.id === teachBack.nodeId)
    if (nodeIndex < 0) {
      setTeachBack(null)
      return
    }
    const question = currentTeachBackQuestion(teachBack) ?? ""
    const answered = answerTeachBackQuestion(teachBack, text)
    const more = teachBackNeedsMoreQuestions(teachBack)
    const userTurn: ChatTurn = { role: "user", content: text }
    const history: ChatTurn[] = [...turns, userTurn]
    setError(null)
    setTurns(history)
    setInput("")
    setIsLoading(true)
    setStageLine(more ? STAGE_LINES.readingAnswer : STAGE_LINES.checkingReasoning)
    try {
      const raw = await requestReply(history, lessonState, {
        streamStage: more ? STAGE_LINES.writingExplanation : STAGE_LINES.checkingReasoning,
        teachBackAnswer: {
          nodeIndex,
          nodeTitle: teachBack.nodeTitle,
          questionNumber: teachBack.questionCount,
          question,
          answer: text,
          more,
        },
      })
      const { text: replyText, meta } = splitTeacherReply(raw)
      const clean = replyText.trim()
      if (!clean) throw new Error("Empty teach-back reply")
      if (more) {
        const next = addTeachBackQuestion(answered, clean)
        const nextTurns: ChatTurn[] = [
          ...history,
          { role: "assistant", content: clean, meta: { phase: "teach", flow: "teach_back" } },
        ]
        setTurns(nextTurns)
        setTeachBack(next)
        persist(sessionId, nextTurns, lessonState, evidence, { teachBack: next })
      } else {
        const clear = meta.teachBackClear === true
        const now = Date.now()
        const nextNodes = applyTeachBackVerdict(lessonState.nodes, teachBack.nodeId, clear)
        finishTeachBackState(answered, clean, clear, now)
        let nextState = lessonState
        let nextMasteredAt = masteredAt
        if (!clear) {
          nextState = {
            ...lessonState,
            nodes: nextNodes,
            mastered: false,
            phase: "teach",
            checkNode: null,
            resultWord: null,
            nextMoves: [],
            recommendedMove: null,
            recommendedReason: "",
          }
          nextMasteredAt = null
        }
        const weakLine = clear ? "" : `\n\nBack to shaky: ${teachBack.nodeTitle}.`
        const nextTurns: ChatTurn[] = [
          ...history,
          {
            role: "assistant",
            content: `${clean}${weakLine}`,
            meta: { phase: "teach", flow: "teach_back" },
          },
        ]
        setTurns(nextTurns)
        setLessonState(nextState)
        setMasteredAt(nextMasteredAt)
        setTeachBack(null)
        persist(sessionId, nextTurns, nextState, evidence, {
          teachBack: null,
          masteredAt: nextMasteredAt,
        })
      }
    } catch (err: any) {
      setError(describeError(err))
      setTurns(turns)
      setTeachBack(teachBack)
      setInput(text)
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    if (!ready || !startMilestoneRequested || isLoading || milestone || teachBack) return
    if (!milestoneAvailable({ nodes: lessonState.nodes, mastered: lessonState.mastered })) {
      setStartMilestoneRequested(false)
      return
    }
    if (milestoneAutoStartedRef.current) return
    milestoneAutoStartedRef.current = true
    setStartMilestoneRequested(false)
    void beginMilestone()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, startMilestoneRequested, isLoading, milestone, teachBack, lessonState])

  const lastMistakeFor = (
    state: LessonState,
    nodeIndex: number | null,
    extra?: { result?: string; answer?: string; reasoning?: string }
  ): LastMistakePayload | undefined => {
    if (nodeIndex === null || !state.nodes[nodeIndex]) return undefined
    const node = state.nodes[nodeIndex]
    const record = [...evidence].reverse().find((e) => e.nodeId === node.id && e.result)
    const result = extra?.result || record?.result || node.lastResult
    if (!result || result === "Solid") return undefined
    const answer = extra?.answer ?? record?.answer ?? ""
    const reasoning = extra?.reasoning ?? record?.reasoning ?? ""
    if (!answer && !reasoning) return undefined
    return { nodeIndex, nodeTitle: node.title, result, answer, reasoning }
  }

  const answerQuickCheck = (turnIndex: number, choice: number) => {
    if (isLoading) return
    const turn = turns[turnIndex]
    if (!turn?.meta?.quickCheck || typeof turn.meta.quickCheckChoice === "number") return
    const nextTurns = turns.map((item, index) =>
      index === turnIndex
        ? { ...item, meta: { ...item.meta!, quickCheckChoice: choice } }
        : item
    )
    setTurns(nextTurns)
    persist(sessionId, nextTurns, lessonState, evidence)
  }

  const pressStuck = async (nodeIndex: number, force = false) => {
    if (isLoading || flow || milestone || teachBack || (!force && lessonState.phase === "result")) return
    const node = lessonState.nodes[nodeIndex]
    if (!node) return
    cancelPrefetch()
    const action = nextStuckAction(turns, nodeIndex)
    setError(null)
    setNotice(null)
    const label = action === "split" ? "Split this node into two smaller nodes." : "I'm stuck."
    const userTurn: ChatTurn = { role: "user", content: label }
    const history: ChatTurn[] = [...turns, userTurn]
    setTurns(history)
    setIsLoading(true)
    try {
      if (action === "split") {
        setStageLine(STAGE_LINES.makingPath)
        const raw = await requestReply(history, lessonState, {
          splitNode: { nodeIndex, nodeTitle: node.title },
          streamStage: STAGE_LINES.writingExplanation,
        })
        const { meta } = splitTeacherReply(raw)
        const titles: [string, string] =
          meta.splitTitles && meta.splitTitles.length === 2
            ? [meta.splitTitles[0], meta.splitTitles[1]]
            : [`${node.title}: the basics`, `${node.title}: practice`]
        const splitState = splitNodeInState(lessonState, nodeIndex, titles)
        applyReply(history, raw, splitState, sessionId, evidence, {
          preserveNodes: true,
          injectMeta: { splitTitles: titles },
        })
      } else {
        const round = reteachCount(turns, nodeIndex) + 1
        setStageLine(STAGE_LINES.writingExplanation)
        const raw = await requestReply(history, lessonState, {
          stuck: { nodeIndex, nodeTitle: node.title, round },
          streamStage: STAGE_LINES.writingExplanation,
        })
        setStageLine(STAGE_LINES.makingPath)
        applyReply(history, raw, lessonState, sessionId, evidence, {
          injectMeta: { reteach: { nodeIndex, round } },
        })
      }
    } catch (err: any) {
      if (err?.name === "AbortError") {
        setNotice("Stopped. Your message is still here.")
      } else {
        setError(describeError(err))
        setTurns(turns)
      }
    } finally {
      setIsLoading(false)
    }
  }

  // A support card can send the learner straight into the existing re-teach
  // flow for one node, without a new lesson or a new page.
  useEffect(() => {
    if (!ready || autoReteachNode === null || isLoading) return
    const marker = `${sessionIdRef.current}:${autoReteachNode}`
    if (autoReteachHandledRef.current === marker) return
    if (!lessonState.nodes[autoReteachNode]) return
    autoReteachHandledRef.current = marker
    const target = autoReteachNode
    setAutoReteachNode(null)
    void pressStuck(target, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, autoReteachNode, isLoading, lessonState])

  const send = async (
    rawText: string,
    options: { visibleText?: string; nextMove?: NextMoveId } = {}
  ) => {
    const text = rawText.trim()
    const attached = pendingImage
    if ((!text && !attached) || isLoading) return
    setError(null)
    setNotice(null)

    // Photo or screenshot of work: aside turn, lesson place unchanged.
    if (attached) {
      const content = text || "Here is a photo of my work."
      const userTurn: ChatTurn = {
        role: "user",
        content,
        image: attached,
        meta: { aside: true },
      }
      const history: ChatTurn[] = [...turns, userTurn]
      setTurns(history)
      setInput("")
      setPendingImage(null)
      setImageError(null)
      setIsLoading(true)
      setStageLine(STAGE_LINES.readingAnswer)
      try {
        const raw = await requestReply(history, lessonState, {
          imageWork: true,
          streamStage: STAGE_LINES.writingExplanation,
        })
        setStageLine(STAGE_LINES.makingPath)
        applyAside(history, raw, lessonState, sessionId, evidence)
      } catch (err: any) {
        if (err?.name === "AbortError") {
          setNotice("Stopped. Your message is still here.")
        } else {
          setError(describeError(err))
          setTurns((prev) => prev.slice(0, -1))
          setInput(text)
          setPendingImage(attached)
        }
      } finally {
        setIsLoading(false)
      }
      return
    }

    if (!text) return
    if (milestone) {
      await submitMilestoneInput(text)
      return
    }
    if (teachBack) {
      await submitTeachBackAnswer(text)
      return
    }
    if (flow && flow.stage === "explain") {
      await submitFlowExplanation(text)
      return
    }

    const checkBefore = getCheckProgress(turns)
    const quickPending = (() => {
      for (let i = turns.length - 1; i >= 0; i--) {
        const turn = turns[i]
        if (turn.role !== "assistant") continue
        if (turn.meta?.aside) continue
        // A checking or result reply is not a new lesson, even if it carries a
        // leftover quick check from the teacher model.
        if (turn.meta?.phase === "checking" || turn.meta?.resultWord) continue
        return quickCheckPending(turn.meta)
      }
      return false
    })()
    const hasConvo = turns.length > 0

    // Free-form asks inside a lesson: answer without moving the lesson.
    // A pressed next-move button (such as Next node) is never a free-form ask.
    if (hasConvo && !options.nextMove && (quickPending || !checkBefore.open || isFreeFormAsk(text))) {
      const userTurn: ChatTurn = { role: "user", content: text, meta: { aside: true } }
      const history: ChatTurn[] = [...turns, userTurn]
      setTurns(history)
      setInput("")
      setIsLoading(true)
      setStageLine(STAGE_LINES.readingAnswer)
      try {
        const raw = await requestReply(history, lessonState, {
          aside: true,
          streamStage: STAGE_LINES.writingExplanation,
        })
        setStageLine(STAGE_LINES.makingPath)
        applyAside(history, raw, lessonState, sessionId, evidence)
      } catch (err: any) {
        if (err?.name === "AbortError") {
          setNotice("Stopped. Your message is still here.")
        } else {
          setError(describeError(err))
          setTurns((prev) => prev.slice(0, -1))
          setInput(text)
        }
      } finally {
        setIsLoading(false)
      }
      return
    }

    // Vague, short, or off-topic answers during a check get one small question
    // back. After two in a row the teacher moves to a smaller step.
    if (
      checkBefore.open &&
      (checkBefore.stage === "answer" || checkBefore.stage === "reasoning") &&
      isVagueAnswer(text)
    ) {
      const nodeIndex = checkBefore.nodeIndex ?? lessonState.checkNode ?? 0
      const smallerStep = nextAskBackAction(turns, nodeIndex) === "smaller_step"
      const count = askBackCount(turns, nodeIndex) + 1
      const userTurn: ChatTurn = { role: "user", content: text, meta: { aside: true } }
      const history: ChatTurn[] = [...turns, userTurn]
      setTurns(history)
      setInput("")
      setIsLoading(true)
      setStageLine(STAGE_LINES.readingAnswer)
      try {
        const raw = await requestReply(history, lessonState, {
          askBack: {
            nodeIndex,
            stage: checkBefore.stage,
            count,
            smallerStep,
          },
          streamStage: STAGE_LINES.writingExplanation,
        })
        setStageLine(STAGE_LINES.makingPath)
        applyAside(
          history,
          raw,
          lessonState,
          sessionId,
          evidence,
          smallerStep ? { smallerStep: { nodeIndex } } : { askBack: { nodeIndex, count } }
        )
      } catch (err: any) {
        if (err?.name === "AbortError") {
          setNotice("Stopped. Your message is still here.")
        } else {
          setError(describeError(err))
          setTurns((prev) => prev.slice(0, -1))
          setInput(text)
        }
      } finally {
        setIsLoading(false)
      }
      return
    }

    const userTurn: ChatTurn = { role: "user", content: options.visibleText ?? text }
    const history: ChatTurn[] = [...turns, userTurn]
    setTurns(history)
    setInput("")
    setIsLoading(true)

    const lastMistake =
      !checkBefore.open && (options.nextMove || lessonState.phase === "teach")
        ? lastMistakeFor(lessonState, currentIndex ?? lessonState.checkNode ?? null)
        : undefined

    if (options.nextMove) {
      setStageLine(STAGE_LINES.writingExplanation)
    } else if (checkBefore.open) {
      setStageLine(STAGE_LINES.readingAnswer)
    } else if (hasConversation) {
      setStageLine(STAGE_LINES.readingAnswer)
    } else {
      setStageLine(STAGE_LINES.writingExplanation)
    }

    try {
      if (options.nextMove === "next_node" && programRef.current) {
        setStageLine("Opening the next lesson…")
        const handled = await advanceProgramLesson(history)
        if (handled) return
      }
      if (options.nextMove === "next_node") {
        const cached = prefetchRef.current
        prefetchRef.current = null
        const fromNode = lessonState.checkNode ?? currentIndex ?? null
        const nextIndex =
          fromNode !== null && fromNode !== undefined
            ? nextLessonNodeIndex(lessonState, fromNode)
            : null
        if (cached && nextIndex !== null && cached.nodeIndex === nextIndex) {
          setStageLine(STAGE_LINES.makingPath)
          applyReply(history, cached.raw, lessonState, sessionId, evidence)
          return
        }
        cancelPrefetch()
      }
      const raw = await requestReply(history, lessonState, {
        nextMove: options.nextMove,
        lastMistake,
        checkStage:
          checkBefore.open &&
          (checkBefore.stage === "answer" || checkBefore.stage === "reasoning")
            ? { stage: checkBefore.stage, nodeIndex: checkBefore.nodeIndex ?? 0 }
            : undefined,
        streamStage: STAGE_LINES.writingExplanation,
      })
      setStageLine(STAGE_LINES.makingPath)
      applyReply(history, raw, lessonState, sessionId, evidence)
    } catch (err: any) {
      if (err?.name === "AbortError") {
        setNotice("Stopped. Your message is still here.")
      } else {
        setError(describeError(err))
        setTurns((prev) => prev.slice(0, -1))
        if (!options.nextMove) setInput(text)
      }
    } finally {
      setIsLoading(false)
    }
  }

  const submitConfidence = async (confidence: Confidence) => {
    if (isLoading) return
    const submission = buildCheckSubmission(turns, confidence)
    if (!submission) {
      setError("Finish your answer and reasoning in the chat before you pick a confidence.")
      return
    }

    setError(null)
    setNotice(null)
    const node = lessonState.nodes[submission.nodeIndex]
    const process = `Typed in the chat · ${countWords(submission.answer)} word answer, ${countWords(
      submission.reasoning
    )} words of reasoning`
    const now = Date.now()
    const dueAt = nextReturnDueAt(now)
    const record: Omit<EvidenceRecord, "result"> = {
      nodeId: node?.id ?? `n${submission.nodeIndex + 1}`,
      answer: submission.answer,
      reasoning: submission.reasoning,
      confidence: submission.confidence,
      date: now,
      process,
    }
    if (node?.title) record.nodeTitle = node.title
    const nextEvidence = appendEvidence(evidence, record)

    const userTurn: ChatTurn = { role: "user", content: submission.userText }
    const history: ChatTurn[] = [...turns, userTurn]
    setTurns(history)
    setEvidence(nextEvidence)
    setReturnDueAt(dueAt)
    setIsLoading(true)
    setStageLine(STAGE_LINES.checkingReasoning)

    try {
      const raw = await requestReply(history, lessonState, {
        streamStage: STAGE_LINES.checkingReasoning,
        checkResult: {
          nodeIndex: submission.nodeIndex,
          answer: submission.answer,
          reasoning: submission.reasoning,
          confidence: submission.confidence,
        },
      })
      setStageLine(STAGE_LINES.makingPath)
      applyReply(history, raw, lessonState, sessionId, nextEvidence, {
        allowResult: true,
        returnDueAt: dueAt,
      })
    } catch (err: any) {
      if (err?.name === "AbortError") {
        setNotice("Stopped. Your message is still here.")
      } else {
        setError(describeError(err))
        setTurns((prev) => prev.slice(0, -1))
        setEvidence(evidence)
        setReturnDueAt(returnDueAt)
      }
    } finally {
      setIsLoading(false)
    }
  }

  const regenerate = async () => {
    if (isLoading || turns.length === 0) return
    const last = turns[turns.length - 1]
    if (last.role !== "assistant") return

    setError(null)
    setNotice(null)
    const history = turns.slice(0, -1)
    const baseState = carriedDoneFlag(deriveState(history), lessonState)
    const lastUser = history[history.length - 1]
    let options: RequestOptions = { streamStage: STAGE_LINES.writingExplanation }
    if (lastUser?.role === "user" && /^Confidence:\s*/i.test(lastUser.content)) {
      const rec = evidence[evidence.length - 1]
      if (rec) {
        const nodeIndex = baseState.nodes.findIndex((n) => n.id === rec.nodeId)
        options = {
          ...options,
          checkResult: {
            nodeIndex: nodeIndex >= 0 ? nodeIndex : baseState.checkNode ?? 0,
            answer: rec.answer,
            reasoning: rec.reasoning,
            confidence: rec.confidence,
          },
        }
      }
    }

    const allowResult =
      baseState.phase === "result" ||
      (lastUser?.role === "user" && /^Confidence:\s*/i.test(lastUser.content))

    setTurns(history)
    setIsLoading(true)
    setStageLine(STAGE_LINES.writingExplanation)
    try {
      const raw = await requestReply(history, baseState, options)
      applyReply(history, raw, baseState, sessionId, evidence, { allowResult })
    } catch (err: any) {
      if (err?.name === "AbortError") {
        setNotice("Stopped. Your message is still here.")
      } else {
        setError(describeError(err))
        setTurns(turns)
      }
    } finally {
      setIsLoading(false)
    }
  }

  const toggleTaskDone = () => {
    if (!lessonState.task) return
    const nextState = {
      ...lessonState,
      task: { ...lessonState.task, done: !lessonState.task.done },
    }
    setLessonState(nextState)
    persist(sessionId, turns, nextState, evidence)
  }

  const reportTask = () => {
    if (!lessonState.task) return
    setInput(`I did the practice task: "${lessonState.task.text}". Here is what I did: `)
    inputRef.current?.focus()
  }

  const copyReply = async (index: number, content: string) => {
    try {
      await navigator.clipboard.writeText(content)
      setCopiedIndex(index)
      window.setTimeout(() => setCopiedIndex((current) => (current === index ? null : current)), 1600)
    } catch {
      setError("Could not copy. Your browser blocked clipboard access.")
    }
  }

  // Re-send one teacher reply in easier words and replace it in place.
  const simplifyReply = async (index: number) => {
    if (isLoading) return
    const target = turns[index]
    if (!target || target.role !== "assistant") return
    setError(null)
    setNotice(null)
    const history = turns.slice(0, index + 1)
    setSimplifyingIndex(index)
    setIsLoading(true)
    setStageLine(STAGE_LINES.writingExplanation)
    try {
      const raw = await requestReply(history, lessonState, {
        simplify: true,
        streamStage: STAGE_LINES.writingExplanation,
      })
      const parsed = splitTeacherReply(raw)
      const text = parsed.text.trim()
      if (!text) throw new Error("Empty reply")
      const nextTurns = turns.map((turn, i) => (i === index ? { ...turn, content: text } : turn))
      setTurns(nextTurns)
      persist(sessionId, nextTurns, lessonState, evidence)
    } catch (err: any) {
      if (err?.name === "AbortError") {
        setNotice("Stopped. Your message is still here.")
      } else {
        setError(describeError(err))
      }
    } finally {
      setSimplifyingIndex(null)
      setIsLoading(false)
    }
  }

  const handleImageFile = async (file: File) => {
    setImageError(null)
    if (!isImageFile(file)) {
      setImageError("Use a PNG, JPG, WebP, or GIF image.")
      return
    }
    setImageBusy(true)
    try {
      const image = await readImageFile(file)
      setPendingImage(image)
    } catch (err: any) {
      setImageError(
        typeof err?.message === "string" ? err.message : "Could not read that image."
      )
    } finally {
      setImageBusy(false)
    }
  }

  const downloadChat = () => {
    if (turns.length === 0) return
    const firstUser = turns.find((t) => t.role === "user")
    const title = firstUser ? firstUser.content.trim().slice(0, 70) : "learning-chat"
    const body = turns
      .map((t) => `${t.role === "user" ? "**You:**" : "**Teacher:**"}\n\n${t.content}\n`)
      .join("\n---\n\n")
    const markdown = `# ${title}\n\n_Saved from Everyday Teacher on ${new Date().toLocaleDateString()}_\n\n${body}`
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "learning-chat"}.md`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const openPathDialog = () => {
    const current = sourcesRef.current
    setPathSources(current)
    setPathPicked(current.map((source) => source.id))
    setPathStage("pick")
    setPathPlan(null)
    setPathError(null)
    setPathName("")
    setPathText("")
    setShowPathDialog(true)
  }

  const closePathDialog = () => {
    setShowPathDialog(false)
    setPathStage("pick")
    setPathPlan(null)
    setPathError(null)
    setPathName("")
    setPathText("")
    setPathBusy(false)
  }

  const addPathPastedSource = () => {
    const doc = makeSourceDoc({ name: pathName, text: pathText })
    if (!doc) {
      setPathError("Paste some text to add a source.")
      return
    }
    if (pathSources.length >= MAX_SOURCES) {
      setPathError(`You can keep up to ${MAX_SOURCES} sources per path. Remove one first.`)
      return
    }
    setPathSources([...pathSources, doc])
    setPathPicked([...pathPicked, doc.id])
    setPathName("")
    setPathText("")
    setPathError(null)
  }

  const addPathFile = async (file: File) => {
    const kind = sourceFileKind(file.name)
    if (!kind) {
      setPathError("Use a .md, .txt, or .pdf file.")
      return
    }
    if (pathSources.length >= MAX_SOURCES) {
      setPathError(`You can keep up to ${MAX_SOURCES} sources per path. Remove one first.`)
      return
    }
    setPathError(null)
    setPathBusy(true)
    try {
      let text = ""
      if (kind === "pdf") {
        const { extractPdfText } = await import("@/lib/pdf-text")
        text = await extractPdfText(await file.arrayBuffer())
      } else {
        text = await file.text()
      }
      const doc = makeSourceDoc({ name: file.name, text })
      if (!doc) {
        setPathError(
          kind === "pdf" ? "No readable text was found in that PDF." : "That file is empty."
        )
        return
      }
      setPathSources((prev) => [...prev, doc].slice(0, MAX_SOURCES))
      setPathPicked((prev) => [...prev, doc.id])
    } catch {
      setPathError(
        kind === "pdf"
          ? "Could not read that PDF in this browser. Check that it is not password protected."
          : "Could not read that file."
      )
    } finally {
      setPathBusy(false)
      if (pathFileRef.current) pathFileRef.current.value = ""
    }
  }

  const togglePathSource = (id: string) => {
    setPathPicked((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const buildPathFromSources = async () => {
    const selected = pathSources.filter((source) => pathPicked.includes(source.id))
    if (selected.length === 0) {
      setPathError("Pick at least one source.")
      return
    }
    setPathBusy(true)
    setPathError(null)
    try {
      const res = await fetch("/api/advisor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [{ role: "user", content: "Build a learning path from my material." }],
          sources: buildSourcesPayload(selected),
          pathBuild: true,
          aiConfig: loadAIConfig(),
          profile: loadLearnerProfile(),
        }),
      })
      let data: any = null
      try {
        data = await res.json()
      } catch {
        data = null
      }
      if (!res.ok) {
        const requestError = new Error(data?.error || `Request failed (${res.status})`) as Error & {
          code?: string
        }
        requestError.code = typeof data?.code === "string" ? data.code : undefined
        throw requestError
      }
      const raw = data?.choices?.[0]?.message?.content || ""
      const { meta } = splitTeacherReply(raw)
      const plan = meta.pathPlan ?? extractPathPlanFromRaw(raw)
      if (!plan || plan.nodes.length === 0) {
        setPathError(
          plan?.thinNote ||
            "The teacher could not build a path from this material. Add more text and try again."
        )
        return
      }
      setPathPlan(plan)
      setPathStage("outline")
    } catch (err: any) {
      setPathError(describeError(err))
    } finally {
      setPathBusy(false)
    }
  }

  const startBuiltPath = () => {
    if (!pathPlan || !canStartPath(pathPlan)) return
    cancelPrefetch()
    const selected = pathSources.filter((source) => pathPicked.includes(source.id))
    const firstTurn = buildPathFirstTurn(pathPlan)
    const nextState = deriveState([firstTurn])
    const now = Date.now()
    const id = newSessionId()
    const session: LearningSession = {
      id,
      title: planTitle(pathPlan),
      createdAt: now,
      updatedAt: now,
      messages: [firstTurn],
      nodes: nextState.nodes,
      evidence: [],
      task: null,
      cards: [],
      mastered: false,
      resumeDone: false,
      returnDueAt: null,
      flow: null,
      sources: selected,
      masteredAt: null,
      defenses: [],
      milestone: null,
      teachBack: null,
      customTitle: true,
    }
    stopSpeaking()
    saveSession(session)
    resumedForSessionRef.current = null
    milestoneAutoStartedRef.current = false
    setStartMilestoneRequested(false)
    setSessionId(id)
    setTurns([firstTurn])
    setLessonState(nextState)
    setEvidence([])
    setFlow(null)
    setReturnDueAt(null)
    setMasteredAt(null)
    setDefenses([])
    setMilestone(null)
    setTeachBack(null)
    sourcesRef.current = selected
    setSources(selected)
    setInput("")
    setError(null)
    autoReadRef.current = 0
    window.history.replaceState(null, "", `/?session=${id}`)
    closePathDialog()
  }

  const check = getCheckProgress(turns)
  const pendingQuickIndex = (() => {
    for (let i = turns.length - 1; i >= 0; i--) {
      const turn = turns[i]
      if (turn.role === "assistant") {
        if (turn.meta?.aside) continue
        if (turn.meta?.phase === "checking" || turn.meta?.resultWord) continue
        return quickCheckPending(turn.meta) ? i : -1
      }
    }
    return -1
  })()
  const pendingQuick = pendingQuickIndex >= 0
  const composerLocked = check.open && check.stage === "confidence"
  const flowExplain = Boolean(flow && flow.stage === "explain")
  const milestoneReady = milestoneAvailable({ nodes: lessonState.nodes, mastered: lessonState.mastered })
  const activeMilestoneTask = milestone ? currentMilestoneTask(milestone) : null
  const nextMoveOptions = getNextMoveOptions(lessonState)
  const hasConversation = turns.length > 0
  const hasNodes = lessonState.nodes.length > 0
  const currentIndex = currentCheckNodeIndex(lessonState)
  const currentNode = currentIndex !== null ? lessonState.nodes[currentIndex] : null
  const solid = masteredCount(lessonState.nodes)
  const shaky = shakyCount(lessonState.nodes)

  // The latest lesson turn carries the I'm stuck button, its re-teach count,
  // and the split offer after two re-teaches.
  let lastLessonIndex = -1
  let lastLessonNodeIndex = currentIndex ?? lessonState.checkNode ?? 0
  for (let i = turns.length - 1; i >= 0; i--) {
    const turn = turns[i]
    if (
      turn.role === "assistant" &&
      (turn.meta?.quickCheck || turn.meta?.checkTask) &&
      turn.meta.flow !== "teach_back" &&
      turn.meta.flow !== "milestone"
    ) {
      lastLessonIndex = i
      if (typeof turn.meta.checkNode === "number") lastLessonNodeIndex = turn.meta.checkNode
      break
    }
  }
  const evidenceTask = latestCheckTask(turns)
  const stuckAction = nextStuckAction(turns, lastLessonNodeIndex)

  // The latest result reply renders as an evidence card instead of a bubble.
  let resultTurnIndex = -1
  if (!milestone && !teachBack && lessonState.phase === "result" && lessonState.resultWord) {
    for (let i = turns.length - 1; i >= 0; i--) {
      if (turns[i].role === "assistant" && turns[i].meta?.phase === "result") {
        resultTurnIndex = i
        break
      }
    }
  }
  const resultNodeIndex =
    lessonState.checkNode !== null && lessonState.nodes[lessonState.checkNode]
      ? lessonState.checkNode
      : lessonState.nodes.findIndex((n) => n.lastResult === lessonState.resultWord)
  const resultNode = resultNodeIndex >= 0 ? lessonState.nodes[resultNodeIndex] : undefined
  const resultEvidence = resultNode
    ? [...evidence].reverse().find((e) => e.nodeId === resultNode.id)
    : evidence[evidence.length - 1]

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      if (!composerLocked) send(input)
    }
  }

  const composerPlaceholder = milestone
    ? milestone.stage === "tasks"
      ? "Write your answer..."
      : "Write your defense in your own words..."
    : teachBack
      ? "Answer the beginner's question..."
      : flow && flow.stage === "explain"
        ? flow.kind === "return"
          ? "Type what you would change, and why..."
          : "Explain it in your own words..."
        : pendingQuick
          ? "Ask a question or pick an answer above."
        : composerLocked
          ? "Pick your confidence above."
          : check.open && check.stage === "answer"
            ? "Write your answer..."
            : check.open && check.stage === "reasoning"
              ? "Explain your reasoning..."
              : "What do you want to learn?"

  if (officeReview) {
    return <OfficeHoursReviewCard review={officeReview} />
  }

  if (focusQuickCheckTurn !== null) {
    const quickTurn = turns[focusQuickCheckTurn]
    const quickCheck = quickTurn?.meta?.quickCheck
    if (quickCheck) {
      const nodeIndex =
        typeof quickTurn.meta?.checkNode === "number"
          ? quickTurn.meta.checkNode
          : quickTurn.meta?.programLesson?.lessonIndex ?? null
      const title = nodeIndex !== null ? lessonState.nodes[nodeIndex]?.title : ""
      return (
        <div className="mx-auto w-full max-w-[820px] pb-6" data-testid="focus-quick-check">
          <section className="panel px-5 py-5 sm:px-7 sm:py-6">
            <p className="eyebrow">Small check</p>
            <h2 className="mt-1.5 text-[24px] leading-tight text-cream sm:text-[28px]">
              {title || "One thing that slipped"}
            </h2>
            <p className="mt-1 text-[13px] leading-[1.5] text-stone">
              One question on the one thing that slipped. No score.
            </p>
            <div className="mt-4">
              <QuickCheckCard
                quickCheck={quickCheck}
                choice={quickTurn.meta?.quickCheckChoice}
                disabled={isLoading}
                onChoose={(choice) => answerQuickCheck(focusQuickCheckTurn, choice)}
              />
            </div>
            <div className="mt-5">
              <a href="/" className="btn-secondary min-h-[44px] px-5 text-[14px]">
                Back to Learn
              </a>
            </div>
          </section>
        </div>
      )
    }
  }

  return (
    <>
      {ready && !hasConversation && <StruggleCard />}
      {ready && !hasConversation && <TodayCard />}
      {ready && !hasKey && (
        <div className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-[14px] border border-line bg-night-2 px-4 py-2.5 text-[13px] leading-[1.5] text-cream-muted">
          <p>
            No FreeAI key yet. Paste it in{" "}
            <Link href="/settings" className="font-medium text-cream underline underline-offset-2">
              Settings
            </Link>
            .
          </p>
        </div>
      )}
      {showProgramBuilder ? (
        <ProgramBuilder
          initialGoal={programInitialGoal}
          sessionId={programSessionId}
          onClose={() => {
            setShowProgramBuilder(false)
            setProgramSessionId(null)
            if (window.location.search.includes("program=1")) {
              window.history.replaceState(null, "", "/")
            }
          }}
          onStarted={(id) => {
            const session = getSession(id)
            if (!session) return
            const derived = carriedDoneFlag(deriveState(session.messages), {
              ...emptyLessonState(),
              nodes: session.nodes,
              task: session.task,
              cards: session.cards,
              mastered: session.mastered,
            })
            window.history.replaceState(null, "", `/?session=${id}`)
            stopSpeaking()
            sessionIdRef.current = id
            programRef.current = session.program ?? null
            setProgram(session.program ?? null)
            setSessionId(id)
            setTurns(session.messages)
            setLessonState(derived)
            setEvidence(session.evidence)
            setFlow(null)
            setReturnDueAt(null)
            setMasteredAt(null)
            setDefenses([])
            setMilestone(null)
            setTeachBack(null)
            const loadedSources = session.sources ?? []
            sourcesRef.current = loadedSources
            setSources(loadedSources)
            setShowProgramBuilder(false)
            setProgramSessionId(null)
            setReady(true)
            const activeId = session.program?.activeCourseId
            if (activeId) maybePrefetchForLesson(activeId, 0)
          }}
        />
      ) : (
      <div className="grid min-h-0 flex-1 gap-5 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_320px]">
        {/* Main chat panel */}
        <section className="panel flex min-h-0 min-w-0 flex-col overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line px-4 py-2 md:px-6">
            <span className="eyebrow">Lesson notes</span>
            {hasConversation && (
              <div className="flex flex-wrap items-center gap-0.5">
                {lessonState.cards.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setCardIndex(0)
                      setCardFlipped(false)
                      setShowCards(true)
                    }}
                    className="btn-ghost px-2.5 text-[13px]"
                  >
                    Flashcards ({lessonState.cards.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={downloadChat}
                  className="btn-ghost px-2.5 text-[13px]"
                  disabled={isLoading}
                >
                  Save notes
                </button>
                <button
                  type="button"
                  onClick={startNewChat}
                  className="btn-ghost px-2.5 text-[13px]"
                  disabled={isLoading}
                >
                  + New topic
                </button>
              </div>
            )}
          </div>

          {program && (
            <div className="border-b border-line px-4 py-2 lg:hidden">
              <details>
                <summary className="cursor-pointer text-[13px] text-cream">
                  Course plan · {program.courses.length} courses
                </summary>
                <div className="mt-2 max-h-72 overflow-y-auto">
                  <ProgramCoursesPanel
                    program={program}
                    activeCourseId={program.activeCourseId}
                    courseLines={courseLines}
                    onWrite={(courseId) => void writeProgramCourse(courseId)}
                  />
                </div>
              </details>
            </div>
          )}
          {/* Background writing stays in the course card, never in the reading area. */}
          {/* The path: current node large, the one before and after small. */}
          {hasNodes && (
            <LessonPathHeader
              nodes={lessonState.nodes}
              currentIndex={currentIndex}
              onOpenMap={() => setMapOpen(true)}
            />
          )}

          {/* Transcript */}
          <div
            ref={scrollRef}
            className="min-h-0 flex-1 space-y-5 overflow-y-auto overflow-x-hidden px-4 py-5 md:px-6 md:py-6"
          >
            {!hasConversation && ready && (
              <div className="flex min-h-full flex-col justify-center py-2">
                <p className="eyebrow">Try asking</p>
                <div className="mt-3 flex flex-col gap-2">
                  {SUGGESTIONS.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => send(suggestion)}
                      disabled={isLoading}
                      className="group flex w-full items-center justify-between gap-3 rounded-[16px] border border-line bg-night-2 px-4 py-3 text-left text-[15px] text-cream-muted transition-colors hover:border-line-strong hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream disabled:opacity-40"
                    >
                      <span>{suggestion}</span>
                      <span
                        className="shrink-0 text-stone transition-transform group-hover:translate-x-0.5 group-hover:text-cream"
                        aria-hidden="true"
                      >
                        →
                      </span>
                    </button>
                  ))}
                </div>
                <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={openPathDialog}
                    disabled={isLoading}
                    className="btn-secondary flex-1 justify-center text-[14px]"
                  >
                    Build a path from my material
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProgramInitialGoal(input.trim())
                      setProgramSessionId(null)
                      setShowProgramBuilder(true)
                    }}
                    disabled={isLoading}
                    className="btn-secondary flex-1 justify-center text-[14px]"
                  >
                    Build a full program
                  </button>
                </div>
              </div>
            )}

            {turns.map((turn, index) => {
              if (turn.role === "user") {
                return (
                  <div key={index} className="flex justify-end">
                    <div className="max-w-[88%] rounded-[18px] rounded-br-[6px] bg-cream px-4 py-2.5 text-[15px] text-night">
                      <p className="whitespace-pre-wrap break-words leading-[1.5]">{turn.content}</p>
                      {turn.image && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={turn.image.dataUrl}
                          alt={`Attached work: ${turn.image.name}`}
                          className="mt-2 max-h-48 max-w-full rounded-[12px] border border-night/10 object-contain"
                        />
                      )}
                    </div>
                  </div>
                )
              }

              if (index === resultTurnIndex && lessonState.resultWord) {
                return (
                  <ResultCard
                    key={index}
                    resultWord={lessonState.resultWord}
                    nodeTitle={resultNode?.title}
                    nodeNumber={resultNodeIndex >= 0 ? resultNodeIndex + 1 : null}
                    nodeTotal={lessonState.nodes.length}
                    explanation={
                      simplifyingIndex === index && isLoading && streamText
                        ? streamText
                        : stripResultHeadline(turn.content)
                    }
                    evidence={resultEvidence}
                    moves={nextMoveOptions.moves}
                    recommendedReason={nextMoveOptions.recommendedReason}
                    loading={isLoading}
                    onMove={(id, label) => send(label, { visibleText: label, nextMove: id })}
                    canRead={voiceOk}
                    isSpeaking={speakingIndex === index}
                    onToggleRead={() => toggleSpeak(index, turn.content)}
                    copied={copiedIndex === index}
                    onCopy={() => void copyReply(index, turn.content)}
                    onExplainSimpler={() => void simplifyReply(index)}
                    simplerBusy={isLoading}
                  />
                )
              }

              const isLast = index === turns.length - 1
              return (
                <div key={index} className="group max-w-[95%]">
                  <div className="mb-1 flex items-center justify-between gap-3">
                    <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-stone">
                      {turn.meta?.flow === "return"
                        ? "Spaced return"
                        : turn.meta?.flow === "revision"
                          ? "Revision"
                          : turn.meta?.flow === "teach_back"
                            ? "Teach it back"
                            : turn.meta?.flow === "milestone"
                              ? "Milestone result"
                              : "Teacher"}
                    </span>
                    <div className="flex items-center gap-1 opacity-100 transition-opacity focus-within:opacity-100 md:opacity-0 md:group-hover:opacity-100">
                      {voiceOk && (
                        <button
                          type="button"
                          onClick={() => toggleSpeak(index, turn.content)}
                          aria-label={
                            speakingIndex === index
                              ? "Stop reading aloud"
                              : `Read reply ${index + 1} aloud`
                          }
                          className="min-h-[44px] rounded-full px-2 text-[12px] text-stone transition-colors hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream md:min-h-[32px]"
                        >
                          {speakingIndex === index ? "Stop" : "Read aloud"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => copyReply(index, turn.content)}
                        className="min-h-[44px] rounded-full px-2 text-[12px] text-stone transition-colors hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream md:min-h-[32px]"
                      >
                        {copiedIndex === index ? "Copied" : "Copy"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void simplifyReply(index)}
                        disabled={isLoading}
                        className="min-h-[44px] rounded-full px-2 text-[12px] text-stone transition-colors hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream disabled:opacity-40 md:min-h-[32px]"
                      >
                        Explain simpler
                      </button>
                      {isLast && !isLoading && !flow && !milestone && !teachBack && (
                        <button
                          type="button"
                          onClick={regenerate}
                          className="min-h-[44px] rounded-full px-2 text-[12px] text-stone transition-colors hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream md:min-h-[32px]"
                        >
                          Regenerate
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="rounded-[18px] rounded-bl-[6px] bg-night-2 px-4 py-3.5">
                    <RichText
                      text={
                        simplifyingIndex === index && isLoading && streamText
                          ? streamText
                          : turn.content
                      }
                    />
                    {turn.meta?.diagram && <LessonDiagramView diagram={turn.meta.diagram} />}
                    {turn.meta?.quickCheck && (
                      <div className="mt-4">
                        <QuickCheckCard
                          quickCheck={turn.meta.quickCheck}
                          choice={turn.meta.quickCheckChoice}
                          disabled={isLoading}
                          onChoose={(choice) => answerQuickCheck(index, choice)}
                        />
                      </div>
                    )}
                    {index === lastLessonIndex &&
                      !isLoading &&
                      !flow &&
                      !milestone &&
                      !teachBack &&
                      lessonState.phase !== "result" && (
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          {stuckAction === "reteach" ? (
                            <button
                              type="button"
                              onClick={() => void pressStuck(lastLessonNodeIndex)}
                              className="btn-secondary min-h-[44px] px-4 text-[13px]"
                            >
                              I&apos;m stuck
                            </button>
                          ) : (
                            <>
                              <span className="text-[13px] leading-[1.5] text-stone">
                                We tried this two ways (for now). Split it into two smaller nodes?
                              </span>
                              <button
                                type="button"
                                onClick={() => void pressStuck(lastLessonNodeIndex)}
                                className="btn-primary min-h-[44px] px-4 text-[13px]"
                              >
                                Split into two smaller nodes
                              </button>
                            </>
                          )}
                        </div>
                      )}
                  </div>
                </div>
              )
            })}

            {isLoading && streamText && simplifyingIndex === null && (
              <div className="max-w-[95%]">
                <div className="mb-1 flex items-center gap-2">
                  <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-stone">
                    Teacher
                  </span>
                  {stageLine && <span className="text-[11px] text-stone">{stageLine}</span>}
                </div>
                <div className="rounded-[18px] rounded-bl-[6px] bg-night-2 px-4 py-3.5">
                  <RichText text={streamText} />
                </div>
              </div>
            )}

            {isLoading && (
              <div
                role="status"
                aria-live="polite"
                className="flex flex-wrap items-center gap-x-3 gap-y-2 py-1 text-[14px] text-stone"
              >
                {stageLine && <span>{stageLine}</span>}
                {slowWaiting && (
                  <button
                    type="button"
                    onClick={stopReply}
                    className="btn-secondary min-h-[44px] px-4 text-[13px]"
                  >
                    Stop
                  </button>
                )}
              </div>
            )}

            {notice && !isLoading && (
              <p role="status" className="py-1 text-[13px] leading-[1.5] text-stone">
                {notice}
              </p>
            )}

            {error === MODEL_REFUSED_MESSAGE && (
              <div role="alert" className="flex justify-start">
                <p className="max-w-[95%] rounded-[18px] rounded-bl-[6px] border border-[#e08a7a]/40 bg-night-2 px-4 py-3 text-[14px] leading-[1.5] text-[#e08a7a]">
                  {MODEL_REFUSED_MESSAGE}
                </p>
              </div>
            )}

            {/* Practice task lives in the notes flow, not in the composer area */}
            {lessonState.task && !milestone && !teachBack && (
              <div className="panel-soft p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="eyebrow">Practice task</span>
                  {lessonState.task.done && (
                    <span className="text-[12px] text-[#a6c3a8]">Done ✓</span>
                  )}
                </div>
                <p className="mt-2 text-[15px] leading-[1.55] text-cream-muted">{lessonState.task.text}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={reportTask}
                    disabled={isLoading || check.open}
                    className="btn-primary min-h-[44px] px-4 text-[13px]"
                  >
                    Report back
                  </button>
                  <button
                    type="button"
                    onClick={toggleTaskDone}
                    className="btn-secondary min-h-[44px] px-4 text-[13px]"
                  >
                    {lessonState.task.done ? "Mark not done" : "Mark done"}
                  </button>
                </div>
              </div>
            )}

            {milestoneReady && !milestone && !teachBack && !flow && !check.open && (
              <section
                aria-label="Ready for your milestone"
                className="panel-soft border border-cream/40 p-4 md:p-5"
              >
                <p className="eyebrow">Milestone</p>
                <h2 className="mt-1.5 text-[18px] font-medium leading-snug text-cream">
                  Ready for your milestone
                </h2>
                <p className="mt-2 text-[14px] leading-[1.55] text-cream-muted">
                  Every node is mastered. Your milestone has three short tasks, then a defense in your
                  own words.
                </p>
                <button
                  type="button"
                  onClick={() => void beginMilestone()}
                  disabled={isLoading}
                  className="btn-primary mt-4"
                >
                  Start milestone
                </button>
              </section>
            )}

            {milestone && (
              <section
                aria-label="Milestone"
                className="panel-soft border border-cream/40 p-4 md:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="eyebrow">Milestone</p>
                  <span className="tabular text-[12px] text-stone">
                    {milestone.stage === "tasks"
                      ? `Task ${Math.min(milestone.answers.length + 1, milestone.tasks.length)} of ${milestone.tasks.length}`
                      : "Defense"}
                  </span>
                </div>
                {milestone.stage === "tasks" && activeMilestoneTask && (
                  <>
                    <p className="mt-2 text-[16px] leading-[1.55] text-cream">
                      {activeMilestoneTask.task}
                    </p>
                    <p className="mt-3 text-[13px] leading-[1.5] text-stone">
                      Answer in the chat below. No hints.
                    </p>
                  </>
                )}
                {milestone.stage === "defense" && (
                  <>
                    <h2 className="mt-1.5 text-[18px] font-medium leading-snug text-cream">
                      Defend the whole idea
                    </h2>
                    <p className="mt-2 text-[14px] leading-[1.55] text-cream-muted">
                      Explain this topic in your own words as if teaching someone who knows nothing.
                      Use plain language. No source and no example are given.
                    </p>
                    <p className="mt-3 text-[13px] leading-[1.5] text-stone">
                      Type your defense in the chat below.
                    </p>
                  </>
                )}
              </section>
            )}

            {lessonState.mastered && masteredAt && !milestone && !teachBack && (
              <section
                aria-label="Topic mastered"
                className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] border border-cream/40 bg-night-2 px-4 py-3"
              >
                <span className="text-[14px] font-medium text-cream">Topic mastered</span>
                <span className="tabular text-[13px] text-stone">
                  {new Date(masteredAt).toLocaleDateString()}
                </span>
              </section>
            )}
          </div>

          {error && error !== MODEL_REFUSED_MESSAGE && (
            <div
              role="alert"
              className="mx-4 mb-3 rounded-[16px] border border-[#e08a7a]/40 bg-night-2 px-4 py-3 text-[14px] leading-[1.5] text-[#e08a7a] md:mx-6"
            >
              {error}{" "}
              <Link href="/settings" className="font-medium text-cream underline underline-offset-2">
                Open Settings
              </Link>
            </div>
          )}

          {/* Spaced return or revision: input hint only. The prompt stays in the transcript. */}
          {flowExplain && (
            <div className="border-t border-line px-4 py-2.5 md:px-6">
              <p className="text-[12px] leading-[1.5] text-stone">
                {flow?.kind === "return"
                  ? "Type your answer in the chat below."
                  : "Type your explanation in the chat below."}
              </p>
            </div>
          )}

          {/* Evidence check controls stay above the composer */}
          {check.open && (
            <div className="border-t border-line px-4 py-4 md:px-6">
              <div className="panel-soft p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="eyebrow">Evidence check</span>
                  {check.nodeIndex !== null && lessonState.nodes[check.nodeIndex] && (
                    <span className="tabular text-[12px] text-stone">
                      Lesson {check.nodeIndex + 1} of {lessonState.nodes.length}
                    </span>
                  )}
                </div>

                {evidenceTask && (
                  <p className="mt-2 rounded-[12px] border border-line bg-night px-3 py-2.5 text-[15px] leading-[1.55] text-cream">
                    {evidenceTask}
                  </p>
                )}

                {check.stage === "answer" && (
                  <>
                    <p className="mt-2 text-[14px] leading-[1.55] text-cream-muted">
                      {evidenceTask
                        ? "Answer the task above in the chat, in your own words."
                        : "Answer the task in the chat, in your own words."}
                    </p>
                    <p className="mt-2 text-[12px] leading-[1.5] text-stone">
                      Then explain your reasoning, and pick how sure you are.
                    </p>
                  </>
                )}

                {check.stage === "reasoning" && (
                  <p className="mt-2 text-[14px] leading-[1.55] text-cream-muted">
                    Answer saved. Now explain your reasoning in the chat, in your own words.
                  </p>
                )}

                {check.stage === "confidence" && (
                  <>
                    <p className="mt-2 text-[14px] leading-[1.55] text-cream-muted">
                      Answer and reasoning saved. How sure are you?
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Pick your confidence">
                      {CONFIDENCES.map((confidence) => (
                        <button
                          key={confidence}
                          type="button"
                          onClick={() => submitConfidence(confidence)}
                          disabled={isLoading}
                          className="btn-secondary min-h-[44px] px-5 py-2 text-[14px]"
                        >
                          {confidence}
                        </button>
                      ))}
                    </div>
                    <p className="mt-2.5 text-[12px] leading-[1.45] text-stone">
                      Not sure is always allowed. It is never a failure.
                    </p>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Quick actions */}
          {hasConversation &&
            !check.open &&
            !pendingQuick &&
            !flow &&
            !milestone &&
            !teachBack &&
            !milestoneReady &&
            !lessonState.mastered &&
            lessonState.phase !== "result" && (
            <div className="flex flex-wrap gap-2 border-t border-line px-4 py-2.5 md:px-6">
              {QUICK_ACTIONS.map((action) => (
                <button
                  key={action.label}
                  type="button"
                  onClick={() => send(action.prompt)}
                  disabled={isLoading}
                  className="min-h-[44px] rounded-full border border-line bg-night-2 px-4 text-[13px] text-stone transition-colors hover:border-line-strong hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream disabled:opacity-40"
                >
                  {action.label}
                </button>
              ))}
            </div>
          )}

          {/* Composer pinned at the bottom of the panel */}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!composerLocked) send(input)
            }}
            onDragOver={onSourceDragOver}
            onDragLeave={() => setSourceDragOver(false)}
            onDrop={onSourceDrop}
            className="border-t border-line px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))] md:px-6 md:py-4"
          >
            {!milestone && !teachBack && (
            <div className="mb-2.5 flex flex-wrap items-center gap-2">
              {sources.map((source) => (
                <span
                  key={source.id}
                  className="inline-flex min-h-[44px] max-w-full items-center gap-0.5 rounded-full border border-line bg-night-2 pl-3 pr-0.5 text-[12px] text-cream-muted"
                >
                  <span className="max-w-[160px] truncate" title={source.name}>
                    {source.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeSource(source.id)}
                    aria-label={`Remove source ${source.name}`}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-stone transition-colors hover:bg-panel-2 hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream"
                  >
                    ✕
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={() => {
                  setSourceError(null)
                  setShowSourceDialog(true)
                }}
                className="inline-flex min-h-[44px] items-center rounded-full border border-line bg-night-2 px-4 text-[13px] text-cream-muted transition-colors hover:border-line-strong hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream"
                aria-haspopup="dialog"
              >
                + Add source
              </button>
              {sourceBusy && (
                <span role="status" aria-live="polite" className="text-[12px] text-stone">
                  Reading source…
                </span>
              )}
            </div>
            )}
            {sourceError && !showSourceDialog && (
              <p role="alert" className="mb-2 text-[12px] leading-[1.5] text-[#e08a7a]">
                {sourceError}
              </p>
            )}
            {pendingImage && (
              <div className="mb-2 flex items-center gap-2 rounded-[14px] border border-line bg-night-2 p-1.5 pr-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={pendingImage.dataUrl}
                  alt="Attached work ready to send"
                  className="h-12 w-12 shrink-0 rounded-[10px] border border-line object-cover"
                />
                <span className="min-w-0 flex-1 truncate text-[12px] text-cream-muted">
                  {pendingImage.name}
                </span>
                <button
                  type="button"
                  onClick={() => setPendingImage(null)}
                  aria-label="Remove image"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-stone transition-colors hover:bg-panel-2 hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream"
                >
                  ✕
                </button>
              </div>
            )}
            {imageBusy && (
              <p role="status" aria-live="polite" className="mb-2 text-[12px] text-stone">
                Reading image…
              </p>
            )}
            {imageError && (
              <p role="alert" className="mb-2 text-[12px] leading-[1.5] text-[#e08a7a]">
                {imageError}
              </p>
            )}
            <div
              className={`flex items-end gap-2 rounded-[18px] border bg-night-2 p-2 focus-within:border-line-strong ${
                sourceDragOver ? "border-cream" : "border-line"
              }`}
            >
              {!milestone && !teachBack && (
                <>
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="sr-only"
                    aria-label="Choose an image of your work"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (file) void handleImageFile(file)
                      e.target.value = ""
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    disabled={isLoading || composerLocked || imageBusy}
                    aria-label="Attach image"
                    title="Attach an image of your work"
                    className="min-h-[44px] shrink-0 rounded-[12px] border border-line bg-night px-2.5 text-[12px] text-cream-muted transition-colors hover:border-line-strong hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream disabled:opacity-40"
                  >
                    Image
                  </button>
                </>
              )}
              <label htmlFor="learning-chat-input" className="sr-only">
                What do you want to learn?
              </label>
              <textarea
                id="learning-chat-input"
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={composerPlaceholder}
                rows={1}
                disabled={isLoading || composerLocked}
                className="block max-h-36 min-h-[44px] flex-1 resize-none overflow-y-auto bg-transparent px-2 py-2.5 text-[16px] leading-[1.4] text-cream placeholder:text-stone-dark focus:outline-none disabled:opacity-60"
              />
              <button
                type="submit"
                className="btn-primary min-h-[44px] shrink-0 px-5 text-[14px]"
                disabled={isLoading || composerLocked || (!input.trim() && !pendingImage)}
              >
                Send
              </button>
            </div>
            {!hasConversation && ready && (
              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                {STARTER_GOALS.map((goal) => (
                  <button
                    key={goal}
                    type="button"
                    onClick={() => {
                      setInput(goal)
                      inputRef.current?.focus()
                    }}
                    disabled={isLoading}
                    className="min-h-[36px] px-0.5 text-[13px] text-stone underline decoration-line-strong underline-offset-4 transition-colors hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream disabled:opacity-40"
                  >
                    {goal}
                  </button>
                ))}
              </div>
            )}
          </form>
        </section>

        {/* Wide screens: calm mastery path side panel */}
        <aside className="hidden min-h-0 overflow-y-auto pb-1 lg:block">
          {program && (
            <div className="mb-3">
              <ProgramCoursesPanel
                program={program}
                activeCourseId={program.activeCourseId}
                courseLines={courseLines}
                onWrite={(courseId) => void writeProgramCourse(courseId)}
              />
            </div>
          )}
          <MasteryPathPanel
            nodes={lessonState.nodes}
            currentIndex={currentIndex}
            mastered={lessonState.mastered}
            masteredAt={masteredAt}
            onTeachBack={(node) => void startTeachBack(node)}
            teachBackDisabled={
              isLoading || Boolean(flow) || Boolean(milestone) || Boolean(teachBack) || check.open
            }
          />
        </aside>
      </div>
      )}

      {/* Phone map sheet */}
      {mapOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center lg:hidden">
          <button
            type="button"
            aria-label="Close map"
            className="absolute inset-0 bg-black/60"
            onClick={() => setMapOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Mastery path"
            className="relative max-h-[82dvh] w-full max-w-[560px] overflow-y-auto rounded-t-[24px] border-t border-line bg-panel px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="eyebrow">Mastery path</p>
                <p className="tabular mt-1 text-[12px] text-stone">
                  {currentIndex !== null
                    ? `Lesson ${currentIndex + 1} of ${lessonState.nodes.length}`
                    : `All ${lessonState.nodes.length} lessons`}{" "}
                  · {solid} solid{shaky > 0 ? ` · ${shaky} shaky` : ""}
                </p>
                <h2 className="mt-1.5 text-[18px] leading-snug text-cream">
                  {currentNode ? currentNode.title : "Every lesson is solid."}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setMapOpen(false)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-stone transition-colors hover:bg-panel-2 hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream"
                aria-label="Close mastery path"
              >
                ✕
              </button>
            </div>
            <div className="mt-3 flex gap-1" aria-hidden="true">
              {lessonState.nodes.map((node) => (
                <span
                  key={node.id}
                  className={`h-1 flex-1 rounded-full ${NODE_BAR_COLORS[node.state]}`}
                />
              ))}
            </div>
            <div className="mt-4 border-t border-line pt-3">
              <MasteryPathList
                nodes={lessonState.nodes}
                currentIndex={currentIndex}
                onTeachBack={(node) => {
                  setMapOpen(false)
                  void startTeachBack(node)
                }}
                teachBackDisabled={
                  isLoading || Boolean(flow) || Boolean(milestone) || Boolean(teachBack) || check.open
                }
              />
            </div>
            {lessonState.mastered && solid === lessonState.nodes.length && (
              <p className="mt-4 rounded-full bg-cream px-3 py-1.5 text-center text-[12px] font-medium text-night">
                Topic mastered
                {masteredAt ? ` · ${new Date(masteredAt).toLocaleDateString()}` : ""}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Build a path from the learner's own material: pick sources, then edit the outline */}
      {showPathDialog && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Build a path from my material"
            className="panel max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-[24px] p-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:rounded-[20px] sm:p-6"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="eyebrow">Your material</p>
                <h2 className="t-title mt-1">
                  {pathStage === "pick" ? "Build a path from my material" : "Check your path outline"}
                </h2>
              </div>
              <button
                type="button"
                onClick={closePathDialog}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-stone transition-colors hover:bg-panel-2 hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream"
                aria-label="Close build a path"
              >
                ✕
              </button>
            </div>

            {pathStage === "pick" ? (
              <>
                <p className="mt-2 text-[13px] leading-[1.5] text-stone">
                  Pick one or more sources. The teacher builds a short path from that material only.
                </p>

                {pathSources.length > 0 ? (
                  <fieldset className="mt-4">
                    <legend className="eyebrow">Sources</legend>
                    <ul className="mt-2 space-y-1.5">
                      {pathSources.map((source) => (
                        <li key={source.id}>
                          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-[12px] border border-line bg-night-2 px-3 text-[14px] text-cream-muted">
                            <input
                              type="checkbox"
                              checked={pathPicked.includes(source.id)}
                              onChange={() => togglePathSource(source.id)}
                              className="h-4 w-4 accent-cream"
                            />
                            <span className="min-w-0 truncate" title={source.name}>
                              {source.name}
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </fieldset>
                ) : (
                  <p className="mt-3 text-[13px] leading-[1.5] text-cream-muted">
                    No sources yet. Add a pasted note or a file below.
                  </p>
                )}

                <div className="mt-4 border-t border-line pt-4">
                  <label htmlFor="path-source-name" className="eyebrow">
                    Source name (optional)
                  </label>
                  <input
                    id="path-source-name"
                    value={pathName}
                    onChange={(e) => setPathName(e.target.value)}
                    placeholder="Pasted notes"
                    disabled={pathBusy}
                    className="mt-2 w-full rounded-[14px] border border-line bg-night-2 px-3 py-2.5 text-[15px] text-cream placeholder:text-stone-dark focus:border-line-strong focus:outline-none disabled:opacity-60"
                  />
                  <label htmlFor="path-source-text" className="eyebrow mt-4 block">
                    Paste text
                  </label>
                  <textarea
                    id="path-source-text"
                    value={pathText}
                    onChange={(e) => setPathText(e.target.value)}
                    placeholder="Paste notes, a page, or any text…"
                    rows={4}
                    disabled={pathBusy}
                    className="mt-2 w-full resize-y rounded-[14px] border border-line bg-night-2 px-3 py-2.5 text-[15px] leading-[1.5] text-cream placeholder:text-stone-dark focus:border-line-strong focus:outline-none disabled:opacity-60"
                  />
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={addPathPastedSource}
                      disabled={pathBusy || !pathText.trim()}
                      className="btn-secondary min-h-[44px] px-4 text-[13px]"
                    >
                      Add pasted text
                    </button>
                    <button
                      type="button"
                      onClick={() => pathFileRef.current?.click()}
                      disabled={pathBusy}
                      className="btn-secondary min-h-[44px] px-4 text-[13px]"
                    >
                      Choose file
                    </button>
                    <input
                      ref={pathFileRef}
                      type="file"
                      accept=".md,.txt,.pdf,text/markdown,text/plain,application/pdf"
                      className="sr-only"
                      aria-label="Choose a source file for the path"
                      onChange={(e) => {
                        const file = e.target.files?.[0]
                        if (file) void addPathFile(file)
                      }}
                    />
                  </div>
                  <p className="mt-2 text-[12px] leading-[1.5] text-stone">
                    Use a .md, .txt, or .pdf file. PDFs are read in this browser.
                  </p>
                </div>

                {pathError && (
                  <p role="alert" className="mt-3 text-[13px] leading-[1.5] text-[#e08a7a]">
                    {pathError}
                  </p>
                )}

                <div className="mt-5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void buildPathFromSources()}
                    disabled={pathBusy || pathPicked.length === 0}
                    className="btn-primary min-h-[44px] px-5 text-[14px]"
                  >
                    {pathBusy ? "Building your path…" : "Build path"}
                  </button>
                  <button
                    type="button"
                    onClick={closePathDialog}
                    disabled={pathBusy}
                    className="btn-secondary min-h-[44px] px-5 text-[14px]"
                  >
                    Cancel
                  </button>
                </div>
              </>
            ) : (
              pathPlan && (
                <>
                  <p className="eyebrow mt-4">Title</p>
                  <h3 className="mt-1 text-[20px] font-medium leading-snug text-cream">
                    {planTitle(pathPlan)}
                  </h3>
                  {pathPlan.thinNote && (
                    <p
                      role="note"
                      className="mt-3 rounded-[12px] border border-line bg-night-2 px-3 py-2.5 text-[13px] leading-[1.5] text-cream-muted"
                    >
                      {pathPlan.thinNote}
                    </p>
                  )}

                  {pathPlan.nodes.length === 0 ? (
                    <p className="mt-4 text-[14px] leading-[1.5] text-stone">
                      All nodes were dropped. Close this and build the path again.
                    </p>
                  ) : (
                    <ol className="mt-4 space-y-3">
                      {pathPlan.nodes.map((node, index) => (
                        <li
                          key={index}
                          className="rounded-[14px] border border-line bg-night-2 p-3"
                        >
                          <label htmlFor={`path-node-${index}`} className="eyebrow">
                            Node {index + 1}
                          </label>
                          <input
                            id={`path-node-${index}`}
                            aria-label={`Node ${index + 1} title`}
                            value={node.title}
                            onChange={(e) =>
                              setPathPlan((plan) =>
                                plan ? renamePathNode(plan, index, e.target.value) : plan
                              )
                            }
                            className="mt-1.5 w-full rounded-[12px] border border-line bg-night px-3 py-2 text-[15px] text-cream focus:border-line-strong focus:outline-none"
                          />
                          {node.goal && (
                            <p className="mt-2 text-[13px] leading-[1.5] text-cream-muted">
                              Goal: {node.goal}
                            </p>
                          )}
                          {node.task && (
                            <p className="mt-1 text-[13px] leading-[1.5] text-stone">
                              First task: {node.task}
                            </p>
                          )}
                          <div className="mt-2.5 flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setPathPlan((plan) =>
                                  plan ? movePathNode(plan, index, -1) : plan
                                )
                              }
                              disabled={index === 0}
                              aria-label={`Move node ${index + 1} up`}
                              className="btn-ghost min-h-[44px] px-3 text-[12px] disabled:opacity-30"
                            >
                              Up
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPathPlan((plan) =>
                                  plan ? movePathNode(plan, index, 1) : plan
                                )
                              }
                              disabled={index === pathPlan.nodes.length - 1}
                              aria-label={`Move node ${index + 1} down`}
                              className="btn-ghost min-h-[44px] px-3 text-[12px] disabled:opacity-30"
                            >
                              Down
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPathPlan((plan) => (plan ? dropPathNode(plan, index) : plan))
                              }
                              aria-label={`Drop node ${index + 1}`}
                              className="btn-ghost min-h-[44px] px-3 text-[12px] hover:text-[#e08a7a]"
                            >
                              Drop
                            </button>
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}

                  {pathPlan.nodes.length > 0 && !canStartPath(pathPlan) && (
                    <p role="alert" className="mt-3 text-[13px] leading-[1.5] text-[#e08a7a]">
                      Every node needs a title before you start.
                    </p>
                  )}

                  <div className="mt-5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={startBuiltPath}
                      disabled={!canStartPath(pathPlan)}
                      className="btn-primary min-h-[44px] px-5 text-[14px]"
                    >
                      Start this path
                    </button>
                    <button
                      type="button"
                      onClick={closePathDialog}
                      className="btn-secondary min-h-[44px] px-5 text-[14px]"
                    >
                      Cancel
                    </button>
                  </div>
                </>
              )
            )}
          </div>
        </div>
      )}

      {/* Add source dialog: pasted text or a dropped/chosen .md, .txt, or .pdf */}
      {showSourceDialog && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Add source"
            className="panel max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-[24px] p-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:rounded-[20px] sm:p-6"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="eyebrow">Your source</p>
                <h2 className="t-title mt-1">Add source</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowSourceDialog(false)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-stone transition-colors hover:bg-panel-2 hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream"
                aria-label="Close add source"
              >
                ✕
              </button>
            </div>
            <p className="mt-2 text-[13px] leading-[1.5] text-stone">
              Sources stay in this browser with this topic. The teacher uses them to ground its reply and names the source.
            </p>

            <div className="mt-4">
              <label htmlFor="source-name" className="eyebrow">
                Source name (optional)
              </label>
              <input
                id="source-name"
                value={sourceName}
                onChange={(e) => setSourceName(e.target.value)}
                placeholder="Pasted notes"
                disabled={sourceBusy}
                className="mt-2 w-full rounded-[14px] border border-line bg-night-2 px-3 py-2.5 text-[15px] text-cream placeholder:text-stone-dark focus:border-line-strong focus:outline-none disabled:opacity-60"
              />
              <label htmlFor="source-text" className="eyebrow mt-4 block">
                Paste text
              </label>
              <textarea
                id="source-text"
                value={sourceText}
                onChange={(e) => setSourceText(e.target.value)}
                placeholder="Paste notes, a page, or any text…"
                rows={5}
                disabled={sourceBusy}
                className="mt-2 w-full resize-y rounded-[14px] border border-line bg-night-2 px-3 py-2.5 text-[15px] leading-[1.5] text-cream placeholder:text-stone-dark focus:border-line-strong focus:outline-none disabled:opacity-60"
              />
              <button
                type="button"
                onClick={handleAddPastedSource}
                disabled={sourceBusy || !sourceText.trim()}
                className="btn-primary mt-3 w-full"
              >
                Add pasted text
              </button>
            </div>

            <div className="my-5 flex items-center gap-3 text-[12px] text-stone">
              <span className="h-px flex-1 bg-line" aria-hidden="true" />
              or add a file
              <span className="h-px flex-1 bg-line" aria-hidden="true" />
            </div>

            <div
              onDragOver={(e) => {
                if (e.dataTransfer?.types?.includes("Files")) {
                  e.preventDefault()
                  setSourceDragOver(true)
                }
              }}
              onDragLeave={() => setSourceDragOver(false)}
              onDrop={onSourceDrop}
              className={`rounded-[16px] border border-dashed p-4 text-center transition-colors ${
                sourceDragOver ? "border-cream bg-night-2" : "border-line-strong"
              }`}
            >
              <p className="text-[14px] leading-[1.5] text-cream-muted">
                Drop a .md, .txt, or .pdf file here
              </p>
              <button
                type="button"
                onClick={() => sourceFileRef.current?.click()}
                disabled={sourceBusy}
                className="btn-secondary mt-3 min-h-[44px] px-4 text-[13px]"
              >
                Choose file
              </button>
              <p className="mt-2 text-[12px] leading-[1.5] text-stone">
                PDFs are read in this browser. Nothing is uploaded.
              </p>
              <input
                ref={sourceFileRef}
                type="file"
                accept=".md,.txt,.pdf,text/markdown,text/plain,application/pdf"
                className="sr-only"
                aria-label="Choose a source file"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void handleSourceFile(file)
                }}
              />
            </div>

            {sourceBusy && (
              <p role="status" aria-live="polite" className="mt-3 text-[13px] text-stone">
                Reading source…
              </p>
            )}
            {sourceError && (
              <p role="alert" className="mt-3 text-[13px] leading-[1.5] text-[#e08a7a]">
                {sourceError}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Flashcards modal */}
      {showCards && lessonState.cards.length > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Flashcards"
        >
          <div className="panel w-full max-w-md p-6">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="t-title">Flashcards</h3>
              <button
                type="button"
                onClick={() => setShowCards(false)}
                className="flex h-11 w-11 items-center justify-center rounded-full text-stone transition-colors hover:bg-panel-2 hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream"
                aria-label="Close flashcards"
              >
                ✕
              </button>
            </div>

            <button
              type="button"
              onClick={() => setCardFlipped((f) => !f)}
              className="flex min-h-[180px] w-full flex-col items-center justify-center rounded-[18px] bg-night-2 px-5 py-6 text-center transition-colors hover:bg-night"
            >
              <span className="eyebrow mb-2">{cardFlipped ? "Answer" : "Question"}</span>
              <span className="text-[18px] leading-snug text-cream">
                {cardFlipped ? lessonState.cards[cardIndex]?.a : lessonState.cards[cardIndex]?.q}
              </span>
              <span className="mt-4 text-[12px] text-stone-dark">
                {cardFlipped ? "Click to see the question" : "Click to reveal the answer"}
              </span>
            </button>

            <div className="mt-4 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setCardIndex((i) => (i - 1 + lessonState.cards.length) % lessonState.cards.length)
                  setCardFlipped(false)
                }}
                className="btn-secondary px-4 text-[13px]"
              >
                ← Prev
              </button>
              <span className="tabular text-[13px] text-stone">
                {cardIndex + 1} / {lessonState.cards.length}
              </span>
              <button
                type="button"
                onClick={() => {
                  setCardIndex((i) => (i + 1) % lessonState.cards.length)
                  setCardFlipped(false)
                }}
                className="btn-secondary px-4 text-[13px]"
              >
                Next →
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
