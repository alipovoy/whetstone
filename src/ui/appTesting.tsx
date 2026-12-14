import userEvent from '@testing-library/user-event'
import { act, render, screen, within } from '@testing-library/react'
import { EditorView } from 'codemirror'
import { vi } from 'vitest'
import type { Question, TopicFile } from '@/content/schema'
import { makeProblem, makeQuestion } from '@/test-fixtures'
import type { RunnerStatus, RunResult, TestRun } from '@/runner/types'
import { gradeAttempt, startAttempt, type Attempt } from '@/core/attempt'
import { candidates, startQuiz, submitQuiz, type Quiz } from '@/core/quiz'
import { topicFromFile, type TopicRecord } from '@/core/topics'
import type { Runner } from '@/runner/pyodide'
import { App, type AppStorage } from './App'
import { href, type Route } from './route'

// The app rendered with fake storage and a fake runner, and the content its tests share.

// Settings has a Coding problems entry too.
export const mainLink = (name: string) =>
  within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name })

export const problem = (id: string, title: string) =>
  makeProblem({
    id,
    wordings: [
      {
        title,
        statement: 'Return **x**.<img src=x onerror="alert(1)">',
        examples: [{ input: 'x = 1', output: '1' }],
        constraints: [],
      },
    ],
    starter_code: 'def f(x):\n    pass',
    reference_solution: 'def f(x):\n    return x',
    tests: 'def test_a():\n    pass\ndef test_b():\n    pass\n',
    hints: ['1', '2', '3'],
  })

// jsdom cannot type into CodeMirror, so the text goes in through the editor itself.
export function enter(label: string, text: string) {
  const view = EditorView.findFromDOM(screen.getByRole('textbox', { name: label }))!
  act(() => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } }))
}

// The in-page question, answered with one of its buttons.
export async function reply(question: string | RegExp, button: string) {
  const dialog = await screen.findByRole('dialog', { name: question })
  await userEvent.click(within(dialog).getByRole('button', { name: button }))
}

export const conceptsToggle = () => screen.getByRole('button', { name: /^Concepts / })

export const topic: TopicFile = {
  topic: { id: 't', name: 'Topic', concepts: [{ id: 'c', name: 'C', group: 'G' }] },
  problems: [problem('one', 'First problem'), problem('two', 'Second problem')],
  questions: [],
}

export const choiceQuestion = (
  id: string,
  type: 'single' | 'multiple',
  options: string[],
  answers: number[],
  difficulty: 'Easy' | 'Medium' | 'Hard' = 'Easy',
): Question =>
  makeQuestion({
    id,
    type,
    difficulty,
    wordings: [{ text: `Text of ${id}`, options }],
    answers,
    explanation: `Why ${id}`,
    summary: id,
  })
export const quizTopic: TopicFile = {
  ...topic,
  questions: [
    choiceQuestion('pick-one', 'single', ['wrong', 'right'], [1]),
    choiceQuestion('pick-all', 'multiple', ['a', 'b', 'c', 'd'], [0, 2], 'Hard'),
  ],
}
export const quizOf = (types: ('single' | 'multiple')[], timed = false) => ({
  questions: candidates([quizTopic], {
    scope: { t: true },
    types,
    difficulties: ['Easy', 'Medium', 'Hard'],
  }),
  timed,
})

// Work saved on a built-in topic as it was before one of its concepts was retired.
const older: TopicFile = {
  topic: {
    id: 'object-oriented-design',
    name: 'Object-oriented design',
    concepts: [{ id: 'behavioural-patterns', name: 'Behavioural patterns', group: 'Patterns' }],
  },
  problems: [{ ...problem('old', 'Older problem'), concepts: ['behavioural-patterns'] }],
  questions: [
    { ...choiceQuestion('old', 'single', ['a', 'b'], [1]), concepts: ['behavioural-patterns'] },
  ],
}
export const outdatedAttempt = () =>
  gradeAttempt(
    startAttempt(crypto.randomUUID(), older.topic.id, older.problems[0], '', 1),
    older.topic,
    older.problems[0],
    { tests: graded.tests, loaded: true },
    2,
  )
export const outdatedQuiz = () =>
  submitQuiz(
    startQuiz(
      crypto.randomUUID(),
      { questions: [{ topic: older.topic, question: older.questions[0] }], timed: false },
      1,
    ),
    2,
  )

export const graded: TestRun = {
  ran: true,
  stdout: '',
  tests: [
    { name: 'test_a', doc: 'Visible case', passed: true, stdout: '' },
    {
      name: 'test_b',
      doc: 'Secret case',
      passed: false,
      message: 'AssertionError: wrong\n  hidden_tests.py, line 4, in test_b\n    assert f(2) == 2',
      stdout: '',
    },
  ],
}

const ready: RunnerStatus = { state: 'ready' }

export function fakeRunner(): Runner & { test: ReturnType<typeof vi.fn> } {
  return {
    warmUp: vi.fn(),
    status: () => ready,
    subscribe: () => () => undefined,
    run: vi.fn(async (): Promise<RunResult> => ({ ran: true, stdout: 'hello\n' })),
    test: vi.fn(async () => graded),
  }
}

export function renderApp(
  runner: Runner,
  storage: Partial<AppStorage> = {},
  at: Route = { page: 'problems' },
) {
  window.history.replaceState(null, '', href(at))
  const put = vi.fn<(attempt: Attempt) => Promise<void>>(async () => undefined)
  const deleteAttempt = vi.fn<(id: string) => Promise<void>>(async () => undefined)
  const topics = {
    put: vi.fn<(topic: TopicRecord) => Promise<void>>(async () => undefined),
    delete: vi.fn<(id: string) => Promise<void>>(async () => undefined),
  }
  const quizzes = {
    put: vi.fn<(quiz: Quiz) => Promise<void>>(async () => undefined),
    delete: vi.fn<(id: string) => Promise<void>>(async () => undefined),
  }
  render(
    <App
      runner={runner}
      storage={{
        store: { attempts: { put, delete: deleteAttempt }, topics, quizzes },
        attempts: [],
        topics: [topicFromFile(topic, 0)],
        quizzes: [],
        skipped: 0,
        ...storage,
      }}
    />,
  )
  return Object.assign(put, { topics, quizzes, deleteAttempt })
}

// The first problem, graded with one of its two tests passed.
export const gradedFirst = () =>
  gradeAttempt(
    startAttempt(crypto.randomUUID(), 't', topic.problems[0], '', 1),
    topic.topic,
    topic.problems[0],
    { tests: graded.tests, loaded: true },
    2,
  )

export async function startFirst(runner: Runner = fakeRunner()) {
  const put = renderApp(runner)
  await userEvent.click(screen.getByRole('button', { name: 'Start First problem' }))
  return put
}

export const problemRow = (title: string) =>
  within(screen.getByRole('region', { name: 'Problems' })).getByRole('listitem', { name: title })

export async function openTopic(name: string) {
  await userEvent.click(screen.getByRole('link', { name: 'Settings' }))
  await userEvent.click(screen.getByRole('link', { name: 'Topics' }))
  await userEvent.click(screen.getByRole('link', { name }))
}
