import type { Topic } from '@/content/schema'
import { PRACTICE_WINDOW_MS, type Attempt } from './attempt'
import type { Quiz } from './quiz'

export type ConceptStatus = 'weak' | 'developing' | 'strong' | 'not-enough-data'

// Only the latest results count, so the status follows progress.
export const RECENT_RESULTS = 5
const MIN_RESULTS = 2
export const WEAK_BELOW = 60
export const STRONG_FROM = 90

const WORST_FIRST: ConceptStatus[] = ['weak', 'developing', 'not-enough-data', 'strong']

interface Result {
  at: number
  score: number
}

export interface CodingResult extends Result {
  attempt: Attempt
  title: string
}

export interface QuizResult extends Result {
  quiz: Quiz
  text: string
}

export interface Standing<R extends Result> {
  status: ConceptStatus
  average: number
  // The counted results it is the average of, newest first.
  results: R[]
}

export interface ConceptStanding {
  id: string
  name: string
  coding?: Standing<CodingResult>
  quiz?: Standing<QuizResult>
}

export interface TopicStandings {
  id: string
  name: string
  concepts: ConceptStanding[]
}

type Ref = { id: string; name: string }

interface Found<R extends Result> {
  topic: string
  topic_name: string
  concepts: Ref[]
  result: R
}

function codingResults(attempts: Attempt[]): Found<CodingResult>[] {
  return attempts.flatMap((attempt) => {
    const { grade } = attempt
    if (!grade || grade.practice) return []
    const { asked } = grade
    return [
      {
        topic: attempt.topic,
        topic_name: asked.topic_name,
        concepts: asked.concepts,
        result: { at: grade.at, score: grade.score, attempt, title: asked.wording.title },
      },
    ]
  })
}

// Every submission shows the answers, so a question answered again within the practice window of
// any earlier submission is practice, as a coding grade after the reference is.
function quizResults(quizzes: Quiz[]): Found<QuizResult>[] {
  const answers = quizzes.flatMap((quiz) => {
    const { result } = quiz
    if (!result) return []
    return quiz.questions.map((shown, i) => ({
      shown,
      quiz,
      at: result.at,
      score: result.scores[i],
    }))
  })
  // Question ids are unique only within a topic.
  const key = ({ shown }: (typeof answers)[number]) => JSON.stringify([shown.topic, shown.question])
  const submitted = groupBy(answers, key)
  return answers
    .filter(
      (a) => !submitted.get(key(a))!.some(({ at }) => at < a.at && a.at - at < PRACTICE_WINDOW_MS),
    )
    .map(({ shown, quiz, at, score }) => ({
      topic: shown.topic,
      topic_name: shown.topic_name,
      concepts: shown.concepts,
      result: { at, score, quiz, text: shown.text },
    }))
}

function groupBy<T>(items: Iterable<T>, key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const group = groups.get(key(item))
    if (group) group.push(item)
    else groups.set(key(item), [item])
  }
  return groups
}

function standing<R extends Result>(results: R[]): Standing<R> | undefined {
  if (results.length === 0) return undefined
  const recent = results.toSorted((a, b) => b.at - a.at).slice(0, RECENT_RESULTS)
  const average = Math.round(recent.reduce((sum, r) => sum + r.score, 0) / recent.length)
  const status: ConceptStatus =
    recent.length < MIN_RESULTS
      ? 'not-enough-data'
      : average < WEAK_BELOW
        ? 'weak'
        : average >= STRONG_FROM
          ? 'strong'
          : 'developing'
  return { status, average, results: recent }
}

// A concept with both kinds of results ranks by the worse of the two.
const rank = ({ coding, quiz }: ConceptStanding) =>
  Math.min(...[coding, quiz].flatMap((s) => (s ? [WORST_FIRST.indexOf(s.status)] : [])))

interface Group {
  topic: string
  concept: string
  // The names saved with the newest result, for a deleted topic or concept.
  topic_name: string
  name: string
  at: number
  coding: CodingResult[]
  quiz: QuizResult[]
}

// Concepts with counted results, by topic in the topics' order, deleted topics last.
export function conceptStandings(
  topics: Topic[],
  attempts: Attempt[],
  quizzes: Quiz[],
): TopicStandings[] {
  const groups = new Map<string, Group>()
  const groupOf = ({ topic, topic_name, result }: Found<Result>, { id, name }: Ref) => {
    const key = JSON.stringify([topic, id])
    const group: Group = groups.get(key) ?? {
      topic,
      concept: id,
      topic_name,
      name,
      at: result.at,
      coding: [],
      quiz: [],
    }
    if (result.at > group.at) Object.assign(group, { topic_name, name, at: result.at })
    groups.set(key, group)
    return group
  }
  for (const found of codingResults(attempts))
    for (const concept of found.concepts) groupOf(found, concept).coding.push(found.result)
  for (const found of quizResults(quizzes))
    for (const concept of found.concepts) groupOf(found, concept).quiz.push(found.result)

  const byTopic = groupBy(groups.values(), (g) => g.topic)
  const position = (id: string) => {
    const i = topics.findIndex((t) => t.id === id)
    return i < 0 ? topics.length : i
  }
  return [...byTopic]
    .map(([id, list]): TopicStandings => {
      const topic = topics.find((t) => t.id === id)
      const newest = list.reduce((a, b) => (b.at > a.at ? b : a))
      return {
        id,
        name: topic?.name ?? newest.topic_name,
        concepts: list
          .map((g): ConceptStanding => ({
            id: g.concept,
            name: topic?.concepts.find((c) => c.id === g.concept)?.name ?? g.name,
            coding: standing(g.coding),
            quiz: standing(g.quiz),
          }))
          .toSorted((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)),
      }
    })
    .toSorted((a, b) => position(a.id) - position(b.id) || a.name.localeCompare(b.name))
}
