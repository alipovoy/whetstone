import { readdirSync, readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'

interface TopicFile {
  topic: { id: string; name: string }
  problems: { difficulty: string; wordings: { title: string }[] }[]
  questions: { type: string; concepts: string[] }[]
}

const readTopic = (name: string): any =>
  JSON.parse(readFileSync(`src/content/${name}.json`, 'utf8'))

// Every topic file in the content folder is built in.
export const builtInTopics: TopicFile[] = readdirSync('src/content')
  .filter((name) => name.endsWith('.json'))
  .map((name) => readTopic(name.slice(0, -'.json'.length)))

export const algorithms = readTopic('algorithms')

// One record by key, or all of them, from a store of the app's database.
export function stored<T>(page: Page, store: string, key?: string): Promise<T> {
  return page.evaluate(
    ([name, id]) =>
      new Promise<T>((resolve, reject) => {
        const open = indexedDB.open('whetstone')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const records = open.result.transaction(name).objectStore(name)
          const request = id === undefined ? records.getAll() : records.get(id)
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error)
        }
      }),
    [store, key] as const,
  )
}
