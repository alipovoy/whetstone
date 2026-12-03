import { z } from 'zod'
import type { Problem } from '@/content/schema'
import { AttemptSchema, type Attempt } from './attempt'
import { QuizSchema, type Quiz } from './quiz'
import {
  deleteItem,
  served,
  storedConcepts,
  TopicRecordSchema,
  withoutUnused,
  type TopicRecord,
} from './topics'

// Bumped when the file's shape changes. Each record keeps its own version, so a record of another
// version is skipped, not the file.
const BACKUP_VERSION = 1

const BackupSchema = z.object({
  app: z.literal('whetstone'),
  version: z.literal(BACKUP_VERSION),
  appearance: z.object({ theme: z.string(), scheme: z.string() }),
  topics: z.array(z.unknown()),
  attempts: z.array(z.unknown()),
  quizzes: z.array(z.unknown()),
})

export interface Saved {
  topics: TopicRecord[]
  attempts: Attempt[]
  quizzes: Quiz[]
}

export interface Appearance {
  theme: string
  scheme: string
}

export function backupText(saved: Saved, appearance: Appearance): string {
  const backup: z.infer<typeof BackupSchema> = {
    app: 'whetstone',
    version: BACKUP_VERSION,
    appearance,
    ...saved,
  }
  return JSON.stringify(backup)
}

// Records of one store in the file: new ones, newer copies of saved ones, and how many are already
// saved as they are or newer, or cannot be read.
export interface Incoming<T> {
  added: T[]
  updated: T[]
  skipped: number
}

export interface ImportPlan {
  topics: Incoming<TopicRecord>
  attempts: Incoming<Attempt>
  quizzes: Incoming<Quiz>
  appearance: Appearance
}

export function planImport(text: string, saved: Saved): ImportPlan | { error: string } {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return { error: 'The file is not JSON.' }
  }
  const backup = BackupSchema.safeParse(json)
  if (!backup.success) return { error: 'The file is not a Whetstone export of this version.' }
  const { data } = backup
  return {
    topics: incoming(data.topics, TopicRecordSchema, saved.topics),
    attempts: incoming(data.attempts, AttemptSchema, saved.attempts),
    quizzes: incoming(data.quizzes, QuizSchema, saved.quizzes),
    appearance: data.appearance,
  }
}

// A record replaces the saved one only when it is newer.
function incoming<T extends { id: string; updated_at: number }>(
  raw: unknown[],
  schema: z.ZodType<T>,
  saved: T[],
): Incoming<T> {
  const plan: Incoming<T> = { added: [], updated: [], skipped: 0 }
  const byId = new Map(saved.map((s) => [s.id, s]))
  for (const item of raw) {
    const parsed = schema.safeParse(item)
    if (!parsed.success) {
      plan.skipped++
      continue
    }
    const record = parsed.data
    const current = byId.get(record.id)
    if (!current) plan.added.push(record)
    else if (record.updated_at > current.updated_at) plan.updated.push(record)
    else plan.skipped++
  }
  return plan
}

export interface ToCheck {
  topic: TopicRecord
  problem: Problem
}

// A problem is served only after its check in Python. One the same as a saved problem of its topic
// was checked when that was added.
export function problemsToCheck(plan: ImportPlan, saved: TopicRecord[]): ToCheck[] {
  return [...plan.topics.added, ...plan.topics.updated].flatMap((topic) => {
    const current = saved.find((s) => s.id === topic.id)
    const checked = new Set(current ? served(current).problems.map((p) => JSON.stringify(p)) : [])
    return served(topic)
      .problems.filter((p) => !checked.has(JSON.stringify(p)))
      .map((problem) => ({ topic, problem }))
  })
}

// The plan without the problems that failed their check. A saved problem keeps its saved copy,
// with the concepts it uses.
export function leaveOut(plan: ImportPlan, failed: ToCheck[], saved: TopicRecord[]): ImportPlan {
  const without = (topic: TopicRecord) => {
    const current = saved.find((s) => s.id === topic.id)
    return failed
      .filter((f) => f.topic.id === topic.id)
      .reduce((t, { problem: { id } }) => {
        const kept = current?.problems.find((p) => p.id === id)
        if (!current || !kept) return deleteItem(t, 'problems', id)
        const uses = new Set(storedConcepts(kept))
        const missing = current.concepts.filter(
          (c) => uses.has(c.id) && !t.concepts.some((own) => own.id === c.id),
        )
        return withoutUnused({
          ...t,
          concepts: [...t.concepts, ...missing],
          problems: t.problems.map((p) => (p.id === id ? kept : p)),
        })
      }, topic)
  }
  const { added, updated, skipped } = plan.topics
  return {
    ...plan,
    topics: { added: added.map(without), updated: updated.map(without), skipped },
  }
}
