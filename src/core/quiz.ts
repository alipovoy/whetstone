import { z } from 'zod'
import {
  conceptAreas,
  conceptRefs,
  DIFFICULTIES,
  DifficultySchema,
  QUESTION_TYPES,
  type Difficulty,
  type Question,
  type QuestionType,
  type TopicFile,
} from '@/content/schema'
import { withinWindow } from './practice'
import { choiceScore, quizScore } from './scoring'
import { hasWords, searchWords } from './search'

// Bumped when the stored shape changes; records of another version are skipped, not migrated.
const QUIZ_VERSION = 2

// The stored shape is frozen per version and deliberately looser than the content rules, so a
// change to what can be served never makes a saved quiz unreadable.
const time = z.number().int().min(0)
const score = z.number().int().min(0).max(100)
const indexes = z.array(z.number().int().min(0))

// A question as it was shown: one wording, its options in the shown order, answers into them.
const ShownSchema = z.object({
  topic: z.string(),
  topic_name: z.string(),
  question: z.string(),
  concepts: z.array(z.object({ id: z.string(), name: z.string() })),
  type: z.enum(['single', 'multiple']),
  difficulty: z.enum(['Easy', 'Medium', 'Hard']),
  wording: z.number().int().min(0),
  text: z.string(),
  options: z.array(z.string()),
  answers: indexes,
  explanation: z.string(),
})

const ResultSchema = z.object({
  at: time,
  scores: z.array(score),
  score,
  // Per question; left out when none is practice.
  practice: z.array(z.boolean()).optional(),
})

export const QuizSchema = z
  .object({
    version: z.literal(QUIZ_VERSION),
    id: z.uuid(),
    started_at: time,
    updated_at: time,
    // Wall clock: the quiz is submitted at this moment, whether or not it is on screen.
    deadline: time.optional(),
    questions: z.array(ShownSchema).min(1),
    picks: z.array(indexes),
    flagged: z.array(z.boolean()),
    result: ResultSchema.optional(),
  })
  .superRefine((q, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: 'custom', message })
    const n = q.questions.length
    if (q.picks.length !== n || q.flagged.length !== n) issue('picks or flags per question differ')
    if (q.result && q.result.scores.length !== n) issue('scores per question differ')
    if (q.result?.practice && q.result.practice.length !== n) issue('practice per question differs')
  })

export type Quiz = z.infer<typeof QuizSchema>
export type Shown = z.infer<typeof ShownSchema>

export const quizTopics = (quiz: Quiz): string =>
  [...new Set(quiz.questions.map((q) => q.topic_name))].join(', ')

export const answeredCount = (quiz: Quiz): number => quiz.picks.filter((p) => p.length).length

export const QUESTION_MINUTES: Record<Difficulty, number> = { Easy: 1, Medium: 2, Hard: 3 }

// The chosen topics: a whole topic, which takes in the areas it gains later, or some of its areas.
const ScopeSchema = z.record(z.string(), z.union([z.literal(true), z.array(z.string())]))
export type Scope = z.infer<typeof ScopeSchema>

const QuizFilterSchema = z.object({
  scope: ScopeSchema,
  types: z.array(z.enum(QUESTION_TYPES)),
  difficulties: z.array(DifficultySchema),
})
export type QuizFilter = z.infer<typeof QuizFilterSchema>

// What the quiz builder remembers for the next quiz.
export const QuizChoicesSchema = QuizFilterSchema.extend({
  size: z.number().int().min(1),
  timed: z.boolean(),
})
export type QuizChoices = z.infer<typeof QuizChoicesSchema>

interface Candidate {
  topic: TopicFile['topic']
  question: Question
}

const kept = (question: Question, { types, difficulties }: Omit<QuizFilter, 'scope'>) =>
  types.includes(question.type) && difficulties.includes(question.difficulty)

// A question is in while any of its areas is chosen.
export function candidates(topics: TopicFile[], filter: QuizFilter): Candidate[] {
  return topics.flatMap(({ topic, questions }) => {
    const chosen = filter.scope[topic.id]
    if (!chosen) return []
    return questions
      .filter(
        (question) =>
          kept(question, filter) &&
          (chosen === true ||
            conceptAreas(topic, question.concepts).some((a) => chosen.includes(a))),
      )
      .map((question) => ({ topic, question }))
  })
}

export interface ScopeTopic {
  id: string
  name: string
  // Questions of the chosen types and difficulties, in the topic and in each area.
  count: number
  areas: ScopeArea[]
}

interface ScopeArea {
  name: string
  count: number
  concepts: string[]
}

// The areas that have questions, in the topic's order. An area belongs to its topic: the same
// name in two topics is two areas.
export function scopeTree(topics: TopicFile[], filter: Omit<QuizFilter, 'scope'>): ScopeTopic[] {
  return topics.map(({ topic, questions }) => {
    const areasOf = (list: Question[]) => list.flatMap((q) => conceptAreas(topic, q.concepts))
    const used = new Set(areasOf(questions))
    const shown = questions.filter((q) => kept(q, filter))
    const counted = areasOf(shown)
    return {
      id: topic.id,
      name: topic.name,
      count: shown.length,
      areas: [...new Set(topic.concepts.map((c) => c.group))]
        .filter((area) => used.has(area))
        .map((name) => ({
          name,
          count: counted.filter((a) => a === name).length,
          concepts: topic.concepts.filter((c) => c.group === name).map((c) => c.name),
        })),
    }
  })
}

export interface Found {
  topic: ScopeTopic
  // Found by an area or a concept, not by the topic's name.
  inside: boolean
  areas: (ScopeArea & { hits: string[] })[]
}

// A topic whose name has every word comes with all its areas; otherwise an area comes when its
// topic, its name and its concepts together have every word, with the concepts that have one.
export function searchScope(tree: ScopeTopic[], text: string): Found[] {
  const words = searchWords(text)
  const hits = (area: ScopeArea) => area.concepts.filter((c) => words.some((w) => hasWords(c, [w])))
  return tree.flatMap((topic): Found[] => {
    if (hasWords(topic.name, words)) {
      return [{ topic, inside: false, areas: topic.areas.map((a) => ({ ...a, hits: [] })) }]
    }
    const areas = topic.areas
      .filter((a) => hasWords([topic.name, a.name, ...a.concepts].join(' '), words))
      .map((a) => ({ ...a, hits: hits(a) }))
    return areas.length ? [{ topic, inside: true, areas }] : []
  })
}

export function chosenAreas(scope: Scope, topic: ScopeTopic): string[] {
  const chosen = scope[topic.id]
  const names = topic.areas.map((a) => a.name)
  return chosen === true ? names : names.filter((a) => chosen?.includes(a))
}

// No areas leave the topic out; all of them take the whole topic.
export function withAreas(scope: Scope, topic: ScopeTopic, areas: string[]): Scope {
  const { [topic.id]: _left, ...rest } = scope
  const names = topic.areas.map((a) => a.name).filter((a) => areas.includes(a))
  if (names.length === 0) return rest
  return { ...rest, [topic.id]: names.length === topic.areas.length ? true : names }
}

// Each question has a fixed rank for a given seed, so the draw holds still while the count or
// the filters change, and the time limit shown before the start is the one the quiz gets.
export function drawQuestions(list: Candidate[], size: number, seed: number): Candidate[] {
  return list
    .map((c) => ({ c, rank: hash(`${seed}/${c.topic.id}/${c.question.id}`) }))
    .toSorted((a, b) => a.rank - b.rank)
    .slice(0, size)
    .map(({ c }) => c)
}

// FNV-1a: a quick, well-spread hash of a string.
function hash(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return h >>> 0
}

interface TimeLimit {
  minutes: number
  counts: Record<Difficulty, number>
}

export function timeLimit(questions: Pick<Question, 'difficulty'>[]): TimeLimit {
  const counts: Record<Difficulty, number> = { Easy: 0, Medium: 0, Hard: 0 }
  for (const q of questions) counts[q.difficulty]++
  const minutes = DIFFICULTIES.reduce((sum, d) => sum + counts[d] * QUESTION_MINUTES[d], 0)
  return { minutes, counts }
}

export interface QuizSetup {
  questions: Candidate[]
  timed: boolean
}

// The quiz copies what it shows, so it stays readable after its topics change.
export function startQuiz(
  id: string,
  { questions, timed }: QuizSetup,
  now: number,
  random: () => number = Math.random,
): Quiz {
  if (questions.length === 0) throw new Error('No questions match the chosen settings')
  const { minutes } = timeLimit(questions.map((c) => c.question))
  return {
    version: QUIZ_VERSION,
    id,
    started_at: now,
    updated_at: now,
    deadline: timed ? now + minutes * 60_000 : undefined,
    questions: questions.map((c) => show(c, random)),
    picks: questions.map(() => []),
    flagged: questions.map(() => false),
  }
}

function show({ topic, question }: Candidate, random: () => number): Shown {
  const index = Math.floor(random() * question.wordings.length)
  const wording = question.wordings[index]
  // order[shown index] = authored index
  const order = shuffle([...wording.options.keys()], random)
  return {
    topic: topic.id,
    topic_name: topic.name,
    question: question.id,
    concepts: conceptRefs(topic, question.concepts),
    type: question.type,
    difficulty: question.difficulty,
    wording: index,
    text: wording.text,
    options: order.map((i) => wording.options[i]),
    answers: order.flatMap((authored, shown) =>
      question.answers.includes(authored) ? [shown] : [],
    ),
    explanation: question.explanation,
  }
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const list = [...items]
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

// Closed once submitted or past its deadline, even before the deadline submits it.
function closed(quiz: Quiz, now: number): boolean {
  return quiz.result !== undefined || (quiz.deadline !== undefined && now >= quiz.deadline)
}

// A single choice replaces the pick; a multiple choice toggles it.
export function choose(quiz: Quiz, index: number, option: number, now: number): Quiz {
  if (closed(quiz, now)) return quiz
  const current = quiz.picks[index]
  const next =
    quiz.questions[index].type === 'single'
      ? [option]
      : current.includes(option)
        ? current.filter((o) => o !== option)
        : [...current, option].toSorted((a, b) => a - b)
  return { ...quiz, updated_at: now, picks: quiz.picks.with(index, next) }
}

export function toggleFlag(quiz: Quiz, index: number, now: number): Quiz {
  if (closed(quiz, now)) return quiz
  return { ...quiz, updated_at: now, flagged: quiz.flagged.with(index, !quiz.flagged[index]) }
}

// A quiz reopened after its deadline counts as submitted at the deadline. Every submission shows
// the answers, so a question another quiz showed within the window before this one's answers were
// given is practice. A submitted quiz no longer changes, so its updated_at is when it showed them.
export function submitQuiz(quiz: Quiz, quizzes: Quiz[], practiceDays: number, now: number): Quiz {
  if (quiz.result) return quiz
  const at = Math.min(now, quiz.deadline ?? now)
  const scores = quiz.questions.map((q, i) =>
    choiceScore(quiz.picks[i], q.answers, q.options.length),
  )
  const total = quizScore(quiz.questions.map((q, i) => ({ type: q.type, score: scores[i] })))
  // Question ids are unique only within a topic.
  const key = (shown: Shown) => JSON.stringify([shown.topic, shown.question])
  const seen = new Set(
    quizzes
      .filter(
        (q) =>
          q.id !== quiz.id &&
          q.result &&
          q.updated_at <= at &&
          withinWindow(q.updated_at, practiceDays, at),
      )
      .flatMap((q) => q.questions.map(key)),
  )
  const practice = quiz.questions.map((q) => seen.has(key(q)))
  return {
    ...quiz,
    updated_at: now,
    result: {
      at,
      scores,
      score: total,
      practice: practice.some(Boolean) ? practice : undefined,
    },
  }
}

export function timeLeft(quiz: Quiz, now: number): number | undefined {
  return quiz.deadline === undefined ? undefined : Math.max(0, quiz.deadline - now)
}

interface ConceptScore {
  topic: string
  concept: string
  topic_name: string
  concept_name: string
  questions: number
  score: number
}

interface QuizReport {
  correct: number
  partly: number
  wrong: number
  // Only for a timed quiz: an untimed one may have been left open for days.
  time?: { used_ms: number; limit_ms: number }
  concepts: ConceptScore[]
}

type AnswerGrade = 'correct' | 'partly' | 'wrong'

export function answerGrade(points: number): AnswerGrade {
  return points === 100 ? 'correct' : points > 0 ? 'partly' : 'wrong'
}

type Scored = { type: QuestionType; score: number }

export function quizReport(quiz: Quiz): QuizReport | undefined {
  const { result } = quiz
  if (!result) return undefined
  // A question counts fully toward each of its concepts.
  const groups = new Map<string, Omit<ConceptScore, 'questions' | 'score'> & { scores: Scored[] }>()
  quiz.questions.forEach((shown, i) => {
    for (const concept of shown.concepts) {
      const key = `${shown.topic}/${concept.id}`
      const group = groups.get(key) ?? {
        topic: shown.topic,
        concept: concept.id,
        topic_name: shown.topic_name,
        concept_name: concept.name,
        scores: [],
      }
      group.scores.push({ type: shown.type, score: result.scores[i] })
      groups.set(key, group)
    }
  })
  const counts = { correct: 0, partly: 0, wrong: 0 }
  for (const points of result.scores) counts[answerGrade(points)]++
  return {
    ...counts,
    time:
      quiz.deadline === undefined
        ? undefined
        : { used_ms: result.at - quiz.started_at, limit_ms: quiz.deadline - quiz.started_at },
    concepts: [...groups.values()]
      .map(({ scores, ...concept }) => ({
        ...concept,
        questions: scores.length,
        score: quizScore(scores),
      }))
      .toSorted((a, b) => a.score - b.score),
  }
}
