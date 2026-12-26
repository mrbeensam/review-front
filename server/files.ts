import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'

export const randomId = () => randomBytes(12).toString('hex')

export async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

/** Windows refuses to move a file that a scanner or a sync client has open for a moment. */
export async function move(from: string, to: string) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await rename(from, to)
    } catch (error) {
      if (attempt > 20 || !['EPERM', 'EACCES', 'EBUSY'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error
      await wait(25 * attempt)
    }
  }
}

export async function writeJson(file: string, value: unknown) {
  const temporary = `${file}.${randomId()}.tmp`
  await writeFile(temporary, JSON.stringify(value, null, 2), { mode: 0o600 })
  await move(temporary, file)
}

export const remove = (path: string) => rm(path, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })

let queue: Promise<unknown> = Promise.resolve()

/** Runs changes to stored data one at a time. */
export function oneAtATime<T>(change: () => Promise<T>): Promise<T> {
  const next = queue.then(change)
  queue = next.catch(() => {})
  return next
}
