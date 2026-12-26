import { useCallback, useEffect, useRef, useState } from 'react'
import type { Place } from '../data/places.ts'
import { upload } from './api.ts'

export interface Upload {
  key: number
  file: File
  place?: Place
  state: 'waiting' | 'sending' | 'sent' | 'failed'
  percent: number
  error?: string
  /** False when sending the same file again could not succeed. */
  retry?: boolean
  filmId?: string
}

/** Files chosen for upload, sent one after another. */
export function useUploads(maxMB: number, sent: () => Promise<unknown>) {
  const [items, setItems] = useState<Upload[]>([])
  const counter = useRef(0)
  const busy = useRef(false)

  const set = (key: number, next: Partial<Upload>) => setItems((list) => list.map((item) => (item.key === key ? { ...item, ...next } : item)))

  useEffect(() => {
    const item = items.find((other) => other.state === 'waiting')
    if (!item || busy.current) return
    busy.current = true
    set(item.key, { state: 'sending' })
    upload(item.file, item.place, (percent) => set(item.key, { percent }))
      .then(async (filmId) => {
        await sent()
        busy.current = false
        set(item.key, { state: 'sent', filmId })
      })
      .catch((error: Error & { status?: number }) => {
        busy.current = false
        set(item.key, { state: 'failed', error: error.message, retry: error.status !== 413 && error.status !== 415 })
      })
  }, [items, sent])

  const sending = items.some((item) => item.state === 'sending' || item.state === 'waiting')
  useEffect(() => {
    if (!sending) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [sending])

  const add = useCallback(
    (files: Iterable<File>, place?: Place) => {
      const next = [...files].map((file): Upload => {
        const large = file.size > maxMB * (1 << 20)
        return {
          key: ++counter.current, file, place, percent: 0,
          state: large ? 'failed' : 'waiting',
          error: large ? `This file is larger than the ${maxMB} MB limit.` : undefined,
          retry: false,
        }
      })
      setItems((list) => [...list, ...next])
    },
    [maxMB],
  )
  const again = (key: number) => set(key, { state: 'waiting', percent: 0, error: undefined })
  const dismiss = (key: number) => setItems((list) => list.filter((item) => item.key !== key))
  return { items, add, again, dismiss }
}

export type Uploads = ReturnType<typeof useUploads>
