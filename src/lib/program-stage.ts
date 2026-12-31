// Server-side staged curriculum prompts. One stage per request, never one big call.
import { freeAIStreamChatCompletion, type FreeAIChatMessage } from "@/lib/ai/freeai-client"

interface AiOptions {
  apiKey?: string
  baseUrl?: string
  model?: string
  teachingMode?: "standard"
  systemPromptOverride?: string
  temperature?: number
  maxTokens?: number
}

function clip(value: unknown): string {
  if (typeof value === "string") return value.trim().slice(0, 4000)
  if (value && typeof value === "object") {
    try {
      return JSON.stringify(value).slice(0, 6000)
    } catch {
      return ""
    }
  }
  return ""
}

const BASE =
  "You are a careful curriculum designer. You never invent standards bodies, fake qualifications or made-up sources. Output ONLY one valid JSON object, with no markdown fences and no text before or after it."

const STAGE_PROMPTS: Record<string, string> = {
  goal: `${BASE}
Task: read the learner's goal request and write back what you understood.
Return JSON:
{"subject":"the subject","startLevel":"beginner|intermediate|advanced","targetLevel":"beginner|intermediate|advanced|professional","why":"short reason they gave, or empty string if none","time":"anything they said about time, or empty string","fuzzy":false,"questions":[]}
If the subject or the target is too vague to plan a real program, set "fuzzy": true and put 1 or 2 short, specific questions in "questions". If the request is already clear (for example "electrical engineering from absolute beginner to advanced professional level"), set "fuzzy": false and "questions": []. Never ask more than 2 questions.`,

  research: `${BASE}
Task: list the subject areas a real program for this goal covers, with the standards, professional bodies or sources that define them. Keep it short (5 to 8 areas). Use ONLY real, well-known names. Give 1 to 2 per area. List bare issuing bodies or well-known sources only (for example IEEE, IEC, ABET, NFPA, a standard textbook or university course subject). Do NOT include numeric standard codes at all. NEVER invent a name.
Return JSON:
{"areas":[{"area":"area name","standards":["real body or source, no code numbers"]}]}`,

  outline: `${BASE}
Task: build the course outline in order. Each course needs a one-line scope, its level, its modules (3 to 6 short module titles), and prerequisite course ids. For a full pathway from beginner to professional use 8 to 10 courses (minimum 6, maximum 12). For a small goal use fewer (3 to 5).
Course ids must be "c1", "c2", ... in the order they should be taught. Prerequisites must refer to ids of courses that come earlier. The first course is foundations; the last is professional-level. Modules are titles only; do not write lesson bodies.
Return JSON:
{"title":"program title","courses":[{"id":"c1","title":"course title","scope":"one line scope","level":"beginner|intermediate|advanced|professional","modules":["module title"],"prerequisites":[],"optional":false}]}`,

  prerequisites: `${BASE}
Task: map what each course needs first using only the course ids given. A course may only require courses that exist. Do not rewrite titles, scopes or modules.
Return JSON:
{"prerequisites":[{"courseId":"c1","requires":[]}]}`,

  placement: `${BASE}
Task: write a short placement check on the FIRST course's basics so a learner who already knows some of it can skip or start further in. Write 3 questions, each with 3 or 4 short options and the zero-based index of the correct option.
Return JSON:
{"questions":[{"id":"q1","question":"...","options":["...","...","..."],"answer":0}]}`,

  course: `${BASE}
Task: update ONE course only. Keep its id. For "more_depth", keep the title and level, deepen the scope and expand to 5 to 8 modules. For "regenerate", write a fresh version of this same course at the same place in the program. Do not change any other course. Lesson bodies are not written; modules are titles only.
Return JSON:
{"course":{"id":"same id","title":"...","scope":"...","level":"...","modules":["..."],"prerequisites":[]}}`,
}

export async function runProgramStage(body: any, aiConfig: AiOptions): Promise<any> {
  const stage = body?.programStage
  const system = STAGE_PROMPTS[stage]
  if (!system) throw new Error("Unknown program stage")
  const context = {
    goalRequest: clip(body?.goalRequest),
    answers: clip(body?.answers),
    goal: clip(body?.goal),
    research: clip(body?.research),
    courses: clip(body?.courses),
    courseId: clip(body?.courseId),
    courseAction: clip(body?.courseAction),
    answersRound: body?.answersRound,
  }
  const user = `${stage === "goal" ? "Goal request" : "Context"}:\n${JSON.stringify(context)}\nReturn only the JSON object for the ${stage} stage.`
  const messages: FreeAIChatMessage[] = [{ role: "user", content: user }]
  const maxTokens =
    stage === "outline" ? 1400 : stage === "research" ? 800 : stage === "course" ? 800 : 600
  let full = ""
  for await (const delta of freeAIStreamChatCompletion(messages, {
    teachingMode: "standard",
    systemPromptOverride: system,
    temperature: 0.2,
    maxTokens,
    ...aiConfig,
  })) {
    full += delta
  }
  return {
    choices: [{ message: { role: "assistant", content: full } }],
    stage,
  }
}
