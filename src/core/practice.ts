export const DAY_MS = 24 * 60 * 60_000

// A result within this many days of seeing the answer, or of a counted grade of the same problem,
// is practice; 0 turns practice off.
export const PRACTICE_DAY_CHOICES = [0, 1, 3, 7, 30] as const
type PracticeDays = (typeof PRACTICE_DAY_CHOICES)[number]
export const DEFAULT_PRACTICE_DAYS: PracticeDays = 3

// Off means off, even for a time ahead of now after the clock stepped back.
export const withinWindow = (at: number | undefined, days: number, now: number): boolean =>
  at !== undefined && days > 0 && now - at < days * DAY_MS
