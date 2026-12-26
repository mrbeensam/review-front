// The opening's own footage, from nine films, at two sizes:
//   atlas: the nine playing side by side (3 × 3), for the walls of the 3D shapes
//   rush:  the full-screen run, one film after another in the order and lengths in tokens.ts, with
//          the film it arrives over stacked above it, so that one video carries both
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { openingTokens as T } from '../../src/animations/tokens.ts'

const sizes = {
  large: { tile: [854, 480], film: [1280, 720], atlas: '3600k', rush: '2600k', crf: '24' },
  small: { tile: [640, 360], film: [640, 360], atlas: '1400k', rush: '900k', crf: '26' },
}

export const openingVideos = Object.keys(sizes).flatMap((name) => [`atlas-${name}.mp4`, `rush-${name}.mp4`])
export const openingOutputs = [...openingVideos, 'atlas.jpg']

/** Nine tiles from however many there are; fewer repeat. */
export const nine = <Item>(list: Item[]) => Array.from({ length: 9 }, (_, i) => list[i % list.length])

/** Changes whenever a film, the choice of films or these settings change. */
export const openingSignature = (tiles: string[], label: (file: string) => string) =>
  JSON.stringify([tiles.map((file) => [label(file), statSync(file).size]), sizes, T.slots, T.order])

export function openingIsCurrent(dir: string, signature: string) {
  const record = join(dir, 'opening.json')
  return openingVideos.every((file) => existsSync(join(dir, file))) && existsSync(record) && readFileSync(record, 'utf8') === signature
}

interface Build {
  /** Nine films or posters. */
  tiles: string[]
  dir: string
  signature: string
  run: (args: string[]) => unknown
  /** Arguments every film or poster input is read with. */
  guard?: string[]
  report?: (name: string, file: string) => void
}

export async function buildOpening({ tiles, dir, signature, run, guard = [], report }: Build) {
  const input = (file: string, from: number, seconds: number) => [
    ...(/\.(webp|jpe?g|png)$/i.test(file) ? ['-loop', '1'] : ['-stream_loop', '-1', '-ss', String(from)]),
    '-t', String(seconds), ...guard, '-i', file,
  ]
  const cell = (i: number, [w, h]: number[], out: string) =>
    `[${i}:v]scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h},fps=30,setsar=1[${out}]`
  const encode = async (name: string, inputs: string[], graph: string, rate: string, crf: string) => {
    const file = join(dir, name)
    await run([...inputs, '-filter_complex', graph, '-map', '[v]', '-an', '-c:v', 'libx264', '-preset', 'slow', '-profile:v', 'high',
      '-crf', crf, '-maxrate', rate, '-bufsize', rate, '-g', '60', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', file])
    report?.(name, file)
  }
  for (const [name, size] of Object.entries(sizes)) {
    const layout = tiles.map((_, i) => `${(i % 3) * size.tile[0]}_${Math.floor(i / 3) * size.tile[1]}`).join('|')
    await encode(`atlas-${name}.mp4`, tiles.flatMap((file) => input(file, 0, 9)),
      `${tiles.map((_, i) => cell(i, size.tile, `c${i}`)).join(';')};${tiles.map((_, i) => `[c${i}]`).join('')}xstack=inputs=9:layout=${layout}[v]`,
      size.atlas, size.crf)

    // Each film leads for its slot, then stays on behind the next one for that one's slot.
    const lengths = T.slots.map((length, i) => (i === T.slots.length - 1 ? length + 1 : length))
    const inputs = T.order.flatMap((film, i) => [
      ...input(tiles[T.order[Math.max(0, i - 1)]], 1 + (i ? T.slots[i - 1] : 0), lengths[i]),
      ...input(tiles[film], 1, lengths[i]),
    ])
    const stacks = T.order.map((_, i) => `${cell(i * 2, size.film, `b${i}`)};${cell(i * 2 + 1, size.film, `f${i}`)};[b${i}][f${i}]vstack[s${i}]`)
    await encode(`rush-${name}.mp4`, inputs, `${stacks.join(';')};${T.order.map((_, i) => `[s${i}]`).join('')}concat=n=${T.order.length}[v]`, size.rush, size.crf)
  }
  await run(['-ss', '1', ...guard, '-i', join(dir, 'atlas-large.mp4'), '-frames:v', '1', '-vf', 'scale=1280:-2', '-q:v', '4', join(dir, 'atlas.jpg')])
  writeFileSync(join(dir, 'opening.json'), signature)
}
