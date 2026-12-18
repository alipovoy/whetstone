import { z } from 'zod'
import { conceptRefs, type Difficulty, type Problem, type Topic } from '@/content/schema'
import { withinWindow } from './practice'
import { codingScore, hintCap, SOLVED_SCORE } from './scoring'
import { itemKey } from './topics'

// Bumped when the stored shape changes; records of another version are skipped, not migrated.
const ATTEMPT_VERSION = 2

const MINUTE_MS = 60_000

const TIME_LIMIT_MS: Record<Difficulty, number> = {
  Easy: 15 * MINUTE_MS,
  Medium: 30 * MINUTE_MS,
  Hard: 45 * MINUTE_MS,
}

// The stored shape is frozen per version and deliberately looser than the content rules, so a
// change to what can be served never makes saved work unreadable.
const time = z.number().int().min(0)
const score = z.number().int().min(0).max(100)

const AskedSchema = z.object({
  topic_name: z.string(),
  concepts: z.array(z.object({ id: z.string(), name: z.string() })),
  language: z.string(),
  difficulty: z.string(),
  wording: z.object({
    title: z.string(),
    statement: z.string(),
    examples: z.array(
      z.object({ input: z.string(), output: z.string(), explanation: z.string().optional() }),
    ),
    constraints: z.array(z.string()),
  }),
  tests: z.string(),
  visible_tests: z.array(z.string()),
  hints: z.array(z.string()),
})

const GradedTestSchema = z.object({
  name: z.string(),
  doc: z.string(),
  passed: z.boolean(),
  message: z.string().optional(),
  stdout: z.string(),
})

const GradeSchema = z.object({
  at: time,
  asked: AskedSchema,
  tests: z.array(GradedTestSchema),
  error: z.string().optional(),
  code_score: score,
  hint_cap: score,
  score,
  practice: z.literal(true).optional(),
})

export const AttemptSchema = z
  .object({
    version: z.literal(ATTEMPT_VERSION),
    id: z.uuid(),
    topic: z.string(),
    problem: z.string(),
    started_at: time,
    updated_at: time,
    code: z.string(),
    hints_used: z.number().int().min(0).max(3),
    elapsed_ms: time,
    limit_ms: time,
    reference_opened_at: time.optional(),
    concepts_shown: z.literal(true).optional(),
    grade: GradeSchema.optional(),
  })
  .superRefine((a, ctx) => {
    // Only rules that hold by construction: clock order is not checked, as clocks can step back.
    const issue = (message: string) => ctx.addIssue({ code: 'custom', message })
    const g = a.grade
    if (!g) return
    if (g.score !== Math.min(g.code_score, g.hint_cap)) issue('score is not the capped code score')
    if (g.asked.hints.length !== a.hints_used) issue('the hints copied differ from hints_used')
  })

export type Attempt = z.infer<typeof AttemptSchema>
export type Grade = z.infer<typeof GradeSchema>
export type GradedTest = z.infer<typeof GradedTestSchema>

interface GradeInput {
  tests: GradedTest[]
  error?: string
  loaded: boolean
  practice?: boolean
}

export function startAttempt(
  attemptId: string,
  topic: string,
  problem: Problem,
  code: string,
  now: number,
): Attempt {
  return {
    version: ATTEMPT_VERSION,
    id: attemptId,
    topic,
    problem: problem.id,
    started_at: now,
    updated_at: now,
    code,
    hints_used: 0,
    elapsed_ms: 0,
    limit_ms: TIME_LIMIT_MS[problem.difficulty],
  }
}

// A graded attempt is closed: changing it starts a new attempt from its code.
export function openAttempt(
  attempt: Attempt,
  problem: Problem,
  newId: string,
  now: number,
): Attempt {
  return attempt.grade ? startAttempt(newId, attempt.topic, problem, attempt.code, now) : attempt
}

export const passedCount = (tests: { passed: boolean }[]) => tests.filter((t) => t.passed).length

export function gradeAttempt(
  attempt: Attempt,
  topic: Topic,
  problem: Problem,
  input: GradeInput,
  now: number,
): Attempt {
  const passed = passedCount(input.tests)
  const code_score = codingScore({ passed, total: input.tests.length, loaded: input.loaded })
  const hint_cap = hintCap(attempt.hints_used)
  return {
    ...attempt,
    updated_at: now,
    grade: {
      at: now,
      asked: {
        topic_name: topic.name,
        concepts: conceptRefs(topic, problem.concepts),
        language: problem.language,
        difficulty: problem.difficulty,
        wording: problem.wordings[0],
        tests: problem.tests,
        visible_tests: problem.visible_tests,
        hints: problem.hints.slice(0, attempt.hints_used),
      },
      tests: input.tests,
      error: input.error,
      code_score,
      hint_cap,
      score: Math.min(code_score, hint_cap),
      practice: input.practice || undefined,
    },
  }
}

// A grade within the window after seeing the reference, or after a counted grade of the problem,
// is practice. Decided at grade time. A practice grade does not extend the window, so a problem
// graded daily still counts once per window. `current` is passed apart because its saved copy in
// `attempts` may be behind it.
export function isPractice(
  attempts: Attempt[],
  current: Attempt,
  practiceDays: number,
  now: number,
): boolean {
  const recent = (at: number | undefined) => withinWindow(at, practiceDays, now)
  const others = attempts.filter(
    (a) => a.topic === current.topic && a.problem === current.problem && a.id !== current.id,
  )
  return (
    [current, ...others].some((a) => recent(a.reference_opened_at)) ||
    others.some((a) => a.grade && !a.grade.practice && recent(a.grade.at))
  )
}

// Discarding attempts keeps what they showed: when the reference was last opened, and that a hint
// showed the concepts. Both move to the latest graded attempt, which exists whenever the reference
// is shown; its own hints stay, as its score and report rest on them. Undefined when nothing changes.
export function carryOver(
  removed: Attempt[],
  graded: Attempt | undefined,
  now: number,
): Attempt | undefined {
  if (!graded) return undefined
  const opened = Math.max(...removed.map((a) => a.reference_opened_at ?? -1))
  const reference = opened > (graded.reference_opened_at ?? -1)
  const concepts = removed.some(earnsConcepts) && !earnsConcepts(graded)
  if (!reference && !concepts) return undefined
  return {
    ...graded,
    ...(reference && { reference_opened_at: opened }),
    ...(concepts && { concepts_shown: true as const }),
    updated_at: now,
  }
}

export function remainingMs(attempt: Attempt): number {
  return attempt.limit_ms - attempt.elapsed_ms
}

export function formatClock(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

// Hidden concepts show once any attempt of the problem solved it or opened a hint.
export const earnsConcepts = (attempt: Attempt) =>
  attempt.hints_used > 0 || attempt.concepts_shown || (attempt.grade?.score ?? 0) >= SOLVED_SCORE

// The latest attempt of each problem, its latest graded one and whether any earned its concepts,
// found in one pass over them.
export function problemAttempts(
  attempts: Attempt[],
): (
  topic: string,
  problem: string,
) => { latest?: Attempt; graded?: Attempt; conceptsEarned: boolean } {
  const latest = new Map<string, Attempt>()
  const graded = new Map<string, Attempt>()
  const earned = new Set<string>()
  const keep = (newest: Map<string, Attempt>, key: string, attempt: Attempt) => {
    const kept = newest.get(key)
    if (!kept || attempt.updated_at > kept.updated_at) newest.set(key, attempt)
  }
  for (const attempt of attempts) {
    const key = itemKey(attempt.topic, attempt.problem)
    keep(latest, key, attempt)
    if (attempt.grade) keep(graded, key, attempt)
    if (earnsConcepts(attempt)) earned.add(key)
  }
  return (topic, problem) => {
    const key = itemKey(topic, problem)
    return { latest: latest.get(key), graded: graded.get(key), conceptsEarned: earned.has(key) }
  }
}
