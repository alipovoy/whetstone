import { describe, expect, it } from 'vitest'
import type { Difficulty, Question, TopicFile } from '@/content/schema'
import { makeQuestion } from '@/test-fixtures'
import { DAY_MS } from './practice'
import {
  candidates,
  choose,
  chosenAreas,
  drawQuestions,
  QuizSchema,
  quizReport,
  startQuiz,
  submitQuiz,
  timeLeft,
  timeLimit,
  scopeTree,
  searchScope,
  toggleFlag,
  withAreas,
  type Quiz,
  type QuizFilter,
  type Scope,
} from './quiz'

const question = (
  id: string,
  type: Question['type'],
  answers: number[],
  difficulty: Difficulty = 'Easy',
  concepts = ['c'],
): Question =>
  makeQuestion({
    id,
    type,
    difficulty,
    concepts,
    wordings: [
      { text: `${id} first`, options: ['a', 'b', 'c', 'd'] },
      { text: `${id} second`, options: ['A', 'B', 'C', 'D'] },
    ],
    answers,
    summary: id,
  })

const topic = (id: string, questions: Question[]): TopicFile => ({
  topic: {
    id,
    name: id.toUpperCase(),
    concepts: [
      { id: 'c', name: 'Concept', group: 'G' },
      { id: 'd', name: 'Other', group: 'H' },
    ],
  },
  problems: [],
  questions,
})

const topics = [
  topic('t1', [question('s1', 'single', [1]), question('m1', 'multiple', [0, 2], 'Hard')]),
  topic('t2', [question('s2', 'single', [3], 'Medium', ['d'])]),
]

const everything: QuizFilter = {
  scope: { t1: true, t2: true },
  types: ['single', 'multiple'],
  difficulties: ['Easy', 'Medium', 'Hard'],
}
const setup = (filter: Partial<QuizFilter>, timed = false) => ({
  questions: candidates(topics, { ...everything, ...filter }),
  timed,
})

// Takes the given values in turn: for a shuffle, 0.99 keeps an item in place.
const sequence = (...values: number[]) => {
  let i = 0
  return () => values[i++ % values.length]
}

const ID = '00000000-0000-4000-8000-000000000000'

describe('choosing questions', () => {
  const ids = (filter: Partial<QuizFilter>) =>
    candidates(topics, { ...everything, ...filter }).map((c) => c.question.id)

  it('takes the questions of the chosen topics, areas, types and difficulties', () => {
    expect(ids({})).toEqual(['s1', 'm1', 's2'])
    expect(ids({ scope: { t2: true } })).toEqual(['s2'])
    expect(ids({ types: ['single'] })).toEqual(['s1', 's2'])
    expect(ids({ scope: { t1: ['H'], t2: true } })).toEqual(['s2'])
    expect(ids({ difficulties: ['Hard', 'Medium'] })).toEqual(['m1', 's2'])
    expect(ids({ scope: {} })).toEqual([])
  })

  it('keeps a question of several areas while any of them is chosen', () => {
    const both = [topic('t', [question('cd', 'single', [0], 'Easy', ['c', 'd'])])]
    const kept = (scope: Scope) =>
      candidates(both, { ...everything, scope }).map((c) => c.question.id)
    expect(kept({ t: ['H'] })).toEqual(['cd'])
    expect(kept({ t: ['gone'] })).toEqual([])
  })

  it('keeps an area to its topic', () => {
    const two = [
      topic('t1', [question('a', 'single', [0])]),
      topic('t2', [question('b', 'single', [0])]),
    ]
    expect(
      candidates(two, { ...everything, scope: { t1: ['G'] } }).map((c) => c.question.id),
    ).toEqual(['a'])
  })

  it('lists each topic with the areas that have questions, counted by type and difficulty', () => {
    expect(scopeTree(topics, everything)).toEqual([
      { id: 't1', name: 'T1', count: 2, areas: [{ name: 'G', count: 2, concepts: ['Concept'] }] },
      { id: 't2', name: 'T2', count: 1, areas: [{ name: 'H', count: 1, concepts: ['Other'] }] },
    ])
    expect(scopeTree(topics, { ...everything, types: ['multiple'] })).toEqual([
      { id: 't1', name: 'T1', count: 1, areas: [{ name: 'G', count: 1, concepts: ['Concept'] }] },
      { id: 't2', name: 'T2', count: 0, areas: [{ name: 'H', count: 0, concepts: ['Other'] }] },
    ])
    // The topic's order, not the order of first use.
    const late = [
      topic('t', [question('d1', 'single', [0], 'Easy', ['d']), question('c1', 'single', [0])]),
    ]
    expect(scopeTree(late, everything)[0].areas.map((a) => a.name)).toEqual(['G', 'H'])
  })

  it('finds topics by name, and areas by their name, their topic and their concepts', () => {
    const python: TopicFile = {
      topic: {
        id: 'py',
        name: 'Python',
        concepts: [
          { id: 'c', name: 'Decorators', group: 'Functions' },
          { id: 'd', name: 'Generic types', group: 'Types' },
        ],
      },
      problems: [],
      questions: [question('a', 'single', [0]), question('b', 'single', [0], 'Easy', ['d'])],
    }
    const tree = scopeTree([python, topics[0]], everything)
    const shown = (text: string) =>
      searchScope(tree, text).map((f) => [
        f.topic.id,
        f.inside,
        f.areas.map((a) => [a.name, a.hits]),
      ])
    expect(shown(' ')).toEqual([
      [
        'py',
        false,
        [
          ['Functions', []],
          ['Types', []],
        ],
      ],
      ['t1', false, [['G', []]]],
    ])
    expect(shown('PYTHON')).toEqual([
      [
        'py',
        false,
        [
          ['Functions', []],
          ['Types', []],
        ],
      ],
    ])
    expect(shown('decor')).toEqual([['py', true, [['Functions', ['Decorators']]]]])
    expect(shown('python types')).toEqual([['py', true, [['Types', ['Generic types']]]]])
    expect(shown('nothing')).toEqual([])
  })

  it('chooses some areas of a topic, the whole topic with all of them, none without any', () => {
    const [t] = scopeTree(
      [topic('t', [question('cd', 'single', [0], 'Easy', ['c', 'd'])])],
      everything,
    )
    expect(withAreas({}, t, ['G'])).toEqual({ t: ['G'] })
    expect(withAreas({ t: ['G'] }, t, ['H', 'G'])).toEqual({ t: true })
    expect(withAreas({ t: true, u: true }, t, [])).toEqual({ u: true })
    expect(withAreas({}, t, ['gone'])).toEqual({})
    expect(chosenAreas({ t: true }, t)).toEqual(['G', 'H'])
    expect(chosenAreas({ t: ['H', 'gone'] }, t)).toEqual(['H'])
    expect(chosenAreas({}, t)).toEqual([])
  })

  it('draws the same questions for a seed, and more of them as the count grows', () => {
    const list = candidates(topics, everything)
    const key = (n: number, seed: number) => drawQuestions(list, n, seed).map((c) => c.question.id)
    expect(key(2, 0.5)).toEqual(key(2, 0.5))
    expect(key(3, 0.5).slice(0, 2)).toEqual(key(2, 0.5))
    const seeds = new Set([0.1, 0.2, 0.3, 0.4, 0.5, 0.6].map((s) => key(3, s).join()))
    expect(seeds.size).toBeGreaterThan(1)
  })

  it('allows 1, 2 or 3 minutes per easy, medium or hard question', () => {
    expect(timeLimit(topics.flatMap((t) => t.questions))).toEqual({
      minutes: 6,
      counts: { Easy: 1, Medium: 1, Hard: 1 },
    })
    expect(timeLimit([]).minutes).toBe(0)
  })
})

describe('startQuiz', () => {
  it('copies one wording per question, with its options shuffled and the answers following them', () => {
    const quiz = startQuiz(ID, setup({ types: ['multiple'] }), 5, sequence(0.6, 0, 0.99, 0.99))
    expect(QuizSchema.safeParse(quiz).success).toBe(true)
    // Wording 2 of 2; the shuffle swaps the first and last option: d b c a, so a and c move to 3 and 2.
    expect(quiz.questions).toEqual([
      {
        topic: 't1',
        topic_name: 'T1',
        question: 'm1',
        concepts: [{ id: 'c', name: 'Concept' }],
        type: 'multiple',
        difficulty: 'Hard',
        wording: 1,
        text: 'm1 second',
        options: ['D', 'B', 'C', 'A'],
        answers: [2, 3],
        explanation: 'Because',
      },
    ])
    expect(quiz).toMatchObject({ picks: [[]], flagged: [false], deadline: undefined })
  })

  it('sets the deadline from the difficulty of its questions when timed', () => {
    const quiz = startQuiz(ID, setup({}, true), 5)
    expect(quiz.questions).toHaveLength(3)
    expect(quiz.deadline).toBe(5 + 6 * 60_000)
    expect(timeLeft(quiz, 5 + 60_000)).toBe(5 * 60_000)
    expect(timeLeft(quiz, quiz.deadline! + 1)).toBe(0)
  })

  it('takes no answer or flag after the deadline, and is submitted at the deadline', () => {
    const quiz = startQuiz(ID, setup({ scope: { t1: true }, types: ['single'] }, true), 0)
    const deadline = quiz.deadline!
    expect(choose(quiz, 0, 0, deadline)).toBe(quiz)
    expect(toggleFlag(quiz, 0, deadline)).toBe(quiz)
    expect(submitQuiz(choose(quiz, 0, 0, deadline - 1), [], 0, deadline * 5).result?.at).toBe(
      deadline,
    )
  })

  it('refuses when nothing matches', () => {
    expect(() => startQuiz(ID, setup({ scope: {} }), 0)).toThrow()
  })
})

describe('answering and submitting', () => {
  const quiz = startQuiz(ID, setup({}), 0, () => 0.99)
  const [single, multiple] = [
    quiz.questions.findIndex((q) => q.type === 'single'),
    quiz.questions.findIndex((q) => q.type === 'multiple'),
  ]

  it('replaces a single pick and toggles multiple picks', () => {
    let q = choose(choose(quiz, single, 0, 1), single, 2, 2)
    expect(q.picks[single]).toEqual([2])
    q = choose(choose(choose(q, multiple, 2, 3), multiple, 0, 4), multiple, 2, 5)
    expect(q.picks[multiple]).toEqual([0])
    expect(q.updated_at).toBe(5)
    expect(toggleFlag(q, single, 6).flagged[single]).toBe(true)
  })

  it('scores each question and the quiz, weighted by type, then changes no more', () => {
    let q = quiz
    for (const [i, shown] of q.questions.entries()) {
      for (const answer of shown.type === 'single' || i === multiple ? shown.answers : [])
        q = choose(q, i, answer, 1)
    }
    q = choose(q, single, (q.questions[single].answers[0] + 1) % 4, 2)
    const done = submitQuiz(q, [], 0, 9)
    expect(QuizSchema.safeParse(done).success).toBe(true)
    expect(done.result?.at).toBe(9)
    expect(done.result?.scores[single]).toBe(0)
    expect(done.result?.scores[multiple]).toBe(100)
    // Weights: two single choices (one right) and one multiple choice: (0 + 100 + 2 × 100) / 4.
    expect(done.result?.score).toBe(75)
    expect(choose(done, single, 0, 10)).toBe(done)
    expect(toggleFlag(done, single, 10)).toBe(done)
    expect(submitQuiz(done, [], 0, 10)).toBe(done)
  })
})

describe('practice at submission', () => {
  const now = 10 * DAY_MS
  // Of the three questions, it asks t1's: s1 and m1.
  const started = (at: number) =>
    startQuiz('00000000-0000-4000-8000-000000000001', setup({ scope: { t1: true } }), at)
  const earlier = (at: number) => submitQuiz(started(at), [], 0, at)
  const practiced = (quiz: Quiz) =>
    quiz.questions.filter((_, i) => quiz.result!.practice?.[i]).map((q) => q.question)

  it.each<[string, Quiz, number, string[]]>([
    [
      'marks the questions of a quiz submitted within the window',
      earlier(now - 3 * DAY_MS + 1),
      3,
      ['s1', 'm1'],
    ],
    ['counts every question once the window is over', earlier(now - 3 * DAY_MS), 3, []],
    ['takes the window given', earlier(now - 5 * DAY_MS), 7, ['s1', 'm1']],
    ['counts every question with no window', earlier(now - 1), 0, []],
    ['counts every question of a quiz started but not submitted', started(now - DAY_MS), 3, []],
  ])('%s', (_, other, days, practice) => {
    const done = submitQuiz(startQuiz(ID, setup({}), now - 1), [other], days, now)
    expect(practiced(done)).toEqual(practice)
    expect(QuizSchema.safeParse(done).success).toBe(true)
  })

  it('runs the window back from when the answers were given, the deadline of a late quiz', () => {
    const quiz = startQuiz(ID, setup({}, true), DAY_MS)
    const late = quiz.deadline! + 5 * DAY_MS
    const before = submitQuiz(quiz, [earlier(quiz.deadline! - DAY_MS)], 3, late)
    expect(before.result!.at).toBe(quiz.deadline)
    expect(practiced(before)).toEqual(['s1', 'm1'])
    expect(practiced(submitQuiz(quiz, [earlier(quiz.deadline! + DAY_MS)], 3, late))).toEqual([])
  })

  it('takes when another late quiz showed its answers, not the deadline it is dated', () => {
    const other = startQuiz(
      '00000000-0000-4000-8000-000000000002',
      setup({ scope: { t1: true } }, true),
      0,
    )
    const shown = submitQuiz(other, [], 0, now - DAY_MS)
    expect(shown.result!.at).toBe(other.deadline)
    const done = submitQuiz(startQuiz(ID, setup({}), now - 1), [shown], 3, now)
    expect(practiced(done)).toEqual(['s1', 'm1'])
  })
})

describe('quizReport', () => {
  it('counts the answers, the time used and the score of each concept, weakest first', () => {
    const t3 = topic('t3', [
      question('a', 'single', [0], 'Easy', ['c']),
      question('b', 'multiple', [0, 1], 'Easy', ['c']),
      question('d', 'single', [0], 'Easy', ['d']),
    ])
    let quiz = startQuiz(
      ID,
      { questions: candidates([t3], { ...everything, scope: { t3: true } }), timed: true },
      0,
      () => 0.99,
    )
    expect(quizReport(quiz)).toBeUndefined()
    const at = (id: string) => quiz.questions.findIndex((q) => q.question === id)
    const right = (id: string) => quiz.questions[at(id)].answers
    quiz = choose(quiz, at('a'), right('a')[0], 1)
    quiz = choose(quiz, at('b'), right('b')[0], 2)
    const report = quizReport(submitQuiz(quiz, [], 0, 90_000))!
    expect(report).toMatchObject({
      correct: 1,
      partly: 1,
      wrong: 1,
      time: { used_ms: 90_000, limit_ms: 180_000 },
    })
    // Concept c: 100 for the single choice and 50 for the double-weighted multiple: (100 + 2 × 50) / 3.
    expect(report.concepts).toEqual([
      {
        topic: 't3',
        concept: 'd',
        topic_name: 'T3',
        concept_name: 'Other',
        questions: 1,
        score: 0,
      },
      {
        topic: 't3',
        concept: 'c',
        topic_name: 'T3',
        concept_name: 'Concept',
        questions: 2,
        score: 67,
      },
    ])
  })

  it('counts a question fully toward each of its concepts', () => {
    const both = topic('t', [question('cd', 'single', [0], 'Easy', ['c', 'd'])])
    let quiz = startQuiz(
      ID,
      { questions: candidates([both], { ...everything, scope: { t: true } }), timed: false },
      0,
    )
    quiz = choose(quiz, 0, quiz.questions[0].answers[0], 1)
    const report = quizReport(submitQuiz(quiz, [], 0, 2))!
    expect(report.concepts.map((c) => [c.concept_name, c.questions, c.score])).toEqual([
      ['Concept', 1, 100],
      ['Other', 1, 100],
    ])
  })

  it('leaves out the time of an untimed quiz', () => {
    const quiz = submitQuiz(startQuiz(ID, setup({}), 0), [], 0, DAY_MS)
    expect(quizReport(quiz)?.time).toBeUndefined()
  })
})
