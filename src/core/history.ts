import { RETIRED_CONCEPTS } from '@/content/retired'
import type { Topic } from '@/content/schema'
import type { Attempt, Grade } from './attempt'
import { entryConcepts, problemStatus, type Filterable, type ProblemStatus } from './problems'
import type { Quiz } from './quiz'

export const HISTORY_STATUSES = ['solved', 'needs-work'] as const

export interface HistoryEntry extends Filterable {
  attempt: Attempt
  grade: Grade
  status: ProblemStatus
}

// A grade keeps the problem as asked, so an attempt reads the same after its problem changes or
// goes. Only the topic's current name and the concepts' areas come from the topic, if it is kept.
export function historyEntries(topics: Topic[], attempts: Attempt[]): HistoryEntry[] {
  return attempts
    .flatMap((attempt) => {
      const { grade } = attempt
      if (!grade) return []
      const { asked } = grade
      const topic = topics.find((t) => t.id === attempt.topic)
      return [
        {
          attempt,
          grade,
          topic: { id: attempt.topic, name: topic?.name ?? asked.topic_name },
          title: asked.wording.title,
          concepts: entryConcepts(topic, asked.concepts),
          difficulty: asked.difficulty,
          status: problemStatus(attempt, attempt),
        },
      ]
    })
    .toSorted((a, b) => b.grade.at - a.grade.at)
}

export interface WorkIds {
  attempts: string[]
  quizzes: string[]
}

// Saved work made for older built-in content: it names a retired concept that its topic no longer
// has. A topic the user changed keeps its concepts, and work on it stays current.
export function outdatedWork(
  topics: Pick<Topic, 'id' | 'concepts'>[],
  attempts: Attempt[],
  quizzes: Quiz[],
): WorkIds {
  const outdated = (topic: string, concepts: { id: string }[]) => {
    const retired = RETIRED_CONCEPTS.get(topic) ?? []
    const kept = topics.find((t) => t.id === topic)?.concepts ?? []
    return concepts.some(({ id }) => retired.includes(id) && !kept.some((c) => c.id === id))
  }
  return {
    attempts: attempts
      .filter((a) => a.grade && outdated(a.topic, a.grade.asked.concepts))
      .map((a) => a.id),
    quizzes: quizzes
      .filter((q) => q.questions.some((shown) => outdated(shown.topic, shown.concepts)))
      .map((q) => q.id),
  }
}
