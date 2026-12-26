// Keeps the footage behind the logo opening in step with the nine films chosen for it.
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { buildOpening, nine, openingSignature } from '../scripts/lib/opening.ts'
import { reviews, type Review } from '../src/data/reviews.ts'
import { resolvePlaces } from '../src/utils/films.ts'
import { config } from './config.ts'
import { move, readJson, remove, writeJson } from './files.ts'
import { ffmpeg } from './ffmpeg.ts'
import { fileOf } from './media.ts'
import { enqueue } from './queue.ts'
import { onChange, publishedFilms, read } from './store.ts'

interface Footage {
  /** Null for the footage bundled with the site. */
  folder: string | null
  films: string[]
}

const directory = join(config.media, 'opening')
const record = join(config.storage, 'opening.json')
const ids = (films: Review[]) => [...new Set(films.map((film) => film.id))]
const bundled: Footage = { folder: null, films: ids([...reviews].sort((a, b) => a.order - b.order).slice(0, 9)) }
const GATHER = 4000

let current = bundled
let previous: Footage | null = null
let status: 'ready' | 'updating' | 'failed' = 'ready'
let timer: NodeJS.Timeout | undefined
let building = false

export const openingStatus = () => status

/** The nine wanted now, as the files to build from. */
function wanted() {
  const published = publishedFilms()
  const films = resolvePlaces(published, read().places).opening
  if (!films.length) return null
  // A hosted film has no file here: its poster stands still.
  const files = films.map((film) => fileOf(film.source.type === 'file' ? film.source.src : film.thumbnail))
  const tiles = files.filter((file): file is string => !!file && existsSync(file))
  if (!tiles.length) return null
  const signature = openingSignature(nine(tiles), (file) => file.slice(file.startsWith(config.media) ? config.media.length : config.dist.length).replaceAll('\\', '/'))
  return { films: ids(films), tiles: nine(tiles), signature, folder: createHash('sha256').update(signature).digest('hex').slice(0, 16) }
}

/** The footage that already shows these films, if any. */
function made(next: NonNullable<ReturnType<typeof wanted>>): Footage | null {
  if (next.films.join() === bundled.films.join() && existsSync(join(config.dist, 'videos/opening/atlas.jpg'))) return bundled
  return existsSync(join(directory, next.folder, 'opening.json')) ? { folder: next.folder, films: next.films } : null
}

const allPublished = (footage: Footage) => {
  const published = new Set(publishedFilms().map((film) => film.id))
  return footage.films.every((id) => published.has(id))
}

async function use(next: Footage) {
  if (next.folder !== current.folder) {
    previous = current
    current = next
    await writeJson(record, { current, previous })
  }
  status = 'ready'
  await prune()
}

/** Keeps the current and previous folders, and nothing that shows a film since withdrawn. */
async function prune() {
  const keep = [current, previous].filter((footage): footage is Footage => !!footage && (footage === current || allPublished(footage)))
  for (const folder of await readdir(directory)) {
    if (!keep.some((footage) => footage.folder === folder)) await remove(join(directory, folder))
  }
}

async function build() {
  const next = wanted()
  if (!next) return void (status = 'ready')
  const existing = made(next)
  if (existing) return use(existing)
  const part = join(directory, `${next.folder}.part`)
  await remove(part)
  await mkdir(part, { recursive: true })
  await buildOpening({ tiles: next.tiles, dir: part, signature: next.signature, run: ffmpeg, guard: ['-protocol_whitelist', 'file'] })
  await move(part, join(directory, next.folder))
  await use({ folder: next.folder, films: next.films })
}

/** Called after every change: starts a build, after a short pause, when the nine are not the ones shown. */
export function checkOpening() {
  if (building) return
  clearTimeout(timer)
  const next = wanted()
  const existing = next && made(next)
  if (!next || existing) {
    status = 'ready'
    if (existing) void use(existing).catch((error) => console.error(error))
    return
  }
  status = 'updating'
  timer = setTimeout(() => {
    building = true
    enqueue(async () => {
      const asked = wanted()?.folder
      try {
        await build()
      } catch (error) {
        console.error('Building the logo opening failed:', (error as Error).message)
        status = 'failed'
      } finally {
        building = false
        // The films may have changed while it was being built.
        if (wanted()?.folder !== asked) checkOpening()
      }
    })
  }, GATHER)
}

export async function openOpening() {
  await mkdir(directory, { recursive: true })
  const stored = await readJson<{ current: Footage; previous: Footage | null }>(record)
  if (stored) ({ current, previous } = stored)
  if (current.folder && !existsSync(join(directory, current.folder))) current = bundled
  onChange(checkOpening)
  checkOpening()
}

/** For the page: where its footage is, or null if what there is shows a film no longer published. */
export function openingFolder() {
  if (!allPublished(current)) return null
  return current.folder ? `/media/opening/${current.folder}/` : '/videos/opening/'
}

export const mayServeOpening = (folder: string) =>
  [current, previous].some((footage) => footage?.folder === folder && allPublished(footage))
