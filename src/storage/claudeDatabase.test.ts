import { afterEach, describe, expect, it, vi } from 'vitest'
import { builtInTopics } from '@/content'
import { startAttempt } from '@/core/attempt'
import { startQuiz } from '@/core/quiz'
import { topicFromFile } from '@/core/topics'
import { openClaudeDatabase } from './claudeDatabase'
import { DATABASE_VERSION } from './records'

const [builtIn] = builtInTopics
const builtInIds = builtInTopics.map((file) => file.topic.id)
const ID = '00000000-0000-4000-8000-000000000001'
const HOME = 'data/users/viewer/whetstone'

// claude.ai's host as far as Whetstone uses it: db documents in memory, one viewer. Offline, reads
// answer from an empty cache, as when the store cannot be reached. Like the host, it refuses a path
// that is not one of a document or collection, and a body that is not plain JSON.
function fakeHost({ id = 'viewer' as string | null, canWrite = true as boolean | null } = {}) {
  const host = { offline: false, docs: new Map<string, Record<string, unknown>>() }
  const { docs } = host
  const leases = new Map<string, { holder: string; until: number }>()
  const listeners = new Map<string, ((snapshot: unknown) => void)[]>()
  const metadata = () => ({ fromCache: host.offline })
  const snapshot = (path: string) => ({
    data: () => (host.offline ? undefined : docs.get(path)),
    metadata: metadata(),
  })
  const checked = (path: string, kind: 'document' | 'collection') => {
    const segments = path.split('/')
    const parity = kind === 'document' ? 0 : 1
    if (
      segments.length % 2 !== parity ||
      segments.some((segment) => !/^[\w\-.~:@+]+$/.test(segment) || /^\.\.?$/.test(segment))
    )
      throw new TypeError(`Not a ${kind} path: ${path}`)
    return path
  }
  const json = (data: unknown) =>
    JSON.parse(
      JSON.stringify(data, (_key, value: unknown) => {
        if (value === undefined) throw new TypeError('A body is plain JSON')
        return value
      }),
    )
  const doc = (path: string) => ({
    get: async () => snapshot(checked(path, 'document')),
    set: async (data: Record<string, unknown>) => {
      docs.set(checked(path, 'document'), json(data))
      for (const listener of listeners.get(path) ?? []) listener(snapshot(path))
    },
    delete: async () => void docs.delete(path),
    acquire: async ({ holder, ttlMs }: { holder: string; ttlMs: number }) => {
      const lease = leases.get(path)
      if (lease && lease.holder !== holder && lease.until > Date.now()) return { acquired: false }
      leases.set(path, { holder, until: Date.now() + ttlMs })
      return { acquired: true }
    },
    onSnapshot: (next: (snapshot: unknown) => void) => {
      listeners.set(path, [...(listeners.get(path) ?? []), next])
      next(snapshot(path))
      return () => undefined
    },
    collection: (name: string) => collection(checked(`${path}/${name}`, 'collection')),
  })
  const collection = (path: string) => ({
    get: async () => ({
      docs: host.offline
        ? []
        : [...docs.keys()]
            .filter(
              (key) => key.startsWith(`${path}/`) && !key.slice(path.length + 1).includes('/'),
            )
            .toSorted()
            .map((key) => snapshot(key)),
      metadata: metadata(),
    }),
    doc: (docId: string) => doc(checked(`${path}/${docId}`, 'document')),
  })
  const capabilities: Record<string, unknown> = {
    db: { doc },
    user: { id: async () => id, can: async () => canWrite },
  }
  return Object.assign(host, {
    doc,
    claude: { use: async (name: string) => capabilities[name] ?? null },
  })
}

afterEach(() => vi.useRealTimers())

describe('openClaudeDatabase', () => {
  it("keeps the viewer's work in their own documents, starting with the built-in topics", async () => {
    const host = fakeHost()
    const first = await openClaudeDatabase(host.claude)
    const attempt = startAttempt(ID, 't', builtIn.problems[0], 'draft', 1)
    await first.attempts.put(attempt)
    const [kept, deleted] = (await first.topics.all()).records
    await first.topics.delete(deleted.id)

    const second = await openClaudeDatabase(host.claude)
    expect((await second.attempts.all()).records).toEqual([attempt])
    const { records } = await second.topics.all()
    expect(records.map((t) => t.id)).toEqual(
      builtInIds.filter((id) => id !== deleted.id).toSorted(),
    )
    const file = builtInTopics.find((f) => f.topic.id === kept.id)!
    expect(records.find((t) => t.id === kept.id)).toMatchObject({
      problems: file.problems,
      questions: file.questions,
    })
    expect([...host.docs.keys()].every((path) => path.startsWith(HOME))).toBe(true)
  })

  it.each([
    ['without the db capability', { use: async () => null }],
    ['for a signed-out viewer', fakeHost({ id: null }).claude],
    ['for a viewer who may not write', fakeHost({ canWrite: false }).claude],
    ['outside claude.ai', undefined],
  ])('does not save %s', async (_case, claude) => {
    await expect(openClaudeDatabase(claude)).rejects.toThrow('saves work only for a signed-in')
  })

  it('saves for a viewer whose write level the host does not tell', async () => {
    const { attempts } = await openClaudeDatabase(fakeHost({ canWrite: null }).claude)
    await expect(
      attempts.put(startAttempt(ID, 't', builtIn.problems[0], '', 1)),
    ).resolves.toBeUndefined()
  })

  it('saves an untimed quiz, whose deadline is left unset', async () => {
    const host = fakeHost()
    const questions = builtIn.questions
      .slice(0, 5)
      .map((question) => ({ topic: builtIn.topic, question, areas: [] }))
    const quiz = startQuiz(ID, { questions, timed: false }, 1)
    await (await openClaudeDatabase(host.claude)).quizzes.put(quiz)

    expect((await (await openClaudeDatabase(host.claude)).quizzes.all()).records).toEqual([quiz])
  })

  it('refuses to overwrite work saved in another tab or on another device', async () => {
    const host = fakeHost()
    const attempt = startAttempt(ID, 't', builtIn.problems[0], 'draft', 1)
    const here = (await openClaudeDatabase(host.claude)).attempts
    await here.put(attempt)
    const there = (await openClaudeDatabase(host.claude)).attempts
    await there.all()
    await there.put({ ...attempt, code: 'from there', updated_at: 2 })

    await expect(here.put({ ...attempt, code: 'stale', updated_at: 3 })).rejects.toThrow(
      'changed in another tab or on another device',
    )
    expect((await there.all()).records[0].code).toBe('from there')
  })

  it('upgrades the built-in topics the viewer has not changed, keeping their changes and deletions', async () => {
    const host = fakeHost()
    const stored = (id: string) =>
      topicFromFile(
        builtInTopics.find((f) => f.topic.id === id)!,
        5,
      )
    host.docs.set(HOME, { version: DATABASE_VERSION - 1 })
    host.docs.set(`${HOME}/topics/algorithms`, { ...stored('algorithms'), problems: [] })
    host.docs.set(`${HOME}/topics/testing`, { ...stored('testing'), problems: [], updated_at: 6 })

    const { records } = await (await openClaudeDatabase(host.claude)).topics.all()
    expect(records.map((t) => t.id)).toEqual(['algorithms', 'testing'])
    expect(records[0]).toEqual(stored('algorithms'))
    expect(records[1].problems).toEqual([])
    expect(host.docs.get(HOME)).toEqual({ version: DATABASE_VERSION })
  })

  it('brings the built-in topics once when two tabs open at the same time', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] })
    const host = fakeHost()
    const set = vi.spyOn(host.docs, 'set')
    const both = Promise.all([openClaudeDatabase(host.claude), openClaudeDatabase(host.claude)])
    await vi.advanceTimersByTimeAsync(1000)
    await both

    const topicWrites = set.mock.calls.filter(([path]) => path.startsWith(`${HOME}/topics/`))
    expect(topicWrites).toHaveLength(builtInIds.length)
  })

  it('stops bringing the built-in topics once held up past its lease', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const host = fakeHost()
    vi.spyOn(host.docs, 'set').mockImplementationOnce(function (this: typeof host.docs, ...args) {
      vi.setSystemTime(Date.now() + 10_000)
      return Map.prototype.set.apply(this, args)
    })
    await expect(openClaudeDatabase(host.claude)).rejects.toThrow('Another tab is updating')
    expect(host.docs.has(HOME)).toBe(false)
  })

  it('does not bring the built-in topics while the store cannot be reached', async () => {
    const host = fakeHost()
    host.offline = true
    await expect(openClaudeDatabase(host.claude)).rejects.toThrow('could not be reached')
    expect(host.docs.size).toBe(0)
  })

  it('does not save over work it cannot read from the store', async () => {
    const host = fakeHost()
    const { attempts } = await openClaudeDatabase(host.claude)
    host.offline = true
    await expect(attempts.put(startAttempt(ID, 't', builtIn.problems[0], '', 1))).rejects.toThrow(
      'could not be reached',
    )
    host.offline = false
    expect((await attempts.all()).records).toEqual([])
  })

  it('stops saving once a newer version opens the work elsewhere', async () => {
    const host = fakeHost()
    const { attempts } = await openClaudeDatabase(host.claude)
    await host.doc(HOME).set({ version: DATABASE_VERSION + 1 })
    await expect(attempts.put(startAttempt(ID, 't', builtIn.problems[0], '', 1))).rejects.toThrow(
      'updated in another tab or on another device',
    )
  })

  it('refuses work saved by a newer version', async () => {
    const host = fakeHost()
    host.docs.set(HOME, { version: DATABASE_VERSION + 1 })
    await expect(openClaudeDatabase(host.claude)).rejects.toThrow('newer version of Whetstone')
  })
})
