import type { Topic } from '@/content/schema'
import type { Attempt } from './attempt'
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

interface CodingResult extends Result {
  attempt: Attempt
  title: string
}

interface QuizResult extends Result {
  quiz: Quiz
  text: string
}

interface Standing<R extends Result> {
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

interface TopicStandings {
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

function quizResults(quizzes: Quiz[]): Found<QuizResult>[] {
  return quizzes.flatMap((quiz) => {
    const { result } = quiz
    if (!result) return []
    return quiz.questions.flatMap((shown, i) =>
      result.practice?.[i]
        ? []
        : [
            {
              topic: shown.topic,
              topic_name: shown.topic_name,
              concepts: shown.concepts,
              result: { at: result.at, score: result.scores[i], quiz, text: shown.text },
            },
          ],
    )
  })
}

function standing<R extends Result>(results: R[]): Standing<R> | undefined {
  if (results.length === 0) return undefined
  const recent = results.toSorted((a, b) => b.at - a.at).slice(0, RECENT_RESULTS)
  const average = Math.round(recent.reduce((sum, r) => sum + r.score, 0) / recent.length)
  return { status: statusOf(recent.length, average), average, results: recent }
}

function statusOf(count: number, average: number): ConceptStatus {
  if (count < MIN_RESULTS) return 'not-enough-data'
  if (average < WEAK_BELOW) return 'weak'
  if (average >= STRONG_FROM) return 'strong'
  return 'developing'
}

// A concept with both kinds of results ranks by the worse of the two.
const rank = ({ coding, quiz }: ConceptStanding) =>
  Math.min(...[coding, quiz].flatMap((s) => (s ? [WORST_FIRST.indexOf(s.status)] : [])))

// The names saved with the newest result, for a deleted topic or concept.
interface Saved {
  name: string
  at: number
}

interface ConceptGroup extends Saved {
  coding: CodingResult[]
  quiz: QuizResult[]
}

interface TopicGroup extends Saved {
  concepts: Map<string, ConceptGroup>
}

const keepNewest = (saved: Saved, name: string, at: number) => {
  if (at > saved.at) Object.assign(saved, { name, at })
}

// Concepts with counted results, by topic in the topics' order, deleted topics last.
export function conceptStandings(
  topics: Topic[],
  attempts: Attempt[],
  quizzes: Quiz[],
): TopicStandings[] {
  const groups = new Map<string, TopicGroup>()
  const groupOf = ({ topic, topic_name, result: { at } }: Found<Result>, { id, name }: Ref) => {
    const topicGroup: TopicGroup = groups.get(topic) ?? {
      name: topic_name,
      at,
      concepts: new Map(),
    }
    keepNewest(topicGroup, topic_name, at)
    groups.set(topic, topicGroup)
    const group: ConceptGroup = topicGroup.concepts.get(id) ?? { name, at, coding: [], quiz: [] }
    keepNewest(group, name, at)
    topicGroup.concepts.set(id, group)
    return group
  }
  for (const found of codingResults(attempts))
    for (const concept of found.concepts) groupOf(found, concept).coding.push(found.result)
  for (const found of quizResults(quizzes))
    for (const concept of found.concepts) groupOf(found, concept).quiz.push(found.result)

  const position = (id: string) => {
    const i = topics.findIndex((t) => t.id === id)
    return i < 0 ? topics.length : i
  }
  return [...groups]
    .map(([id, group]): TopicStandings => {
      const topic = topics.find((t) => t.id === id)
      return {
        id,
        name: topic?.name ?? group.name,
        concepts: [...group.concepts]
          .map(([concept, { name, coding, quiz }]): ConceptStanding => ({
            id: concept,
            name: topic?.concepts.find((c) => c.id === concept)?.name ?? name,
            coding: standing(coding),
            quiz: standing(quiz),
          }))
          .toSorted((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)),
      }
    })
    .toSorted((a, b) => position(a.id) - position(b.id) || a.name.localeCompare(b.name))
}
