import { beforeEach, describe, expect, it } from "vitest"
import {
  acknowledgeOfficeHoursOccurrence,
  isOfficeHoursDue,
  latestOfficeHoursOccurrence,
  loadOfficeHours,
  nextOfficeHoursAt,
  normalizeOfficeHours,
  OFFICE_HOURS_KEY,
  officeHoursDueOccurrence,
  saveOfficeHours,
} from "@/lib/office-hours"
import { buildTodayPlan } from "@/lib/today"

describe("weekly office hours", () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it("computes the next slot and waits until it arrives", () => {
    const now = new Date(2026, 11, 31, 11, 58, 0, 0).getTime() // Thursday 11:58
    const booking = normalizeOfficeHours({
      dayOfWeek: 4,
      time: "12:00",
      durationMinutes: 30,
      createdAt: now,
    })!
    expect(nextOfficeHoursAt(booking, now)).toBe(new Date(2026, 11, 31, 12, 0, 0, 0).getTime())
    expect(isOfficeHoursDue(booking, now)).toBe(false)

    const dueAt = new Date(2026, 11, 31, 12, 1, 0, 0).getTime()
    expect(officeHoursDueOccurrence(booking, dueAt)).toBe(new Date(2026, 11, 31, 12, 0, 0, 0).getTime())
    expect(isOfficeHoursDue(booking, dueAt)).toBe(true)
    // A missed review waits instead of disappearing.
    expect(isOfficeHoursDue(booking, dueAt + 60 * 60 * 1000)).toBe(true)
  })

  it("hands the review over once and waits for next week", () => {
    const created = new Date(2026, 11, 31, 11, 58, 0, 0).getTime()
    const booking = saveOfficeHours({
      dayOfWeek: 4,
      time: "12:00",
      durationMinutes: 30,
      createdAt: created,
    })!
    const dueAt = new Date(2026, 11, 31, 12, 1, 0, 0).getTime()
    const acknowledged = acknowledgeOfficeHoursOccurrence(dueAt)!
    expect(acknowledged.lastReviewedAt).toBe(dueAt)
    expect(isOfficeHoursDue(acknowledged, dueAt + 1000)).toBe(false)
    expect(isOfficeHoursDue(acknowledged, dueAt + 7 * 24 * 60 * 60 * 1000)).toBe(true)
    expect(loadOfficeHours()?.handledOccurrence).toBe(new Date(2026, 11, 31, 12, 0, 0, 0).getTime())
  })

  it("shows the due office hours review first on the Today card", () => {
    const now = new Date(2026, 11, 31, 12, 1, 0, 0).getTime()
    const booking = {
      dayOfWeek: 4,
      time: "12:00",
      durationMinutes: 30,
      createdAt: new Date(2026, 11, 31, 11, 58, 0, 0).getTime(),
    }
    const plan = buildTodayPlan([], {}, now, booking)
    expect(plan).toMatchObject({
      kind: "office_hours",
      line: "Your office hours review is ready.",
      buttonLabel: "Open review",
      href: "/?office=1",
    })
    const before = buildTodayPlan([], {}, now - 5 * 60 * 1000, booking)
    expect(before.kind).toBe("none")
  })

  it("ignores invalid bookings", () => {
    expect(normalizeOfficeHours({ dayOfWeek: 9, time: "25:00", durationMinutes: 30 })).toBeNull()
    expect(normalizeOfficeHours({ dayOfWeek: 1, time: "09:30", durationMinutes: 20 })).toBeNull()
    expect(window.localStorage.getItem(OFFICE_HOURS_KEY)).toBeNull()
    expect(latestOfficeHoursOccurrence({ dayOfWeek: 1, time: "09:30", durationMinutes: 30, createdAt: 10 }, 5)).toBeNull()
  })
})
