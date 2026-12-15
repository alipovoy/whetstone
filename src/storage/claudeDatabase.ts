import {
  builtInsFor,
  DATABASE_VERSION,
  FIRST_VERSION,
  openRecords,
  putBuiltIns,
  type Connection,
  type Database,
  type Stored,
} from './records'

// The parts of claude.ai's db and user capabilities used here.
interface Snapshot {
  data(): Record<string, unknown> | undefined
  metadata: { fromCache: boolean }
}

interface DocumentReference {
  get(): Promise<Snapshot>
  set(data: Record<string, unknown>): Promise<void>
  delete(): Promise<void>
  acquire(options: { holder: string; ttlMs: number }): Promise<{ acquired: boolean }>
  onSnapshot(next: (snapshot: Snapshot) => void, error: () => void): () => void
  collection(path: string): CollectionReference
}

interface CollectionReference {
  get(): Promise<{ docs: Snapshot[]; metadata: { fromCache: boolean } }>
  doc(id: string): DocumentReference
}

interface ClaudeDb {
  doc(path: string): DocumentReference
}

interface ClaudeUser {
  id(): Promise<string | null>
  can(name: string): Promise<boolean | null>
}

const NOT_SAVED =
  "claude.ai saves work only for a signed-in viewer the artifact's owner lets contribute."
// How long one tab holds the upgrade between writes, so another takes over soon after a reload.
const UPGRADE_LEASE = 10_000

// Each viewer's work is private to them, in documents under their own path.
export async function openClaudeDatabase(claude: Window['claude']): Promise<Database> {
  const [db, user] = (await Promise.all([claude?.use('db'), claude?.use('user')])) as [
    ClaudeDb | null | undefined,
    ClaudeUser | null | undefined,
  ]
  const [id, canWrite] = await Promise.all([user?.id(), user?.can('data.write')])
  // A viewer below Contributor can neither write nor read their own documents.
  if (!db || !id || canWrite === false) throw new Error(NOT_SAVED)
  const home = db.doc(`data/users/${id}/whetstone`)
  await upgrade(home)
  const connection: Connection = {
    elsewhere: 'in another tab or on another device',
    stopped: null,
  }
  // A newer version opened elsewhere may change what it stores: this one stops saving.
  home.onSnapshot(
    (snapshot) => {
      if (version(snapshot) > DATABASE_VERSION)
        connection.stopped = `Whetstone was updated ${connection.elsewhere}. Reload this page.`
    },
    // A failed listener loses only this check; stopping every save for it would cost more.
    () => undefined,
  )
  return openRecords(connection, (name) => {
    const records = home.collection(name)
    return {
      getAll: async () => answered(await records.get()).docs.map((doc) => doc.data()),
      async write(recordId, check, record) {
        const doc = records.doc(recordId)
        // The store has no transactions: another write can land between the check and this one.
        check(answered(await doc.get()).data())
        await (record ? doc.set(plain(record)) : doc.delete())
      },
    }
  })
}

// The home document holds the version of the stored work; the first tab to open a newer version
// brings it the built-in topics, while the others wait.
async function upgrade(home: DocumentReference) {
  const holder = crypto.randomUUID()
  let heldAt = 0
  const hold = async () => {
    const askedAt = Date.now()
    const { acquired } = await home.acquire({ holder, ttlMs: UPGRADE_LEASE })
    if (acquired) heldAt = askedAt
    return acquired
  }
  for (;;) {
    const stored = version(answered(await home.get()))
    if (stored === DATABASE_VERSION) return
    if (stored > DATABASE_VERSION)
      throw new Error('This work was saved by a newer version of Whetstone.')
    const acquired = await hold()
    // Another tab may have upgraded before this one got the lease: then it reads again.
    if (acquired && version(answered(await home.get())) === stored) {
      const topics = home.collection('topics')
      await putBuiltIns(
        {
          get: async (topicId) => answered(await topics.doc(topicId).get()).data(),
          // A tab held up past its lease leaves the upgrade to the one that took it. Renewing a
          // lease that lapsed could succeed after another tab held it and let it go.
          put: async (topic) => {
            if (Date.now() - heldAt >= UPGRADE_LEASE || !(await hold()))
              throw new Error('Another tab is updating Whetstone. Reload this page.')
            await topics.doc(topic.id).set(plain(topic))
          },
        },
        await builtInsFor(stored),
        stored < FIRST_VERSION,
      )
      await home.set({ version: DATABASE_VERSION })
      return
    }
    if (!acquired) await new Promise((resolve) => setTimeout(resolve, 1000))
  }
}

function version(home: Snapshot): number {
  const stored = home.data()?.version
  return typeof stored === 'number' ? stored : 0
}

// A copy kept from an earlier visit may lack what another device saved since: Whetstone reads only
// the store's answer, so it neither overwrites that work nor shows less of it.
function answered<T extends { metadata: { fromCache: boolean } }>(snapshot: T): T {
  if (snapshot.metadata.fromCache) throw new Error("claude.ai's storage could not be reached.")
  return snapshot
}

// A document is plain JSON: fields left undefined are dropped rather than sent.
const plain = (record: Stored): Record<string, unknown> => JSON.parse(JSON.stringify(record))
