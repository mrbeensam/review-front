// Preparing uploaded films and their pictures. A film's files live in storage/media/<id>/.
import { mkdir, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { orientationOf, posterArgs, posterFormats, previewArgs, startOf } from '../scripts/lib/film.ts'
import { config } from './config.ts'
import { HttpError } from './errors.ts'
import { move, randomId, remove } from './files.ts'
import { ffmpeg, probe } from './ffmpeg.ts'
import { enqueue } from './queue.ts'
import { guard, isFilm, sniff } from './sniff.ts'
import { safeJoin } from './static.ts'
import { change, filmById, read, type StoredFilm } from './store.ts'

export const mediaDir = (id: string) => join(config.media, id)
const url = (id: string, name: string) => `/media/${id}/${name}`

const working = new Map<string, AbortController>()
export const cancel = (id: string) => working.get(id)?.abort()

/** Where the file behind one of a film's addresses is: uploaded, or bundled with the site. */
export function fileOf(address: string) {
  const uploaded = address.startsWith('/media/')
  return safeJoin(uploaded ? config.media : config.dist, uploaded ? address.slice('/media/'.length) : address.slice(1))
}

/** At most 1920 by 1080 whichever way round, with square pixels and even sides. */
const UPRIGHT = [
  "scale='trunc(iw*if(gt(sar,0),sar,1)/2)*2':'trunc(ih/2)*2'",
  'setsar=1',
  "scale=w='if(gt(iw,ih),min(1920,iw),min(1080,iw))':h='if(gt(iw,ih),min(1080,ih),min(1920,ih))':force_original_aspect_ratio=decrease:force_divisible_by=2",
].join(',')

async function makePosters(dir: string, input: string[], start: string, signal?: AbortSignal) {
  // A new name each time, because pictures are cached for good.
  const name = `poster-${randomId()}`
  for (const [ext, quality] of posterFormats) await ffmpeg(posterArgs(input, start, quality, join(dir, `${name}.${ext}`)), signal)
  return `${name}.webp`
}

async function prepare(id: string, signal: AbortSignal) {
  const dir = mediaDir(id)
  const name = (await readdir(dir)).find((file) => file.startsWith('source.'))!
  const source = join(dir, name)
  const format = await sniff(source)
  if (!isFilm(format)) throw new Error('not a film')

  const film = join(dir, 'film.mp4')
  await ffmpeg([...guard(format), '-i', source, '-map', '0:V:0', '-map', '0:a:0?', '-sn', '-dn', '-map_metadata', '-1', '-map_chapters', '-1',
    '-vf', UPRIGHT, '-c:v', 'libx264', '-preset', 'medium', '-crf', '21', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '160k', '-ac', '2', '-movflags', '+faststart', film], signal)

  const input = [...guard('mov'), '-i', film]
  const info = await probe(input, signal)
  if (!(info.duration > 0)) throw new Error('no length')
  const start = startOf(info.duration)
  await ffmpeg(previewArgs(input, start, join(dir, 'preview.mp4')), signal)
  const poster = await makePosters(dir, input, start, signal)

  await change((site) => {
    const stored = site.films.find((other) => other.id === id)
    if (!stored) return
    Object.assign(stored, {
      status: 'draft',
      error: undefined,
      source: { type: 'file', src: url(id, 'film.mp4') },
      preview: url(id, 'preview.mp4'),
      thumbnail: url(id, poster),
      duration: Math.round(info.duration * 10) / 10,
      orientation: orientationOf(info.width, info.height),
    } satisfies Partial<StoredFilm>)
  })
  await remove(source)
}

export function queueFilm(id: string) {
  enqueue(async () => {
    if (filmById(id)?.status !== 'processing') return
    const controller = new AbortController()
    working.set(id, controller)
    try {
      await prepare(id, controller.signal)
    } catch (error) {
      if (controller.signal.aborted) return
      console.error(`Preparing film ${id} failed:`, (error as Error).message)
      await change((site) => {
        const film = site.films.find((other) => other.id === id)
        if (film) Object.assign(film, { status: 'failed', error: 'This film could not be prepared. It may be damaged, or in a form that cannot be read.' })
      })
    } finally {
      working.delete(id)
      // A film deleted meanwhile leaves nothing behind.
      if (!filmById(id)) await remove(mediaDir(id))
    }
  })
}

/** Work interrupted by a restart is taken up again. */
export function resume() {
  read().films.filter((film) => film.status === 'processing').forEach((film) => queueFilm(film.id))
}

/** Moves an accepted upload into place as a new film's source. */
export async function adopt(id: string, upload: string, format: string) {
  await mkdir(mediaDir(id), { recursive: true })
  await move(upload, join(mediaDir(id), `source.${format}`))
}

async function setPoster(film: StoredFilm, make: (dir: string) => Promise<string>) {
  const dir = mediaDir(film.id)
  await mkdir(dir, { recursive: true })
  let poster: string
  try {
    poster = await make(dir)
  } catch (error) {
    console.error(`Making a poster for ${film.id} failed:`, (error as Error).message)
    throw new HttpError(422, 'A poster could not be made from that.')
  }
  await change((site) => {
    const stored = site.films.find((other) => other.id === film.id)
    if (stored) stored.thumbnail = url(film.id, poster)
  })
  const old = /^\/media\/[^/]+\/(poster-[a-f0-9]+)\.webp$/.exec(film.thumbnail)?.[1]
  if (old) await Promise.all(posterFormats.map(([ext]) => remove(join(dir, `${old}.${ext}`))))
}

export async function posterFromImage(film: StoredFilm, image: string) {
  const format = await sniff(image)
  if (!format || !format.endsWith('_pipe')) throw new HttpError(415, 'Use a JPEG, PNG or WebP image.')
  await setPoster(film, (dir) => makePosters(dir, ['-max_pixels', '50000000', ...guard(format), '-i', image], '0'))
}

export async function posterFromMoment(film: StoredFilm, at: number) {
  if (film.source.type !== 'file') throw new HttpError(409, 'This film has no file here.')
  const file = fileOf(film.source.src)
  if (!file) throw new HttpError(409, 'This film has no file here.')
  const start = String(Math.max(0, Math.min(at, film.duration - 0.1)))
  await setPoster(film, (dir) => makePosters(dir, [...guard('mov'), '-i', file], start))
}
