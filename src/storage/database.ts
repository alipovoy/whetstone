import { openDB, type DBSchema, type IDBPObjectStore } from 'idb'
import {
  builtInsFor,
  DATABASE_VERSION,
  openRecords,
  putBuiltIns,
  type Connection,
  type Database,
  type StoredTopic,
  type StoreName,
} from './records'

const DATABASE_NAME = 'whetstone'
const PLACEHOLDER_ID = 'algorithms'

interface Schema extends DBSchema {
  attempts: { key: string; value: unknown }
  topics: { key: string; value: unknown }
  quizzes: { key: string; value: unknown }
}

// The topics store while the database upgrades.
type UpgradingTopics = IDBPObjectStore<Schema, StoreName[], 'topics', 'versionchange'>

export async function openDatabase(name = DATABASE_NAME): Promise<Database> {
  // Built-in topics are loaded only to create or upgrade the database; a browser without
  // databases() always loads them.
  const known = indexedDB.databases ? await indexedDB.databases() : []
  const version = known.find((d) => d.name === name)?.version ?? 0
  const builtIns = await builtInsFor(version)
  const connection: Connection = { elsewhere: 'in another tab', stopped: null }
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
      connection.stopped = `Whetstone was updated ${connection.elsewhere}. Reload this page.`
    },
  })
  return openRecords(connection, (store) => ({
    getAll: () => db.getAll(store),
    async write(id, check, record) {
      const tx = db.transaction(store, 'readwrite')
      check(await tx.store.get(id))
      await Promise.all([record ? tx.store.put(record) : tx.store.delete(id), tx.done])
    },
  }))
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
