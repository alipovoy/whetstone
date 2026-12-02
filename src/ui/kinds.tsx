import type { ReactNode } from 'react'
import type { Problem, Question, Topic, TopicFile } from '@/content/schema'
import {
  PROBLEM_TEMPLATE,
  problemRequest,
  QUESTION_TEMPLATE,
  questionRequest,
  type ItemOrder,
  type PromptRequest,
} from '@/core/bridge'
import { problemLibrary, questionLibrary, type LibraryEntry } from '@/core/library'
import {
  addProblems,
  addQuestions,
  ITEM_NOUN,
  type Adder,
  type ItemList,
  type TopicRecord,
} from '@/core/topics'
import { checkProblem, type Check } from './check'
import { ProblemView, QuestionView } from './ItemViews'
import { Statement, type HeadingLevel } from './Statement'

// What sets problems apart from questions where both are listed, added and edited.
export interface Kind<T> {
  list: ItemList
  noun: string
  title: string
  // Every stored item, served or not.
  library: (records: TopicRecord[]) => LibraryEntry<T>[]
  template: string
  request: (request: PromptRequest, order: ItemOrder) => string
  existing: (file: TopicFile) => string[]
  add: Adder<T>
  // How an item is checked, beyond the content rules when `check` is given.
  rules: string
  check?: (runner: Check, item: T) => Promise<string[]>
  // A short look while adding, and the whole item in the library and while editing.
  preview: (topic: Topic, item: T) => ReactNode
  view: (topic: Topic, item: T, level?: HeadingLevel) => ReactNode
}

const PROBLEMS: Kind<Problem> = {
  list: 'problems',
  noun: ITEM_NOUN.problems,
  title: 'Coding problems',
  library: problemLibrary,
  template: PROBLEM_TEMPLATE,
  request: problemRequest,
  existing: (file) => file.problems.map((p) => p.wordings[0].title),
  add: addProblems,
  rules:
    'Each problem is run in Python: its reference solution must pass every test and its starter code must fail one.',
  check: checkProblem,
  preview: (topic, problem) => (
    <Statement topic={topic} problem={problem} wording={problem.wordings[0]} level={3} />
  ),
  view: (topic, problem, level) => <ProblemView topic={topic} problem={problem} level={level} />,
}

const QUESTIONS: Kind<Question> = {
  list: 'questions',
  noun: ITEM_NOUN.questions,
  title: 'Quiz questions',
  library: questionLibrary,
  template: QUESTION_TEMPLATE,
  request: questionRequest,
  existing: (file) => file.questions.map((q) => q.summary),
  add: addQuestions,
  rules:
    'Each question is checked: its answers must be options, a single choice has one, and at least one option is wrong.',
  preview: (topic, question) => (
    <QuestionView topic={topic} question={question} level={3} preview />
  ),
  view: (topic, question, level) => (
    <QuestionView topic={topic} question={question} level={level} />
  ),
}

export const KINDS = { problems: PROBLEMS, questions: QUESTIONS }
