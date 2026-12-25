// For every film in public/videos/reviews, creates a muted preview loop and poster images if missing,
// and (re)builds the opening's own footage from the first nine films.
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { extname, join, parse } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ffmpeg, probe } from './lib/ffmpeg.mjs'
import { reviews } from '../src/data/reviews.ts'
import { openingTokens as T } from '../src/animations/tokens.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const dirs = {
  films: join(root, 'public/videos/reviews'),
  previews: join(root, 'public/videos/previews'),
  posters: join(root, 'public/images/thumbnails'),
}
Object.values(dirs).forEach((dir) => mkdirSync(dir, { recursive: true }))

const films = readdirSync(dirs.films).filter((file) => ['.mp4', '.mov', '.m4v', '.webm'].includes(extname(file).toLowerCase()))
const listed = new Set(reviews.map((review) => review.source.type === 'file' && review.source.src))
const fit = (max) => `scale='if(gt(iw,ih),min(${max},iw),-2)':'if(gt(iw,ih),-2,min(${max},ih))'`

for (const file of films) {
  const { name } = parse(file)
  const input = join(dirs.films, file)
  const info = probe(input)
  const start = String(Math.min(1, info.duration / 4))
  const preview = join(dirs.previews, `${name}.mp4`)
  if (!existsSync(preview)) {
    ffmpeg(['-ss', start, '-i', input, '-t', '6', '-an', '-vf', `scale='min(480,iw)':-2,fps=24`,
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '30', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', preview])
    console.log(`preview  ${name}.mp4  ${Math.round(statSync(preview).size / 1024)} KB`)
  }
  for (const [ext, quality] of [['webp', ['-c:v', 'libwebp', '-quality', '72']], ['jpg', ['-q:v', '4']]]) {
    const poster = join(dirs.posters, `${name}.${ext}`)
    if (existsSync(poster)) continue
    ffmpeg(['-ss', start, '-i', input, '-frames:v', '1', '-vf', fit(1280), ...quality, poster])
    console.log(`poster   ${name}.${ext}`)
  }
  if (!listed.has(`/videos/reviews/${file}`)) {
    const ratio = info.width / info.height
    const orientation = ratio > 1.15 ? 'landscape' : ratio < 0.87 ? 'portrait' : 'square'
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

// The opening's own footage, from the first nine films by order, at two sizes:
//   atlas: the nine playing side by side (3 × 3), for the walls of the 3D shapes
//   rush:  the full-screen run, one film after another in the order and lengths in tokens.ts, with
//          the film it arrives over stacked above it, so that one video carries both
// Rebuilt whenever a film, the choice of films or these settings change.
const openingDir = join(root, 'public/videos/opening')
mkdirSync(openingDir, { recursive: true })
const inPublic = (path) => join(root, 'public', path)
const first = [...reviews]
  .sort((a, b) => a.order - b.order)
  // A hosted film has no file here: its poster stands still.
  .map((review) => inPublic(review.source.type === 'file' ? review.source.src : review.thumbnail))
  .filter(existsSync)
  .slice(0, 9)

const sizes = {
  large: { tile: [854, 480], film: [1280, 720], atlas: '3600k', rush: '2600k', crf: '24' },
  small: { tile: [640, 360], film: [640, 360], atlas: '1400k', rush: '900k', crf: '26' },
}

if (first.length) {
  const tiles = Array.from({ length: 9 }, (_, i) => first[i % first.length])
  const record = join(openingDir, 'opening.json')
  const made = JSON.stringify([tiles.map((file) => [file.slice(root.length).replaceAll('\\', '/'), statSync(file).size]), sizes, T.slots, T.order])
  const wanted = Object.keys(sizes).flatMap((name) => [`atlas-${name}.mp4`, `rush-${name}.mp4`])
  if (wanted.some((file) => !existsSync(join(openingDir, file))) || !existsSync(record) || readFileSync(record, 'utf8') !== made) {
    const input = (file, from, seconds) => [
      ...(/\.(webp|jpe?g|png)$/i.test(file) ? ['-loop', '1'] : ['-stream_loop', '-1', '-ss', String(from)]),
      '-t', String(seconds), '-i', file,
    ]
    const cell = (i, [w, h], out) => `[${i}:v]scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h},fps=30,setsar=1[${out}]`
    const encode = (name, inputs, graph, rate, crf) => {
      const file = join(openingDir, name)
      ffmpeg([...inputs, '-filter_complex', graph, '-map', '[v]', '-an', '-c:v', 'libx264', '-preset', 'slow', '-profile:v', 'high',
        '-crf', crf, '-maxrate', rate, '-bufsize', rate, '-g', '60', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', file])
      console.log(`opening  ${name}  ${Math.round(statSync(file).size / 1024)} KB`)
    }
    for (const [name, size] of Object.entries(sizes)) {
      const layout = tiles.map((_, i) => `${(i % 3) * size.tile[0]}_${Math.floor(i / 3) * size.tile[1]}`).join('|')
      encode(`atlas-${name}.mp4`, tiles.flatMap((file) => input(file, 0, 9)),
        `${tiles.map((_, i) => cell(i, size.tile, `c${i}`)).join(';')};${tiles.map((_, i) => `[c${i}]`).join('')}xstack=inputs=9:layout=${layout}[v]`,
        size.atlas, size.crf)

      // Each film leads for its slot, then stays on behind the next one for that one's slot.
      const lengths = T.slots.map((length, i) => (i === T.slots.length - 1 ? length + 1 : length))
      const inputs = T.order.flatMap((film, i) => [
        ...input(tiles[T.order[Math.max(0, i - 1)]], 1 + (i ? T.slots[i - 1] : 0), lengths[i]),
        ...input(tiles[film], 1, lengths[i]),
      ])
      const stacks = T.order.map((_, i) => `${cell(i * 2, size.film, `b${i}`)};${cell(i * 2 + 1, size.film, `f${i}`)};[b${i}][f${i}]vstack[s${i}]`)
      encode(`rush-${name}.mp4`, inputs, `${stacks.join(';')};${T.order.map((_, i) => `[s${i}]`).join('')}concat=n=${T.order.length}[v]`, size.rush, size.crf)
    }
    ffmpeg(['-ss', '1', '-i', join(openingDir, 'atlas-large.mp4'), '-frames:v', '1', '-vf', 'scale=1280:-2', '-q:v', '4', join(openingDir, 'atlas.jpg')])
    writeFileSync(record, made)
  }
}
