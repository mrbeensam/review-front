import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { places, type Places } from '../src/data/places.ts'
import { reviews, type Review } from '../src/data/reviews.ts'
import { config } from './config.ts'
import { oneAtATime, readJson, writeJson } from './files.ts'

export type Status = 'processing' | 'draft' | 'published' | 'failed'
export type StoredFilm = Review & { status: Status; error?: string; createdAt: string }
export interface Site {
  films: StoredFilm[]
  places: Places
}

const file = join(config.storage, 'site.json')
const emptyPlaces = () => Object.fromEntries(places.map((place) => [place.id, []])) as unknown as Places
let site: Site
const listeners: (() => void)[] = []

export async function openStore() {
  await mkdir(config.media, { recursive: true })
  await mkdir(config.temporary, { recursive: true })
  const stored = await readJson<Site>(file)
  const createdAt = new Date().toISOString()
  // First run starts from the films bundled with the site.
  site = stored ?? {
    films: [...reviews].sort((a, b) => a.order - b.order).map((review) => ({ ...review, status: 'published' as const, createdAt })),
    places: emptyPlaces(),
  }
  site.places = { ...emptyPlaces(), ...site.places }
  if (!stored) await writeJson(file, site)
}

/** The current data. Change it only through `change`. */
export const read = (): Readonly<Site> => site
export const filmById = (id: string) => site.films.find((film) => film.id === id)
export const onChange = (listener: () => void) => listeners.push(listener)

export function change<T>(apply: (draft: Site) => T): Promise<T> {
  return oneAtATime(async () => {
    const draft = structuredClone(site)
    const result = apply(draft)
    await writeJson(file, draft)
    site = draft
    listeners.forEach((listener) => listener())
    return result
  })
}

/** Published films as the page knows them: nothing about their preparation, ordered as listed. */
export function publishedFilms(): Review[] {
  return site.films
    .filter((film) => film.status === 'published')
    .map(({ status: _status, error: _error, createdAt: _createdAt, ...review }, i) => ({ ...review, order: i + 1 }))
}
