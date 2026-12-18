import { describe, expect, it } from 'vitest'
import type { Topic } from '@/content/schema'
import { makeProblem } from '@/test-fixtures'
import {
  AttemptSchema,
  carryOver,
  formatClock,
  gradeAttempt,
  isPractice,
  openAttempt,
  problemAttempts,
  remainingMs,
  startAttempt,
  type Attempt,
  type GradedTest,
} from './attempt'
import { DAY_MS } from './practice'

const topic: Topic = {
  id: 't',
  name: 'Topic',
  concepts: [{ id: 'c', name: 'Concept', group: 'G' }],
}

const problem = makeProblem({ difficulty: 'Medium' })

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const test = (name: string, passed: boolean): GradedTest => ({ name, doc: '', passed, stdout: '' })
const allPass = { tests: [test('test_a', true), test('test_b', true)], loaded: true }

describe('startAttempt', () => {
  it('starts with the code given, no hints and the time limit of the difficulty', () => {
    const attempt = startAttempt(uuid(1), 't', problem, 'code', 1000)
    expect(attempt).toMatchObject({
      problem: 'p',
      code: 'code',
      hints_used: 0,
      elapsed_ms: 0,
      limit_ms: 30 * 60_000,
      started_at: 1000,
    })
    expect(AttemptSchema.safeParse(attempt).success).toBe(true)
  })
})

describe('gradeAttempt', () => {
  const start = startAttempt(uuid(1), 't', problem, 'code', 0)

  it('caps the score by the hints used and keeps a copy of what was asked', () => {
    const graded = gradeAttempt({ ...start, hints_used: 2 }, topic, problem, allPass, 5000)
    expect(graded.grade).toMatchObject({
      at: 5000,
      code_score: 100,
      hint_cap: 75,
      score: 75,
      asked: {
        topic_name: 'Topic',
        concepts: [{ id: 'c', name: 'Concept' }],
        tests: problem.tests,
        visible_tests: ['test_a'],
        hints: ['h1', 'h2'],
      },
    })
    expect(AttemptSchema.safeParse(graded).success).toBe(true)
  })

  it('keeps the lower code score under the cap', () => {
    const input = { tests: [test('test_a', true), test('test_b', false)], loaded: true }
    const graded = gradeAttempt({ ...start, hints_used: 1 }, topic, problem, input, 1)
    expect(graded.grade).toMatchObject({ code_score: 50, hint_cap: 90, score: 50 })
  })

  it('scores 0 when the code did not load', () => {
    const input = { tests: [], error: 'Timed out', loaded: false }
    expect(gradeAttempt(start, topic, problem, input, 1).grade).toMatchObject({
      score: 0,
      error: 'Timed out',
    })
  })
})

describe('openAttempt', () => {
  it('keeps an open attempt and replaces a graded one with a new attempt from its code', () => {
    const open = { ...startAttempt(uuid(1), 't', problem, 'code', 0), hints_used: 2 }
    expect(openAttempt(open, problem, uuid(2), 9)).toBe(open)
    const next = openAttempt(gradeAttempt(open, topic, problem, allPass, 5), problem, uuid(2), 9)
    expect(next).toMatchObject({ id: uuid(2), code: 'code', hints_used: 0, started_at: 9 })
    expect(next.grade).toBeUndefined()
  })
})

describe('isPractice', () => {
  const now = 10 * DAY_MS
  const current = startAttempt(uuid(1), 't', problem, '', now - 1)
  const earlier = (at: number, change: Partial<Attempt> = {}, practice = false) => ({
    ...gradeAttempt(
      startAttempt(uuid(2), 't', problem, '', 0),
      topic,
      problem,
      { ...allPass, practice },
      at,
    ),
    ...change,
  })

  it.each<[string, Attempt[], Partial<Attempt>, boolean]>([
    ['counts the first grade', [], {}, false],
    [
      'is practice after opening the reference',
      [],
      { reference_opened_at: now - 3 * DAY_MS + 1 },
      true,
    ],
    [
      'counts once the reference was opened a window ago',
      [],
      { reference_opened_at: now - 3 * DAY_MS },
      false,
    ],
    [
      'is practice after opening the reference on an earlier attempt',
      [earlier(now - 5 * DAY_MS, { reference_opened_at: now - DAY_MS })],
      {},
      true,
    ],
    ['is practice after a counted grade', [earlier(now - 3 * DAY_MS + 1)], {}, true],
    ['counts once the counted grade is a window old', [earlier(now - 3 * DAY_MS)], {}, false],
    ['counts after a practice grade', [earlier(now - DAY_MS, {}, true)], {}, false],
    [
      'ignores the saved copy of the current attempt',
      [earlier(now - DAY_MS, { id: current.id })],
      {},
      false,
    ],
    [
      'counts after a grade and opening of another problem',
      [earlier(now - DAY_MS, { problem: 'q', reference_opened_at: now - DAY_MS })],
      {},
      false,
    ],
    [
      'counts after a grade and opening of the same problem in another topic',
      [earlier(now - DAY_MS, { topic: 'other', reference_opened_at: now - DAY_MS })],
      {},
      false,
    ],
  ])('%s', (_, attempts, change, practice) => {
    expect(isPractice(attempts, { ...current, ...change }, 3, now)).toBe(practice)
  })

  it('takes the window given, and 0 is off even for a reference opened ahead of now', () => {
    const graded = [earlier(now - 3 * DAY_MS)]
    expect(isPractice(graded, current, 7, now)).toBe(true)
    expect(isPractice(graded, current, 1, now)).toBe(false)
    expect(isPractice([], { ...current, reference_opened_at: now + DAY_MS }, 0, now)).toBe(false)
  })
})

describe('carryOver', () => {
  const failed = { tests: [test('test_a', true), test('test_b', false)], loaded: true }
  const graded = gradeAttempt(startAttempt(uuid(1), 't', problem, '', 0), topic, problem, failed, 1)
  const open = (n: number, change: Partial<Attempt> = {}) => ({
    ...startAttempt(uuid(n), 't', problem, '', 2),
    ...change,
  })

  it('moves the latest opening to the graded attempt, unless it has a later one', () => {
    const removed = [open(2, { reference_opened_at: 5 }), open(3, { reference_opened_at: 7 })]
    expect(carryOver([...removed, open(4)], graded, 9)).toEqual({
      ...graded,
      reference_opened_at: 7,
      updated_at: 9,
    })
    expect(carryOver(removed, { ...graded, reference_opened_at: 8 }, 9)).toBeUndefined()
  })

  it('marks the graded attempt as having shown the concepts, keeping its own hints', () => {
    expect(carryOver([open(2, { hints_used: 2 }), open(3)], graded, 9)).toEqual({
      ...graded,
      concepts_shown: true,
      updated_at: 9,
    })
    expect(
      carryOver([open(2, { hints_used: 1 })], { ...graded, concepts_shown: true }, 9),
    ).toBeUndefined()
  })

  it('changes nothing without a graded attempt or anything shown', () => {
    const shown = open(2, { hints_used: 1, reference_opened_at: 5 })
    expect(carryOver([shown], undefined, 9)).toBeUndefined()
    expect(carryOver([open(3)], graded, 9)).toBeUndefined()
  })
})

describe('AttemptSchema', () => {
  const graded = gradeAttempt(
    startAttempt(uuid(1), 't', problem, '', 0),
    topic,
    problem,
    allPass,
    5,
  )

  it.each([
    ['another version', { version: 1 }],
    ['an id that is not a UUID', { id: 'a1' }],
    ['a score that does not follow from its parts', { grade: { ...graded.grade!, score: 90 } }],
    ['hints copied that differ from hints used', { hints_used: 1 }],
  ])('rejects %s', (_, change) => {
    expect(AttemptSchema.safeParse({ ...graded, ...change }).success).toBe(false)
  })

  it('reads a saved grade even after the content rules change', () => {
    const asked = {
      ...graded.grade!.asked,
      difficulty: 'Expert',
      concepts: [{ id: 'gone', name: 'Gone' }],
    }
    expect(AttemptSchema.safeParse({ ...graded, grade: { ...graded.grade!, asked } }).success).toBe(
      true,
    )
  })
})

describe('time', () => {
  it('counts down and stops at zero', () => {
    const attempt = startAttempt(uuid(1), 't', problem, 'code', 0)
    expect(formatClock(remainingMs({ ...attempt, elapsed_ms: 61_500 }))).toBe('28:59')
    expect(formatClock(remainingMs({ ...attempt, elapsed_ms: 31 * 60_000 }))).toBe('0:00')
  })
})

describe('finding attempts', () => {
  const at = (n: number, topicId: string, problemId: string, updated: number, graded = false) => {
    const attempt = startAttempt(uuid(n), topicId, { ...problem, id: problemId }, '', 0)
    const result: Attempt = graded
      ? gradeAttempt(attempt, topic, problem, allPass, updated)
      : { ...attempt, updated_at: updated }
    return result
  }
  const attempts = [
    at(1, 't', 'p', 10, true),
    at(2, 't', 'p', 20),
    at(3, 't', 'q', 30, true),
    at(4, 't', 'r', 5),
    at(5, 'other', 'p', 40, true),
  ]

  it('finds the latest attempt and the last graded one of a problem in its topic', () => {
    const attemptsOf = problemAttempts(attempts)
    expect(attemptsOf('t', 'p').latest?.id).toBe(uuid(2))
    expect(attemptsOf('t', 'p').graded?.id).toBe(uuid(1))
    expect(attemptsOf('t', 'r').graded).toBeUndefined()
  })

  it('earns the concepts once any attempt solved the problem or showed them by a hint', () => {
    const failed = gradeAttempt(
      startAttempt(uuid(8), 't', { ...problem, id: 'f' }, '', 0),
      topic,
      problem,
      { tests: [test('test_a', false), test('test_b', false)], loaded: true },
      1,
    )
    const attemptsOf = problemAttempts([
      ...attempts,
      { ...at(6, 't', 's', 1), hints_used: 1 },
      { ...at(7, 't', 'u', 1), concepts_shown: true },
      failed,
    ])
    expect(attemptsOf('t', 'p').conceptsEarned).toBe(true)
    expect(attemptsOf('t', 's').conceptsEarned).toBe(true)
    expect(attemptsOf('t', 'u').conceptsEarned).toBe(true)
    expect(attemptsOf('t', 'r').conceptsEarned).toBe(false)
    expect(attemptsOf('t', 'f').conceptsEarned).toBe(false)
  })
})
