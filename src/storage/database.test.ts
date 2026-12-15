import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { describe, expect, it, vi } from 'vitest'
import { builtInTopics } from '@/content'
import { startAttempt } from '@/core/attempt'
import { topicFromFile } from '@/core/topics'
import { openDatabase } from './database'
import { DATABASE_VERSION, FIRST_VERSION } from './records'

const [builtIn] = builtInTopics
const problem = builtIn.problems[0]
const builtInIds = builtInTopics.map((file) => file.topic.id)
// A topic of the user's, filled with copies of built-in items.
const own = topicFromFile({ ...builtIn, topic: { ...builtIn.topic, id: 'own' } }, 2)
const ID = '00000000-0000-4000-8000-000000000001'
let counter = 0
const freshName = () => `whetstone-test-${++counter}`
// A database of another version, with its stores and nothing in them.
const openVersion = (name: string, version: number) =>
  openDB(name, version, {
    upgrade(db) {
      for (const store of ['attempts', 'topics', 'quizzes'])
        db.createObjectStore(store, { keyPath: 'id' })
    },
  })

describe('openDatabase', () => {
  it('keeps attempts across connections and overwrites by id', async () => {
    const name = freshName()
    const { attempts } = await openDatabase(name)
    const attempt = startAttempt(ID, 't', problem, 'draft', 1)
    await Promise.all([
      attempts.put(attempt),
      attempts.put({ ...attempt, code: 'edited', updated_at: 2 }),
    ])

    const second = await openDatabase(name)
    expect(await second.attempts.all()).toEqual({
      records: [{ ...attempt, code: 'edited', updated_at: 2 }],
      skipped: 0,
    })
  })

  it('loads the built-in topics only to create or upgrade the database', async () => {
    const name = freshName()
    await openDatabase(name)
    vi.doMock('@/content', () => {
      throw new Error('Built-in topics loaded')
    })
    try {
      const { topics } = await openDatabase(name)
      expect((await topics.all()).records).toHaveLength(builtInTopics.length)
    } finally {
      vi.doUnmock('@/content')
    }
  })

  it('skips records it cannot read instead of failing', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const name = freshName()
    const { attempts } = await openDatabase(name)
    await attempts.put(startAttempt(ID, 't', problem, '', 1))
    const db = await openDB(name)
    await db.put('attempts', { id: 'old', version: 0 })
    db.close()

    const saved = await attempts.all()
    expect(saved.records.map((a) => a.id)).toEqual([ID])
    expect(saved.skipped).toBe(1)
  })

  it('refuses to overwrite or delete work saved by another tab', async () => {
    const name = freshName()
    const attempt = startAttempt(ID, 't', problem, 'draft', 1)
    const tabA = (await openDatabase(name)).attempts
    await tabA.put(attempt)
    const tabB = (await openDatabase(name)).attempts
    await tabB.all()
    await tabB.put({ ...attempt, code: 'from B', updated_at: 2 })

    await expect(tabA.delete(ID)).rejects.toThrow('changed in another tab')
    await expect(tabA.put({ ...attempt, code: 'stale A', updated_at: 3 })).rejects.toThrow(
      'changed in another tab',
    )
    expect((await tabB.all()).records[0].code).toBe('from B')
  })

  it('refuses to bring back a record another tab deleted', async () => {
    const name = freshName()
    const tabA = (await openDatabase(name)).topics
    const [topic] = (await tabA.all()).records
    const tabB = (await openDatabase(name)).topics
    await tabB.all()
    await tabB.delete(topic.id)

    await expect(tabA.put({ ...topic, name: 'stale', updated_at: 5 })).rejects.toThrow(
      'changed in another tab',
    )
    expect((await tabB.all()).records.map((t) => t.id)).not.toContain(topic.id)
  })

  it('closes its connection when a newer version opens the database', async () => {
    const name = freshName()
    const { attempts } = await openDatabase(name)
    const newer = await openDB(name, DATABASE_VERSION + 1)
    newer.close()
    await expect(attempts.put(startAttempt(ID, 't', problem, '', 1))).rejects.toThrow(
      'updated in another tab',
    )
  })

  it('starts with the built-in topics', async () => {
    const { records } = await (await openDatabase(freshName())).topics.all()
    expect(records.map((t) => t.id)).toEqual(builtInIds.toSorted())
    for (const file of builtInTopics) {
      expect(records.find((t) => t.id === file.topic.id)).toMatchObject({
        name: file.topic.name,
        enabled: true,
        concepts: file.topic.concepts,
        problems: file.problems,
        questions: file.questions,
      })
    }
  })

  it('starts again from a database older than the first version it keeps', async () => {
    const name = freshName()
    const old = await openVersion(name, FIRST_VERSION - 1)
    await old.put('topics', own)
    await old.put('attempts', startAttempt(ID, 't', problem, 'gone', 1))
    old.close()

    const db = await openDatabase(name)
    expect((await db.topics.all()).records.map((t) => t.id)).toEqual(builtInIds.toSorted())
    expect((await db.attempts.all()).records).toEqual([])
  })

  const stored = (id: string, at: number) =>
    topicFromFile(
      builtInTopics.find((f) => f.topic.id === id)!,
      at,
    )

  it('keeps the old version when an upgrade fails, and upgrades on the next open', async () => {
    const name = freshName()
    const old = await openVersion(name, FIRST_VERSION)
    await old.put('topics', { ...stored('algorithms', 5), problems: [] })
    old.close()
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => {
      throw new Error('Disk full')
    })
    await expect(openDatabase(name)).rejects.toThrow()
    expect((await indexedDB.databases()).find((d) => d.name === name)?.version).toBe(FIRST_VERSION)

    const { records } = await (await openDatabase(name)).topics.all()
    expect(records).toEqual([stored('algorithms', 5)])
  })

  it('brings new built-in content to the built-in topics the user has not changed', async () => {
    const name = freshName()
    const old = await openVersion(name, FIRST_VERSION)
    await old.put('topics', { ...stored('algorithms', 5), problems: [], questions: [] })
    await old.put('topics', { ...stored('testing', 5), problems: [], updated_at: 6 })
    await old.put('topics', own)
    old.close()

    const { records } = await (await openDatabase(name)).topics.all()
    expect(records.map((t) => t.id)).toEqual(['algorithms', 'own', 'testing'])
    expect(records[0]).toEqual(stored('algorithms', 5))
    expect(records[1]).toEqual(own)
    expect(records[2].problems).toEqual([])
  })

  // Changed built-in content reaches existing databases only with a new database version.
  it('has a database version for the built-in content: bump it, then update the checksum', () => {
    let checksum = 0
    for (const char of JSON.stringify(builtInTopics))
      checksum = (checksum * 31 + char.charCodeAt(0)) | 0
    expect(`${DATABASE_VERSION} ${checksum}`).toBe('11 -1246181518')
  })

  it('does not bring back a deleted built-in topic', async () => {
    const name = freshName()
    const { topics } = await openDatabase(name)
    await topics.all()
    await topics.delete(builtIn.topic.id)

    const { records } = await (await openDatabase(name)).topics.all()
    expect(records.map((t) => t.id)).toEqual(
      builtInIds.filter((id) => id !== builtIn.topic.id).toSorted(),
    )
  })
})
