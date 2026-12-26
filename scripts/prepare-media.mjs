// For every film in public/videos/reviews, creates a muted preview loop and poster images if missing,
// and (re)builds the opening's own footage from the first nine films.
import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { extname, join, parse } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ffmpeg, probe } from './lib/ffmpeg.mjs'
import { orientationOf, posterArgs, posterFormats, previewArgs, startOf } from './lib/film.ts'
import { buildOpening, nine, openingIsCurrent, openingSignature } from './lib/opening.ts'
import { reviews } from '../src/data/reviews.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const dirs = {
  films: join(root, 'public/videos/reviews'),
  previews: join(root, 'public/videos/previews'),
  posters: join(root, 'public/images/thumbnails'),
}
Object.values(dirs).forEach((dir) => mkdirSync(dir, { recursive: true }))

const films = readdirSync(dirs.films).filter((file) => ['.mp4', '.mov', '.m4v', '.webm'].includes(extname(file).toLowerCase()))
const listed = new Set(reviews.map((review) => review.source.type === 'file' && review.source.src))

for (const file of films) {
  const { name } = parse(file)
  const input = join(dirs.films, file)
  const info = probe(input)
  const start = startOf(info.duration)
  const preview = join(dirs.previews, `${name}.mp4`)
  if (!existsSync(preview)) {
    ffmpeg(previewArgs(['-i', input], start, preview))
    console.log(`preview  ${name}.mp4  ${Math.round(statSync(preview).size / 1024)} KB`)
  }
  for (const [ext, quality] of posterFormats) {
    const poster = join(dirs.posters, `${name}.${ext}`)
    if (existsSync(poster)) continue
    ffmpeg(posterArgs(['-i', input], start, quality, poster))
    console.log(`poster   ${name}.${ext}`)
  }
  if (!listed.has(`/videos/reviews/${file}`)) {
    const orientation = orientationOf(info.width, info.height)
    console.log(`
Not yet listed in src/data/reviews.ts. Starting entry:
  {
    id: '${name}',
    title: 'TITLE',
    source: { type: 'file', src: '/videos/reviews/${file}' },
    preview: '/videos/previews/${name}.mp4',
    thumbnail: '/images/thumbnails/${name}.webp',
    duration: ${Math.round(info.duration)},
    orientation: '${orientation}',
    categories: [],
    order: 1,
  },`)
  }
}
console.log(`${films.length} film(s) checked.`)

// The opening's own footage, from the first nine films by order. See lib/opening.ts.
const openingDir = join(root, 'public/videos/opening')
mkdirSync(openingDir, { recursive: true })
const inPublic = (path) => join(root, 'public', path)
const first = [...reviews]
  .sort((a, b) => a.order - b.order)
  // A hosted film has no file here: its poster stands still.
  .map((review) => inPublic(review.source.type === 'file' ? review.source.src : review.thumbnail))
  .filter(existsSync)
  .slice(0, 9)

if (first.length) {
  const tiles = nine(first)
  const signature = openingSignature(tiles, (file) => file.slice(root.length).replaceAll('\\', '/'))
  if (!openingIsCurrent(openingDir, signature)) {
    await buildOpening({
      tiles,
      dir: openingDir,
      signature,
      run: ffmpeg,
      report: (name, file) => console.log(`opening  ${name}  ${Math.round(statSync(file).size / 1024)} KB`),
    })
  }
}
