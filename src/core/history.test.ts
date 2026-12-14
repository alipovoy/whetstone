import { describe, expect, it } from 'vitest'
import type { Topic } from '@/content/schema'
import { makeProblem, makeQuestion } from '@/test-fixtures'
import { gradeAttempt, startAttempt } from './attempt'
import { HISTORY_STATUSES, historyEntries, outdatedWork } from './history'
import { startQuiz } from './quiz'
import { applicableFilter, filterEntries } from './problems'

const topic: Topic = {
  id: 'algo',
  name: 'Algorithms',
  concepts: [{ id: 'stacks', name: 'Stacks', group: 'Linear' }],
}

const problem = makeProblem({ id: 'brackets', concepts: ['stacks'], title: 'Balanced brackets' })

const graded = (id: string, passed: boolean, at: number) =>
  gradeAttempt(
    startAttempt(id, topic.id, problem, 'x', at),
    topic,
    problem,
    { tests: [{ name: 'test_a', doc: '', passed, stdout: '' }], loaded: true },
    at,
  )

describe('historyEntries', () => {
  it('lists graded attempts newest first, solved at 90 or more', () => {
    const open = startAttempt('open', topic.id, problem, 'x', 9)
    const entries = historyEntries([topic], [graded('old', true, 1), open, graded('new', false, 5)])
    expect(entries.map((e) => [e.attempt.id, e.status, e.grade.score])).toEqual([
      ['new', 'needs-work', 0],
      ['old', 'solved', 100],
    ])
    expect(entries[0]).toMatchObject({
      topic: { id: 'algo', name: 'Algorithms' },
      title: 'Balanced brackets',
      concepts: [{ name: 'Stacks', area: 'Linear' }],
      difficulty: 'Easy',
    })
  })

  it('reads a deleted topic from the grade, without an area', () => {
    const [entry] = historyEntries([], [graded('a', true, 1)])
    expect(entry).toMatchObject({
      topic: { id: 'algo', name: 'Algorithms' },
      concepts: [{ name: 'Stacks', area: undefined }],
    })
  })

  it('takes the problem filters', () => {
    const entries = historyEntries([topic], [graded('a', true, 1), graded('b', false, 2)])
    expect(filterEntries(entries, { status: 'solved', search: 'stacks' })).toEqual([entries[1]])
    expect(filterEntries(entries, { offConcepts: ['Graphs'], difficulty: 'Medium' })).toEqual([])
  })

  it('drops a status from the address that no graded attempt can have', () => {
    const entries = historyEntries([topic], [graded('a', true, 1)])
    expect(applicableFilter({ status: 'in-progress' }, entries, HISTORY_STATUSES)).toEqual({})
    expect(applicableFilter({ status: 'solved' }, entries, HISTORY_STATUSES)).toEqual({
      status: 'solved',
    })
  })
})

describe('outdatedWork', () => {
  // As the built-in topic was, with a concept the content has since retired.
  const older: Topic = {
    id: 'object-oriented-design',
    name: 'Object-oriented design',
    concepts: [
      { id: 'behavioural-patterns', name: 'Behavioural patterns', group: 'Patterns' },
      { id: 'classes', name: 'Classes', group: 'Basics' },
    ],
  }
  const current: Topic = {
    ...older,
    concepts: [
      { id: 'behavioral-patterns', name: 'Behavioral patterns', group: 'Patterns' },
      { id: 'classes', name: 'Classes', group: 'Basics' },
    ],
  }
  const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`
  const solved = (n: number, on: Topic, concepts: string[]) => {
    const asked = makeProblem({ id: `p${n}`, concepts })
    return gradeAttempt(
      startAttempt(id(n), on.id, asked, 'x', 1),
      on,
      asked,
      { tests: [{ name: 'test_a', doc: '', passed: true, stdout: '' }], loaded: true },
      2,
    )
  }
  const quiz = (n: number, on: Topic, concepts: string[]) =>
    startQuiz(
      id(n),
      {
        questions: [{ topic: on, question: makeQuestion({ id: `q${n}`, concepts }) }],
        timed: false,
      },
      1,
    )

  it('finds work that names a retired concept its topic no longer has', () => {
    const attempts = [
      solved(1, older, ['behavioural-patterns']),
      solved(2, older, ['classes']),
      startAttempt(id(3), older.id, makeProblem({ concepts: ['behavioural-patterns'] }), 'x', 1),
    ]
    const quizzes = [
      quiz(4, older, ['classes', 'behavioural-patterns']),
      quiz(5, older, ['classes']),
    ]
    expect(outdatedWork([current], attempts, quizzes)).toEqual({
      attempts: [id(1)],
      quizzes: [id(4)],
    })
  })

  it('keeps work current while its topic has the concept, and in other topics', () => {
    const attempts = [solved(1, older, ['behavioural-patterns'])]
    const own: Topic = { ...older, id: 'own' }
    const quizzes = [quiz(2, own, ['behavioural-patterns'])]
    expect(outdatedWork([older], attempts, quizzes)).toEqual({ attempts: [], quizzes: [] })
    expect(outdatedWork([current], [], quizzes)).toEqual({ attempts: [], quizzes: [] })
  })
})
