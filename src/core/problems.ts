import {
  conceptRefs,
  type Difficulty,
  type Problem,
  type QuestionType,
  type Source,
  type Topic,
  type TopicFile,
} from '@/content/schema'
import { problemAttempts, type Attempt } from './attempt'
import { hasWords, searchWords } from './search'

export const SOLVED_SCORE = 90

export const PROBLEM_STATUSES = ['new', 'in-progress', 'solved', 'needs-work'] as const
export type ProblemStatus = (typeof PROBLEM_STATUSES)[number]

export interface ItemFilter {
  search?: string
  topic?: string
  // Concepts are unchecked by name, so a new concept starts checked.
  offConcepts?: string[]
  difficulty?: Difficulty
  status?: ProblemStatus
  source?: Source
  type?: QuestionType
}

// What the filters read: the problems list, the history of graded attempts and the libraries have it.
export interface Filterable {
  topic: { id: string; name: string }
  title: string
  concepts: EntryConcept[]
  difficulty: string
  status?: ProblemStatus
  source?: Source
  type?: QuestionType
}

// A concept no longer in its topic has no area.
interface EntryConcept {
  name: string
  area?: string
}

export interface ConceptGroup {
  area?: string
  names: string[]
}

export interface ProblemEntry extends Filterable {
  topic: Topic
  problem: Problem
  status: ProblemStatus
  latest?: Attempt
  graded?: Attempt
}

// Problem ids are unique only within a topic.
export function findProblem(
  files: TopicFile[],
  topic: string,
  problem: string,
): { topic: Topic; problem: Problem } | undefined {
  const file = files.find((f) => f.topic.id === topic)
  const found = file?.problems.find((p) => p.id === problem)
  return file && found && { topic: file.topic, problem: found }
}

// An open attempt is the one to come back to, so it outranks an earlier grade.
export function problemStatus(latest?: Attempt, graded?: Attempt): ProblemStatus {
  if (latest && !latest.grade) return 'in-progress'
  if (!graded?.grade) return 'new'
  return graded.grade.score >= SOLVED_SCORE ? 'solved' : 'needs-work'
}

// Hidden concepts show once the problem is solved or a hint is opened, and stay through a new
// attempt.
export const conceptsEarned = (latest?: Attempt, graded?: Attempt) =>
  [latest, graded].some((a) => a && (a.hints_used > 0 || (a.grade?.score ?? 0) >= SOLVED_SCORE))

export function problemEntries(topics: TopicFile[], attempts: Attempt[]): ProblemEntry[] {
  const attemptsOf = problemAttempts(attempts)
  return topics.flatMap(({ topic, problems }) =>
    problems.map((problem) => {
      const { latest, graded } = attemptsOf(topic.id, problem.id)
      return {
        topic,
        problem,
        title: problem.wordings[0].title,
        concepts: entryConcepts(topic, conceptRefs(topic, problem.concepts)),
        difficulty: problem.difficulty,
        latest,
        graded,
        status: problemStatus(latest, graded),
      }
    }),
  )
}

export function filterEntries<T extends Filterable>(entries: T[], filter: ItemFilter): T[] {
  const words = searchWords(filter.search ?? '')
  return entries.filter(
    (e) =>
      (!filter.topic || e.topic.id === filter.topic) &&
      // An entry without concepts, such as a broken one, shows whatever concepts are selected.
      (!filter.offConcepts ||
        e.concepts.length === 0 ||
        e.concepts.some((c) => !filter.offConcepts?.includes(c.name))) &&
      (!filter.difficulty || e.difficulty === filter.difficulty) &&
      (!filter.status || e.status === filter.status) &&
      (!filter.source || e.source === filter.source) &&
      (!filter.type || e.type === filter.type) &&
      hasWords([e.title, ...e.concepts.map((c) => c.name)].join(' '), words),
  )
}

export function entryConcepts(topic: Topic | undefined, refs: { id: string; name: string }[]) {
  return refs.map(({ id, name }): EntryConcept => ({
    name,
    area: topic?.concepts.find((c) => c.id === id)?.group,
  }))
}

// The concepts the entries have, by name under their areas in order of first use. The same name in two
// topics is one concept, and the same area is one area.
export function conceptGroups(entries: Filterable[], topic?: string): ConceptGroup[] {
  const groups = new Map<string | undefined, Set<string>>()
  for (const entry of entries.filter((e) => !topic || e.topic.id === topic))
    for (const { name, area } of entry.concepts) {
      if (!groups.has(area)) groups.set(area, new Set())
      groups.get(area)?.add(name)
    }
  return [...groups].map(([area, names]) => ({
    area,
    names: [...names].toSorted((a, b) => a.localeCompare(b)),
  }))
}

// A topic from an old address may be gone, and a status, a source or a type may be one the list
// cannot have; each would hide every entry while its field reads "All", so it is dropped. Unchecked
// concepts are kept only while the topic offers them, so all checked always reads as no filter.
export function applicableFilter(
  filter: ItemFilter,
  entries: Filterable[],
  statuses: readonly ProblemStatus[],
): ItemFilter {
  const topic = entries.some((e) => e.topic.id === filter.topic) ? filter.topic : undefined
  const offered = new Set(conceptGroups(entries, topic).flatMap((g) => g.names))
  const off = [...new Set(filter.offConcepts)].filter((name) => offered.has(name))
  const status = statuses.find((s) => s === filter.status)
  const source = entries.some((e) => e.source && e.source === filter.source)
    ? filter.source
    : undefined
  const type = entries.some((e) => e.type && e.type === filter.type) ? filter.type : undefined
  return { ...filter, topic, offConcepts: off.length ? off : undefined, status, source, type }
}

// A list as asked to be filtered: the filter as it applies, what it shows, and how to change it
// so it applies.
export function filterList<T extends Filterable>(
  asked: ItemFilter,
  entries: T[],
  statuses: readonly ProblemStatus[],
  onFilter: (filter: ItemFilter) => void,
) {
  const filter = applicableFilter(asked, entries, statuses)
  return {
    filter,
    shown: filterEntries(entries, filter),
    onFilter: (change: ItemFilter) => onFilter(applicableFilter(change, entries, statuses)),
  }
}
