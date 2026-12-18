import { describe, expect, it } from 'vitest'
import type { Topic } from '@/content/schema'
import { makeProblem, makeQuestion } from '@/test-fixtures'
import { gradeAttempt, startAttempt, type Attempt } from './attempt'
import { startQuiz, type Quiz } from './quiz'
import { conceptStandings, type ConceptStanding } from './weakAreas'

const DAY = 86_400_000

const algo: Topic = {
  id: 'algo',
  name: 'Algorithms',
  concepts: [
    { id: 'stacks', name: 'Stacks', group: 'Linear' },
    { id: 'queues', name: 'Queues', group: 'Linear' },
    { id: 'heaps', name: 'Heaps', group: 'Trees' },
    { id: 'tries', name: 'Tries', group: 'Trees' },
  ],
}

interface Options {
  topic?: Topic
  concepts?: string[]
  practice?: true
  question?: string
}

const coding = (
  score: number,
  at: number,
  { topic = algo, concepts = ['stacks'], practice }: Options = {},
) => {
  const problem = makeProblem({ id: 'p', concepts, title: `Problem at ${at}` })
  const attempt = gradeAttempt(
    startAttempt(crypto.randomUUID(), topic.id, problem, '', at),
    topic,
    problem,
    { tests: [], loaded: true },
    at,
  )
  return { ...attempt, grade: { ...attempt.grade!, score, practice } }
}

const quiz = (
  score: number,
  at: number,
  { topic = algo, concepts = ['stacks'], question: id = 'q' }: Options = {},
): Quiz => {
  const question = makeQuestion({
    id,
    concepts,
    wordings: [{ text: `Text of ${id}`, options: ['a', 'b'] }],
  })
  const started = startQuiz(
    crypto.randomUUID(),
    { questions: [{ topic, question }], timed: false },
    at,
  )
  return { ...started, result: { at, scores: [score], score } }
}

const standings = (attempts: Attempt[], quizzes: Quiz[] = [], topics = [algo]) =>
  conceptStandings(topics, attempts, quizzes)

const only = (attempts: Attempt[], quizzes: Quiz[] = []): ConceptStanding => {
  const [topic] = standings(attempts, quizzes)
  expect(topic.concepts).toHaveLength(1)
  return topic.concepts[0]
}

describe('conceptStandings', () => {
  it.each([
    [[40], 'not-enough-data', 40],
    [[59, 59], 'weak', 59],
    [[100, 0], 'weak', 50],
    [[60, 60], 'developing', 60],
    [[89, 89], 'developing', 89],
    [[90, 90], 'strong', 90],
  ])('rates the scores %j %s', (scores, status, average) => {
    expect(only(scores.map((s, i) => coding(s, i)))).toMatchObject({
      coding: { status, average },
    })
  })

  it('averages only the last 5 counted results, newest first', () => {
    const attempts = [coding(0, 1), ...[2, 3, 4, 5, 6].map((at) => coding(100, at))]
    const { coding: standing } = only(attempts)
    expect(standing).toMatchObject({ status: 'strong', average: 100 })
    expect(standing!.results.map((r) => r.at)).toEqual([6, 5, 4, 3, 2])
  })

  it('leaves out practice grades and attempts not graded', () => {
    const open = startAttempt(crypto.randomUUID(), 'algo', makeProblem(), '', 3)
    const { coding: standing } = only([coding(0, 1), coding(0, 2, { practice: true }), open])
    expect(standing).toMatchObject({ status: 'not-enough-data', average: 0 })
    expect(standing!.results.map((r) => r.at)).toEqual([1])
  })

  it('counts a quiz question answered again only once its last submission is 3 days old', () => {
    const quizzes = [
      quiz(0, 0),
      quiz(0, 2 * DAY),
      // Within 3 days of the submission before, though not of the counted one.
      quiz(0, 4 * DAY),
      quiz(0, 7 * DAY),
      quiz(100, 2 * DAY, { question: 'other' }),
    ]
    const { quiz: standing } = only([], quizzes)
    expect(standing!.results.map((r) => r.at)).toEqual([7 * DAY, 2 * DAY, 0])
    expect(standing!.results[1]).toMatchObject({ text: 'Text of other', score: 100 })
  })

  it('rates coding and quiz results apart', () => {
    const concept = only([coding(0, 1), coding(0, 2)], [quiz(100, 1), quiz(100, 5 * DAY)])
    expect(concept).toMatchObject({
      coding: { status: 'weak', average: 0 },
      quiz: { status: 'strong', average: 100 },
    })
    expect(concept.coding!.results[0]).toMatchObject({ title: 'Problem at 2', score: 0 })
  })

  it('names a concept and topic by their current names, else by the newest saved ones', () => {
    const renamed: Topic = {
      ...algo,
      name: 'Old algorithms',
      concepts: [
        { id: 'stacks', name: 'Old stacks', group: 'Linear' },
        { id: 'gone', name: 'Old gone', group: 'Linear' },
      ],
    }
    const later: Topic = {
      ...renamed,
      name: 'Later algorithms',
      concepts: [
        { id: 'stacks', name: 'Later stacks', group: 'Linear' },
        { id: 'gone', name: 'Later gone', group: 'Linear' },
      ],
    }
    const attempts = [
      coding(0, 2, { topic: later, concepts: ['stacks', 'gone'] }),
      coding(0, 1, { topic: renamed, concepts: ['stacks', 'gone'] }),
    ]
    const names = (topics: Topic[]) =>
      standings(attempts, [], topics).map((t) => [t.name, t.concepts.map((c) => c.name)])
    expect(names([algo])).toEqual([['Algorithms', ['Later gone', 'Stacks']]])
    expect(names([])).toEqual([['Later algorithms', ['Later gone', 'Later stacks']]])
  })

  it('lists topics in order, deleted ones last, and the weakest concepts first', () => {
    const other: Topic = {
      id: 'other',
      name: 'Other',
      concepts: [{ id: 'c', name: 'C', group: 'G' }],
    }
    const gone: Topic = { id: 'gone', name: 'Gone', concepts: [{ id: 'c', name: 'C', group: 'G' }] }
    const twice = (score: number, concepts: string[]) => [
      coding(score, 1, { concepts }),
      coding(score, 2, { concepts }),
    ]
    const result = standings(
      [
        ...twice(100, ['heaps']),
        coding(0, 1, { concepts: ['tries'] }),
        ...twice(70, ['queues']),
        ...twice(100, ['stacks']),
        coding(0, 1, { topic: gone, concepts: ['c'] }),
        coding(0, 1, { topic: other, concepts: ['c'] }),
      ],
      // Stacks: strong in coding, weak in quizzes.
      [quiz(0, 0), quiz(0, 5 * DAY)],
      [other, algo],
    )
    expect(result.map((t) => [t.name, t.concepts.map((c) => c.name)])).toEqual([
      ['Other', ['C']],
      ['Algorithms', ['Stacks', 'Queues', 'Tries', 'Heaps']],
      ['Gone', ['C']],
    ])
  })
})
