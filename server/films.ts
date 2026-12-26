// What the administrator can do with films and places.
import { placeById, places, type Place } from '../src/data/places.ts'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { HttpError } from './errors.ts'
import { randomId, remove } from './files.ts'
import { adopt, cancel, mediaDir, queueFilm } from './media.ts'
import { isFilm, sniff } from './sniff.ts'
import { change, type Site, type StoredFilm } from './store.ts'
import * as check from './validate.ts'

function find(site: Site, id: string) {
  const film = site.films.find((other) => other.id === id)
  if (!film) throw new HttpError(404, 'That film no longer exists.')
  return film
}

/** Puts a film in a place or takes it out. The featured place holds one, so a new one replaces it. */
function setPlaced(site: Site, id: string, place: Place, wanted: boolean) {
  const list = site.places[place]
  if (list.includes(id) === wanted) return
  if (!wanted) return void (site.places[place] = list.filter((other) => other !== id))
  const { name, max } = placeById(place)!
  if (max === 1) site.places[place] = [id]
  else if (list.length >= max) throw new HttpError(409, `${name} already has ${max} films. Remove one first.`)
  else list.push(id)
}

/** A title from the name of the uploaded file, which is used for nothing else. */
export const titleFrom = (name: string) =>
  check.text(name.replace(/\.[^.]*$/, '').slice(0, 120), 'Title', 120) || 'Untitled film'

export async function addFilm(upload: string, name: string, place: string | null) {
  const format = await sniff(upload)
  if (!isFilm(format)) {
    await remove(upload)
    throw new HttpError(415, 'This file is not a film that can be used. Upload MP4, MOV, WebM, MKV or AVI.')
  }
  const target = place ? check.place(place) : null
  const id = randomId()
  await adopt(id, upload, format)
  const film: StoredFilm = {
    id,
    title: titleFrom(name),
    source: { type: 'file', src: '' },
    thumbnail: '',
    duration: 0,
    orientation: 'landscape',
    categories: [],
    order: 0,
    status: 'processing',
    createdAt: new Date().toISOString(),
  }
  await change((site) => {
    site.films.push(film)
    // A full place does not stop the upload; the film is in the library all the same.
    if (target && (placeById(target)!.max === 1 || site.places[target].length < placeById(target)!.max)) setPlaced(site, id, target, true)
  })
  queueFilm(id)
  return id
}

const optional = {
  reviewerName: (value: unknown) => check.text(value, 'Reviewer name', 80),
  designation: (value: unknown) => check.text(value, 'Role', 120),
  description: (value: unknown) => check.text(value, 'Description', 1000, true),
  quotation: (value: unknown) => check.text(value, 'Quotation', 500, true),
  publishedAt: check.date,
  transcript: (value: unknown) => check.text(value, 'Transcript', 20_000, true),
}

export function updateFilm(id: string, body: Record<string, unknown>) {
  const title = body.title === undefined ? undefined : check.text(body.title, 'Title', 120)
  if (title === '') throw new HttpError(400, 'A film needs a title.')
  const categories = body.categories === undefined ? undefined : check.categories(body.categories)
  const chosen = body.places === undefined ? undefined : check.placeList(body.places)
  const fields = Object.entries(optional).flatMap(([name, clean]) => (body[name] === undefined ? [] : [[name, clean(body[name])] as const]))

  return change((site) => {
    const film = find(site, id)
    if (title) film.title = title
    if (categories) film.categories = categories
    for (const [name, value] of fields) {
      // An empty field is left out altogether, so that nothing is shown for it.
      if (value) Object.assign(film, { [name]: value })
      else delete film[name as keyof typeof optional]
    }
    if (chosen) places.forEach((place) => setPlaced(site, id, place.id, chosen.includes(place.id)))
  })
}

export function setStatus(id: string, from: StoredFilm['status'], to: StoredFilm['status']) {
  return change((site) => {
    const film = find(site, id)
    if (film.status !== from) throw new HttpError(409, from === 'draft' ? 'Only a film that is ready can be published.' : 'That cannot be done to this film now.')
    film.status = to
    delete film.error
  })
}

export async function retry(id: string) {
  await setStatus(id, 'failed', 'processing')
  queueFilm(id)
}

export function moveFilm(id: string, to: unknown) {
  return change((site) => {
    const film = find(site, id)
    const index = check.whole(to, 'Position', 0, site.films.length - 1)
    site.films.splice(site.films.indexOf(film), 1)
    site.films.splice(index, 0, film)
  })
}

async function deleteWhere(matches: (film: StoredFilm) => boolean) {
  const gone = await change((site) => {
    const ids = site.films.filter(matches).map((film) => film.id)
    site.films = site.films.filter((film) => !ids.includes(film.id))
    for (const place of places) site.places[place.id] = site.places[place.id].filter((id) => !ids.includes(id))
    return ids
  })
  gone.forEach(cancel)
  // A film still being prepared is cleared away by the queue once ffmpeg has let go of it.
  await Promise.all(gone.map((id) => remove(mediaDir(id)).catch((error) => console.error(`Could not remove ${join('media', id)}:`, error.message))))
  return gone.length
}

export async function deleteFilm(id: string) {
  if (!(await deleteWhere((film) => film.id === id))) throw new HttpError(404, 'That film no longer exists.')
}

export const removePlaceholders = () => deleteWhere((film) => !!film.placeholder)

export function setPlace(place: string, ids: unknown) {
  const id = check.place(place)
  return change((site) => {
    const known = new Set(site.films.map((film) => film.id))
    site.places[id] = check.idList(ids, (film) => known.has(film), placeById(id)!.max)
  })
}

export async function setCaptions(id: string, vtt: Buffer | null) {
  let src: string | null = null
  if (vtt) {
    if (!/^\uFEFF?WEBVTT(\s|$)/.test(vtt.toString('utf8', 0, 16))) throw new HttpError(415, 'Captions must be a WebVTT file (.vtt).')
    const name = `captions-${randomId()}.vtt`
    await mkdir(mediaDir(id), { recursive: true })
    await writeFile(join(mediaDir(id), name), vtt)
    src = `/media/${id}/${name}`
  }
  const old = await change((site) => {
    const film = find(site, id)
    const before = film.captions?.[0]?.src
    if (src) film.captions = [{ src, srclang: 'en', label: 'English' }]
    else delete film.captions
    return before
  })
  const name = old && /^\/media\/[a-z0-9-]+\/(captions-[a-f0-9]+\.vtt)$/.exec(old)?.[1]
  if (name) await remove(join(mediaDir(id), name))
}
