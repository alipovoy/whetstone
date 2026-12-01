import type { Problem, Question } from '@/content/schema'

export const makeProblem = ({
  title = 'T',
  ...change
}: Partial<Problem> & { title?: string } = {}): Problem => ({
  id: 'p',
  concepts: ['c'],
  difficulty: 'Easy',
  language: 'python',
  wordings: [{ title, statement: 'S', examples: [], constraints: [] }],
  starter_code: 'def f(): pass',
  reference_solution: 'def f(): return 1',
  tests: 'def test_a(): pass\ndef test_b(): pass',
  visible_tests: ['test_a'],
  hints: ['h1', 'h2', 'h3'],
  summary: 's',
  source: 'built-in',
  ...change,
})

export const makeQuestion = (change: Partial<Question> = {}): Question => ({
  id: 'q',
  type: 'single',
  difficulty: 'Easy',
  concepts: ['c'],
  wordings: [{ text: 'Which?', options: ['a', 'b'] }],
  answers: [1],
  explanation: 'Because',
  summary: 'q',
  source: 'user',
  ...change,
})
