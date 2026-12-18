import { useMemo, useRef, useState } from 'react'
import { errorText } from '@/core/errors'
import type { Records, Stored } from '@/storage/records'

export type RecordStore<T extends Stored> = Pick<Records<T>, 'put' | 'delete'>

// Records shown at once and saved after; a failed save is reported, the shown list kept.
export function useRecords<T extends Stored>(
  initial: T[],
  store: RecordStore<T> | undefined,
  onError: (message: string) => void,
) {
  const [list, setList] = useState(initial)
  // The latest list, so a change is computed once, outside a state updater, and then saved.
  const latest = useRef(initial)
  const change = useMemo(() => {
    const show = (next: T[]) => {
      latest.current = next
      setList(next)
    }
    const failed = (error: unknown) => onError(errorText(error))
    const put = (...records: T[]) => {
      if (records.length === 0) return
      const ids = new Set(records.map((r) => r.id))
      show([...latest.current.filter((r) => !ids.has(r.id)), ...records])
      if (store) Promise.all(records.map((r) => store.put(r))).catch(failed)
    }
    const remove = (...ids: string[]) => {
      if (ids.length === 0) return
      const gone = new Set(ids)
      show(latest.current.filter((r) => !gone.has(r.id)))
      if (store) Promise.all(ids.map((id) => store.delete(id))).catch(failed)
    }
    return {
      put,
      // An unchanged record is not saved again.
      update: (id: string, edit: (record: T, all: T[]) => T) => {
        const current = latest.current.find((r) => r.id === id)
        const next = current && edit(current, latest.current)
        if (next && next !== current) put(next)
      },
      remove,
      // Every record, as it is by now.
      clear: () => remove(...latest.current.map((r) => r.id)),
    }
  }, [store, onError])
  return [list, change] as const
}
