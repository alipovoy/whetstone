import { openDB, type DBSchema, type IDBPDatabase, type IDBPObjectStore } from 'idb'
import type { z } from 'zod'
import type { BuiltInTopic } from '@/content'
import { AttemptSchema, type Attempt } from '@/core/attempt'
import { QuizSchema, type Quiz } from '@/core/quiz'
import { topicFromFile, TopicRecordSchema, type TopicRecord } from '@/core/topics'

const DATABASE_NAME = 'whetstone'
// Also bumped when built-in content changes, which reaches the topics the user has not changed.
export const DATABASE_VERSION = 10
const PLACEHOLDER_ID = 'algorithms'

interface Schema extends DBSchema {
  attempts: { key: string; value: unknown }
  topics: { key: string; value: unknown }
  quizzes: { key: string; value: unknown }
}

type StoreName = 'attempts' | 'topics' | 'quizzes'

// The topics store while the database upgrades.
type UpgradingTopics = IDBPObjectStore<Schema, StoreName[], 'topics', 'versionchange'>

interface Connection {
  db: IDBPDatabase<Schema>
  stopped: string | null
}

interface Database {
  attempts: Records<Attempt>
  topics: Records<TopicRecord>
  quizzes: Records<Quiz>
}

export async function openDatabase(name = DATABASE_NAME): Promise<Database> {
  // Built-in topics are loaded only to create or upgrade the database; a browser without
  // databases() always loads them.
  const known = indexedDB.databases ? await indexedDB.databases() : []
  const version = known.find((d) => d.name === name)?.version ?? 0
  const builtIns = version < DATABASE_VERSION ? (await import('@/content')).builtInTopics : []
  let connection: Connection | undefined
  const db = await openDB<Schema>(name, DATABASE_VERSION, {
    // Each database version adds its stores; later steps append a branch, never edit one.
    // Earlier branches no longer handle the placeholder topic, which version 7 replaces.
    upgrade(database, oldVersion, _newVersion, transaction) {
      if (oldVersion < 1) database.createObjectStore('attempts', { keyPath: 'id' })
      if (oldVersion < 2) database.createObjectStore('topics', { keyPath: 'id' })
      // Changes to stored records run one after another, each reading what the last one wrote.
      // A failed change aborts the upgrade, so it runs again on the next open.
      let changes = Promise.resolve()
      const topics = () => transaction.objectStore('topics')
      if (oldVersion < 4) database.createObjectStore('quizzes', { keyPath: 'id' })
      if (oldVersion < 5) changes = changes.then(() => addQuestionDifficulty(topics()))
      if (oldVersion < 6) {
        changes = changes.then(() => listConcepts(topics()))
        // Saved work copies one concept per item; resetting it is allowed while the format settles.
        if (oldVersion >= 1) void transaction.objectStore('attempts').clear()
        if (oldVersion >= 4) void transaction.objectStore('quizzes').clear()
      }
      // The first built-in topics replace the placeholder.
      if (oldVersion < 7) changes = changes.then(() => topics().delete(PLACEHOLDER_ID))
      changes = changes.then(() => putBuiltIns(topics(), builtIns, oldVersion))
      changes.catch(() => transaction.abort())
      // openDB rejects with the abort; the transaction's own promise would go unhandled.
      transaction.done.catch(() => undefined)
    },
    // A newer version of the app opened in another tab: let its upgrade through.
    blocking() {
      db.close()
      if (connection) connection.stopped = 'Whetstone was updated in another tab. Reload this page.'
    },
  })
  connection = { db, stopped: null }
  return {
    attempts: new Records(connection, 'attempts', AttemptSchema),
    topics: new Records(connection, 'topics', TopicRecordSchema),
    quizzes: new Records(connection, 'quizzes', QuizSchema),
  }
}

// A built-in topic is added by the version that brings it, so one the user deleted stays deleted.
// Later versions bring their content to it while the user has not changed it, keeping its place.
async function putBuiltIns(topics: UpgradingTopics, files: BuiltInTopic[], oldVersion: number) {
  const now = Date.now()
  for (const file of files) {
    if (file.since > oldVersion) {
      await topics.put(topicFromFile(file, now))
      continue
    }
    const stored = (await topics.get(file.topic.id)) as StoredTopic | undefined
    const created = stored?.created_at
    if (typeof created === 'number' && stored?.updated_at === created)
      await topics.put(topicFromFile(file, created))
  }
}

// Questions became graded by difficulty: stored ones start as Easy.
async function addQuestionDifficulty(topics: UpgradingTopics) {
  for (const stored of (await topics.getAll()) as StoredTopic[]) {
    // A record of another shape is left for the schema to skip, not allowed to fail the upgrade.
    if (!Array.isArray(stored?.questions)) continue
    const missing = (q: unknown): q is Record<string, unknown> =>
      typeof q === 'object' && q !== null && !('difficulty' in q)
    if (!stored.questions.some(missing)) continue
    const questions = stored.questions.map((q) => (missing(q) ? { ...q, difficulty: 'Easy' } : q))
    await topics.put({ ...stored, questions })
  }
}

// Items got a list of concepts: a list of their one concept.
async function listConcepts(topics: UpgradingTopics) {
  const single = (item: unknown): item is { concept: unknown } =>
    typeof item === 'object' && item !== null && 'concept' in item
  for (const stored of (await topics.getAll()) as StoredTopic[]) {
    // A record of another shape is left for the schema to skip, not allowed to fail the upgrade.
    if (typeof stored !== 'object' || stored === null) continue
    const listed = (items: unknown) =>
      Array.isArray(items)
        ? items.map((item: unknown) => {
            if (!single(item)) return item
            const { concept, ...rest } = item
            return { ...rest, concepts: [concept] }
          })
        : items
    const lists = [stored.problems, stored.questions]
    if (!lists.some((items) => Array.isArray(items) && items.some(single))) continue
    await topics.put({
      ...stored,
      problems: listed(stored.problems),
      questions: listed(stored.questions),
    })
  }
}

interface StoredTopic {
  id: string
  created_at?: unknown
  updated_at?: unknown
  problems?: unknown
  questions?: unknown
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
  private readonly store: StoreName
  private readonly schema: z.ZodType<T>
  // updated_at of each record as this tab last read or wrote it, to detect writes from other tabs.
  private readonly known = new Map<string, number>()
  private writes: Promise<unknown> = Promise.resolve()

  constructor(connection: Connection, store: StoreName, schema: z.ZodType<T>) {
    this.connection = connection
    this.store = store
    this.schema = schema
  }

  async all(): Promise<Saved<T>> {
    const raw = await this.connection.db.getAll(this.store)
    const records: T[] = []
    for (const record of raw) {
      const parsed = this.schema.safeParse(record)
      if (parsed.success) {
        records.push(parsed.data)
        this.known.set(parsed.data.id, parsed.data.updated_at)
      } else {
        console.warn(`Skipped a saved ${this.store} record of another version`, parsed.error)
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
    const tx = this.connection.db.transaction(this.store, 'readwrite')
    const raw = await tx.store.get(id)
    const stored = this.schema.safeParse(raw)
    // A record this tab has read but that is gone was deleted by another tab.
    const deleted = raw === undefined && this.known.has(id)
    if (deleted || (stored.success && stored.data.updated_at !== this.known.get(id))) {
      this.connection.stopped =
        'This work was changed in another tab. Reload this page to continue from there.'
      throw new Error(this.connection.stopped)
    }
    await Promise.all([record ? tx.store.put(record) : tx.store.delete(id), tx.done])
    if (record) this.known.set(id, record.updated_at)
    else this.known.delete(id)
  }
}

// A change without a record deletes.
interface Change<T> {
  id: string
  record?: T
}
