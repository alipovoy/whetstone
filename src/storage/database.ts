import { openDB, type DBSchema } from 'idb'
import {
  builtInsFor,
  DATABASE_VERSION,
  FIRST_VERSION,
  openRecords,
  putBuiltIns,
  type Connection,
  type Database,
  type StoreName,
} from './records'

const DATABASE_NAME = 'whetstone'
const STORES: StoreName[] = ['attempts', 'topics', 'quizzes']

interface Schema extends DBSchema {
  attempts: { key: string; value: unknown }
  topics: { key: string; value: unknown }
  quizzes: { key: string; value: unknown }
}

export async function openDatabase(name = DATABASE_NAME): Promise<Database> {
  // Built-in topics are loaded only to create or upgrade the database; a browser without
  // databases() always loads them.
  const known = indexedDB.databases ? await indexedDB.databases() : []
  const version = known.find((d) => d.name === name)?.version ?? 0
  const builtIns = await builtInsFor(version)
  const connection: Connection = { elsewhere: 'in another tab', stopped: null }
  const db = await openDB<Schema>(name, DATABASE_VERSION, {
    upgrade(database, oldVersion, _newVersion, transaction) {
      const fresh = oldVersion < FIRST_VERSION
      if (fresh) {
        for (const store of [...database.objectStoreNames]) database.deleteObjectStore(store)
        for (const store of STORES) database.createObjectStore(store, { keyPath: 'id' })
      }
      // A failed upgrade aborts, so it runs again on the next open.
      putBuiltIns(transaction.objectStore('topics'), builtIns, fresh).catch(() =>
        transaction.abort(),
      )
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
