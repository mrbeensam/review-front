// Scales the supplied logo for the nav, footer and icons. The artwork is not altered: the only
// change is that the black corners outside the ring become transparent. It also traces the shapes
// that the opening cuts into its 3D plate.
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ffmpeg } from './lib/ffmpeg.mjs'
import { ENLARGE, logoShapes } from './lib/logo-shapes.mjs'

const branding = fileURLToPath(new URL('../public/branding/', import.meta.url))
const circle = "format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='255*clip(320.5-hypot(X-319.5,Y-319.5),0,1)'"

for (const [file, size] of [['nfskills-160.png', 160], ['nfskills-288.png', 288], ['favicon.png', 64], ['apple-touch-icon.png', 180]]) {
  ffmpeg(['-i', `${branding}nfskills-original.png`, '-vf', `${circle},scale=${size}:${size}:flags=lanczos`, '-frames:v', '1', `${branding}${file}`])
  console.log(file)
}

const raw = join(tmpdir(), 'nfskills-logo.rgb')
ffmpeg(['-i', `${branding}nfskills-original.png`, '-vf', `scale=${640 * ENLARGE}:-1:flags=bicubic`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', raw])
const shapes = logoShapes(readFileSync(raw))
rmSync(raw)
writeFileSync(fileURLToPath(new URL('../src/animations/opening/logo-shapes.json', import.meta.url)), JSON.stringify(shapes))
console.log(`logo-shapes.json: ${shapes.wells.length} wells, ${shapes.islands.length} islands`)
