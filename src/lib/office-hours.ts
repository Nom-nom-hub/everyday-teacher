// Weekly office hours booking, kept in this browser only. No email, no push
// notification, and no server call. Missing a review is fine: it waits.

export const OFFICE_WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const

export const OFFICE_DURATIONS = [15, 30, 45, 60] as const

export const OFFICE_HOURS_KEY = "everyday-teacher:office-hours"
export const OFFICE_HOURS_EVENT = "everyday-teacher:office-hours-changed"

export interface OfficeHoursBooking {
  dayOfWeek: number
  time: string
  durationMinutes: number
  createdAt: number
  // Timestamp of the last review the learner opened.
  lastReviewedAt?: number
  // The weekly occurrence already handed to the learner. Never nags twice.
  handledOccurrence?: number
}

function cleanTime(value: unknown): string {
  if (typeof value !== "string") return ""
  const match = value.trim().match(/^(\d{1,2}):(\d{2})$/)
  if (!match) return ""
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (!Number.isInteger(hours) || hours < 0 || hours > 23) return ""
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 59) return ""
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`
}

export function normalizeOfficeHours(input: any): OfficeHoursBooking | null {
  if (!input || typeof input !== "object") return null
  const day = Number(input.dayOfWeek)
  const time = cleanTime(input.time)
  const duration = Number(input.durationMinutes)
  if (!Number.isInteger(day) || day < 0 || day > 6 || !time) return null
  if (!(OFFICE_DURATIONS as readonly number[]).includes(duration)) return null
  const booking: OfficeHoursBooking = {
    dayOfWeek: day,
    time,
    durationMinutes: duration,
    createdAt:
      typeof input.createdAt === "number" && Number.isFinite(input.createdAt) ? input.createdAt : Date.now(),
  }
  if (typeof input.lastReviewedAt === "number" && Number.isFinite(input.lastReviewedAt)) {
    booking.lastReviewedAt = input.lastReviewedAt
  }
  if (typeof input.handledOccurrence === "number" && Number.isFinite(input.handledOccurrence)) {
    booking.handledOccurrence = input.handledOccurrence
  }
  return booking
}

export function loadOfficeHours(): OfficeHoursBooking | null {
  if (typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(OFFICE_HOURS_KEY)
    if (!raw) return null
    return normalizeOfficeHours(JSON.parse(raw))
  } catch {
    return null
  }
}

export function saveOfficeHours(booking: OfficeHoursBooking): OfficeHoursBooking | null {
  const normalized = normalizeOfficeHours(booking)
  if (!normalized) return null
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(OFFICE_HOURS_KEY, JSON.stringify(normalized))
      window.dispatchEvent(new Event(OFFICE_HOURS_EVENT))
    } catch {
      // Storage may be full or disabled. Nothing is sent anywhere.
    }
  }
  return normalized
}

export function clearOfficeHours(): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.removeItem(OFFICE_HOURS_KEY)
    window.dispatchEvent(new Event(OFFICE_HOURS_EVENT))
  } catch {
    // Nothing to clear.
  }
}

function timeParts(time: string): { hours: number; minutes: number } | null {
  const match = cleanTime(time).match(/^(\d{2}):(\d{2})$/)
  if (!match) return null
  return { hours: Number(match[1]), minutes: Number(match[2]) }
}

// The next scheduled occurrence after `from`.
export function nextOfficeHoursAt(booking: OfficeHoursBooking, from = Date.now()): number {
  const parts = timeParts(booking.time)
  if (!parts) return from
  const candidate = new Date(from)
  candidate.setHours(parts.hours, parts.minutes, 0, 0)
  const dayDelta = (booking.dayOfWeek - candidate.getDay() + 7) % 7
  candidate.setDate(candidate.getDate() + dayDelta)
  if (candidate.getTime() <= from) candidate.setDate(candidate.getDate() + 7)
  return candidate.getTime()
}

// The most recent scheduled occurrence at or before `now`, but never before
// the booking was made. Null when the booking has not arrived yet.
export function latestOfficeHoursOccurrence(
  booking: OfficeHoursBooking,
  now = Date.now()
): number | null {
  const parts = timeParts(booking.time)
  if (!parts) return null
  const candidate = new Date(now)
  candidate.setHours(parts.hours, parts.minutes, 0, 0)
  const dayDelta = (candidate.getDay() - booking.dayOfWeek + 7) % 7
  candidate.setDate(candidate.getDate() - dayDelta)
  let latest = candidate.getTime()
  if (latest > now) {
    candidate.setDate(candidate.getDate() - 7)
    latest = candidate.getTime()
  }
  if (latest < booking.createdAt) return null
  return latest
}

export function officeHoursDueOccurrence(
  booking: OfficeHoursBooking | null | undefined,
  now = Date.now()
): number | null {
  if (!booking) return null
  const latest = latestOfficeHoursOccurrence(booking, now)
  if (latest === null) return null
  if (booking.handledOccurrence === latest) return null
  return latest
}

export function isOfficeHoursDue(
  booking: OfficeHoursBooking | null | undefined,
  now = Date.now()
): boolean {
  return officeHoursDueOccurrence(booking, now) !== null
}

// Opening the review marks the current occurrence handled once. The next
// weekly occurrence arrives after seven days; it never nags more than once.
export function acknowledgeOfficeHoursOccurrence(now = Date.now()): OfficeHoursBooking | null {
  const booking = loadOfficeHours()
  if (!booking) return null
  const due = officeHoursDueOccurrence(booking, now)
  if (due === null) return booking
  return saveOfficeHours({ ...booking, lastReviewedAt: now, handledOccurrence: due })
}

export function formatOfficeHoursDay(booking: Pick<OfficeHoursBooking, "dayOfWeek">): string {
  return OFFICE_WEEKDAYS[booking.dayOfWeek] ?? "Sunday"
}

export function formatOfficeHoursTime(time: string): string {
  const parts = timeParts(time)
  if (!parts) return time
  const date = new Date(2000, 0, 1, parts.hours, parts.minutes)
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
}

export function formatOfficeHoursDate(timestamp: number): string {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ""
  return `${date.toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  })} at ${date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`
}
