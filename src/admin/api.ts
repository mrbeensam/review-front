import type { Place, Places } from '../data/places.ts'
import type { Review } from '../data/reviews.ts'

export type Film = Review & { status: 'processing' | 'draft' | 'published' | 'failed'; error?: string }

export interface Site {
  email: string
  maxUploadMB: number
  films: Film[]
  places: Places
  shown: Record<Place, string[]>
  opening: 'ready' | 'updating' | 'failed'
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

let onExpired = () => {}
export const whenExpired = (handler: () => void) => (onExpired = handler)

export const OFFLINE = 'The server could not be reached. Check the connection and try again.'

export async function api<T = { ok: true }>(method: string, path: string, body?: unknown): Promise<T> {
  const raw = body instanceof Blob
  const response = await fetch(`/api/${path}`, {
    method,
    headers: body === undefined || raw ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
  }).catch(() => {
    throw new ApiError(0, OFFLINE)
  })
  const value = (await response.json().catch(() => ({}))) as T & { error?: string }
  if (!response.ok) {
    if (response.status === 401 && path.startsWith('admin/')) onExpired()
    const ended = response.status === 401 && path.startsWith('admin/')
    throw new ApiError(response.status, ended ? 'Your session had ended, so that was not done. Try it again.' : (value.error ?? OFFLINE))
  }
  return value
}

/** XMLHttpRequest, because fetch cannot say how much of a file has been sent. */
export function upload(file: File, place: Place | undefined, progress: (percent: number) => void) {
  return new Promise<string>((done, fail) => {
    const query = new URLSearchParams({ name: file.name, ...(place && { place }) })
    const request = new XMLHttpRequest()
    request.open('POST', `/api/admin/films?${query}`)
    request.upload.onprogress = (event) => event.lengthComputable && progress(Math.floor((event.loaded / event.total) * 100))
    request.onload = () => {
      let value: { id?: string; error?: string } = {}
      try {
        value = JSON.parse(request.responseText)
      } catch {}
      if (request.status === 201 && value.id) return done(value.id)
      if (request.status === 401) onExpired()
      fail(new ApiError(request.status, request.status === 401 ? 'Sign in again, then try again.' : (value.error ?? OFFLINE)))
    }
    request.onerror = () => fail(new ApiError(0, OFFLINE))
    request.send(file)
  })
}
