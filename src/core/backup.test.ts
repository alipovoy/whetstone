import { describe, expect, it } from 'vitest'
import { makeProblem } from '@/test-fixtures'
import { startAttempt } from './attempt'
import { backupText, leaveOut, planImport, problemsToCheck, type Saved } from './backup'
import { topicFromFile, type TopicRecord } from './topics'

const topic = (id: string, updated: number, problems = [makeProblem()]): TopicRecord => ({
  ...topicFromFile(
    {
      topic: { id, name: id, concepts: [{ id: 'c', name: 'C', group: 'G' }] },
      problems,
      questions: [],
    },
    0,
  ),
  updated_at: updated,
})
const attempt = startAttempt(crypto.randomUUID(), 't', makeProblem(), '', 5)
const appearance = { theme: 'dark', scheme: 'mint' }
const empty: Saved = { topics: [], attempts: [], quizzes: [] }

const plan = (saved: Saved, from: Saved) => {
  const result = planImport(backupText(from, appearance), saved)
  if ('error' in result) throw new Error(result.error)
  return result
}

describe('planImport', () => {
  it('reads back what was exported', () => {
    const exported: Saved = { topics: [topic('t', 1)], attempts: [attempt], quizzes: [] }
    expect(plan(empty, exported)).toEqual({
      topics: { added: exported.topics, updated: [], skipped: 0 },
      attempts: { added: [attempt], updated: [], skipped: 0 },
      quizzes: { added: [], updated: [], skipped: 0 },
      appearance,
    })
  })

  it('updates a saved record only from a newer one', () => {
    const saved: Saved = { ...empty, topics: [topic('old', 1), topic('same', 2), topic('new', 3)] }
    const from: Saved = { ...empty, topics: [topic('old', 2), topic('same', 2), topic('new', 1)] }
    const { topics } = plan(saved, from)
    expect(topics.updated.map((t) => t.id)).toEqual(['old'])
    expect(topics.added).toEqual([])
    expect(topics.skipped).toBe(2)
  })

  it('skips a record it cannot read', () => {
    const text = backupText(
      { ...empty, attempts: [{ ...attempt, version: 99 }, attempt] as Saved['attempts'] },
      appearance,
    )
    const result = planImport(text, empty)
    expect(result).toMatchObject({ attempts: { added: [attempt], skipped: 1 } })
  })

  it('refuses a file that is not an export', () => {
    expect(planImport('{', empty)).toEqual({ error: 'The file is not JSON.' })
    expect(planImport(JSON.stringify({ app: 'whetstone', version: 2 }), empty)).toEqual({
      error: 'The file is not a Whetstone export of this version.',
    })
  })
})

describe('problemsToCheck', () => {
  it('checks the problems that differ from those saved in their topic', () => {
    const same = makeProblem({ id: 'same' })
    const changed = makeProblem({ id: 'changed' })
    const saved = [topic('t', 1, [same, changed])]
    const edited = { ...changed, reference_solution: 'def f(): return 2' }
    const imported = plan(
      { ...empty, topics: saved },
      { ...empty, topics: [topic('t', 2, [same, edited]), topic('u', 1, [same])] },
    )
    expect(problemsToCheck(imported, saved).map((c) => [c.topic.id, c.problem.id])).toEqual([
      ['u', 'same'],
      ['t', 'changed'],
    ])
  })
})

describe('leaveOut', () => {
  it('drops the failed problems and the concepts only they used', () => {
    const kept = makeProblem({ id: 'kept' })
    const failed = makeProblem({ id: 'failed', concepts: ['d'] })
    const record = {
      ...topic('t', 1, [kept, failed]),
      concepts: [
        { id: 'c', name: 'C', group: 'G' },
        { id: 'd', name: 'D', group: 'G' },
      ],
    }
    const imported = plan(empty, { ...empty, topics: [record] })
    const [left] = leaveOut(imported, [{ topic: record, problem: failed }], []).topics.added
    expect(left.problems.map((p) => p.id)).toEqual(['kept'])
    expect(left.concepts.map((c) => c.id)).toEqual(['c'])
  })

  it('keeps the saved copy of a problem whose new copy fails, with its concepts', () => {
    const working = makeProblem({ id: 'p', concepts: ['d'] })
    const savedTopic = {
      ...topic('t', 1, [working]),
      concepts: [{ id: 'd', name: 'D', group: 'G' }],
    }
    const broken = { ...working, concepts: ['c'], reference_solution: 'def f(): return 2' }
    const newer = topic('t', 2, [broken])
    const imported = plan({ ...empty, topics: [savedTopic] }, { ...empty, topics: [newer] })
    const [left] = leaveOut(imported, [{ topic: newer, problem: broken }], [savedTopic]).topics
      .updated
    expect(left.problems).toEqual([working])
    expect(left.concepts.map((c) => c.id)).toEqual(['d'])
  })
})
