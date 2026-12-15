import type { z } from 'zod'
import type { TopicFile } from '@/content/schema'
import { AttemptSchema, type Attempt } from '@/core/attempt'
import { QuizSchema, type Quiz } from '@/core/quiz'
import { topicFromFile, TopicRecordSchema, type TopicRecord } from '@/core/topics'

// Also bumped when built-in content changes, which reaches the topics the user has not changed.
// Both databases upgrade to it: a change to stored records goes to database.ts and claudeDatabase.ts.
export const DATABASE_VERSION = 11
// The oldest version an upgrade keeps: an older database starts again with the built-in topics.
export const FIRST_VERSION = 10

export type StoreName = 'attempts' | 'topics' | 'quizzes'

export interface Database {
  attempts: Records<Attempt>
  topics: Records<TopicRecord>
  quizzes: Records<Quiz>
}

// One kind of record, where a database keeps it.
interface Store {
  getAll(): Promise<unknown[]>
  // Writes the record, or deletes it without one, once check has accepted what is stored now.
  write(id: string, check: (stored: unknown) => void, record?: Stored): Promise<void>
}

// What a database tells about itself: where else its work can change, and once it can no longer
// save, why.
export interface Connection {
  elsewhere: string
  stopped: string | null
}

export function openRecords(connection: Connection, store: (name: StoreName) => Store): Database {
  const records = <T extends Stored>(name: StoreName, schema: z.ZodType<T>) =>
    new Records(connection, store(name), name, schema)
  return {
    attempts: records('attempts', AttemptSchema),
    topics: records('topics', TopicRecordSchema),
    quizzes: records('quizzes', QuizSchema),
  }
}

// The built-in topics, loaded only to create or upgrade a database of this version.
export async function builtInsFor(version: number): Promise<TopicFile[]> {
  return version < DATABASE_VERSION ? (await import('@/content')).builtInTopics : []
}

interface Topics {
  get(id: string): Promise<unknown>
  put(topic: TopicRecord): Promise<unknown>
}

// A new database gets every built-in topic. An upgrade brings new content to the ones the user has
// not changed, keeping their place; one the user deleted stays deleted.
export async function putBuiltIns(topics: Topics, files: TopicFile[], fresh: boolean) {
  const now = Date.now()
  for (const file of files) {
    if (fresh) {
      await topics.put(topicFromFile(file, now))
      continue
    }
    const stored = (await topics.get(file.topic.id)) as StoredTopic | undefined
    const created = stored?.created_at
    if (typeof created === 'number' && stored?.updated_at === created)
      await topics.put(topicFromFile(file, created))
  }
}

interface StoredTopic {
  created_at?: unknown
  updated_at?: unknown
}

interface Saved<T> {
  records: T[]
  skipped: number
}

export interface Stored {
  id: string
  updated_at: number
}

export class Records<T extends Stored> {
  private readonly connection: Connection
  private readonly store: Store
  private readonly name: StoreName
  private readonly schema: z.ZodType<T>
  // updated_at of each record as this tab last read or wrote it, to detect writes from elsewhere.
  private readonly known = new Map<string, number>()
  private writes: Promise<unknown> = Promise.resolve()

  constructor(connection: Connection, store: Store, name: StoreName, schema: z.ZodType<T>) {
    this.connection = connection
    this.store = store
    this.name = name
    this.schema = schema
  }

  async all(): Promise<Saved<T>> {
    const raw = await this.store.getAll()
    const records: T[] = []
    for (const record of raw) {
      const parsed = this.schema.safeParse(record)
      if (parsed.success) {
        records.push(parsed.data)
        this.known.set(parsed.data.id, parsed.data.updated_at)
      } else {
        console.warn(`Skipped a saved ${this.name} record of another version`, parsed.error)
      }
    }
    return { records, skipped: raw.length - records.length }
  }

  put(record: T): Promise<void> {
    return this.queue({ id: record.id, record })
  }

  delete(id: string): Promise<void> {
    return this.queue({ id })
  }

  // Writes run one at a time, so each checks against what this tab wrote before it.
  private queue(change: Change<T>): Promise<void> {
    const write = this.writes.then(() => this.write(change))
    this.writes = write.catch(() => undefined)
    return write
  }

  private async write({ id, record }: Change<T>): Promise<void> {
    if (this.connection.stopped) throw new Error(this.connection.stopped)
    const check = (raw: unknown) => {
      const stored = this.schema.safeParse(raw)
      // A record this tab has read but that is gone was deleted elsewhere.
      const deleted = raw === undefined && this.known.has(id)
      if (deleted || (stored.success && stored.data.updated_at !== this.known.get(id))) {
        this.connection.stopped = `This work was changed ${this.connection.elsewhere}. Reload this page to continue from there.`
        throw new Error(this.connection.stopped)
      }
    }
    await this.store.write(id, check, record)
    if (record) this.known.set(id, record.updated_at)
    else this.known.delete(id)
  }
}

// A change without a record deletes.
interface Change<T> {
  id: string
  record?: T
}
