// Renders the abstract placeholder films, their previews, posters and the social image. Needs the
// installed Chrome, whose graphics card draws the frames.
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { copyFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import ffmpegPath from 'ffmpeg-static'
import { chromium } from 'playwright-core'
import { ffmpeg } from './lib/ffmpeg.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const out = join(root, 'public/videos/reviews')
mkdirSync(out, { recursive: true })

const work = join(tmpdir(), 'review-placeholders')
mkdirSync(work, { recursive: true })
const font = process.env.PLACEHOLDER_FONT ?? 'C:/Windows/Fonts/arial.ttf'
copyFileSync(font, join(work, 'font.ttf'))

const sizes = { p: [720, 1280], l: [1280, 720], s: [960, 960] }

// One clear colour family each: shadow, light, second light (RGB).
const amber = [[14, 7, 2], [255, 170, 62], [176, 78, 16]]
const slate = [[4, 9, 20], [128, 172, 230], [48, 82, 150]]
const green = [[2, 13, 8], [92, 200, 138], [16, 104, 74]]
const burgundy = [[16, 2, 6], [224, 62, 96], [128, 14, 46]]
const ivory = [[36, 31, 23], [255, 246, 220], [198, 168, 120]]
const smoke = [[8, 9, 11], [196, 200, 206], [92, 98, 110]]

// Shape, seconds, colours, and which kind of light: 0 drifting smoke, 1 caustics, 2 shafts.
const films = [
  ['p', 18, amber, 2], ['l', 14, slate, 1], ['p', 22, green, 0], ['s', 12, burgundy, 0],
  ['p', 16, ivory, 2], ['l', 20, smoke, 1], ['p', 13, amber, 1], ['l', 25, slate, 0],
  ['p', 15, burgundy, 2], ['s', 19, green, 1], ['l', 12, ivory, 0], ['p', 17, smoke, 2],
]

/** Abstract footage, drawn on the graphics card: moving light, and bokeh in three depths. No people. */
const fragment = `
precision highp float;
uniform vec2 size;
uniform float time, seed, kind;
uniform vec3 shadow, light, second;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; }
  return v;
}
/* A grid of soft discs, brightest at the rim, as a lens draws points of light. */
vec3 bokeh(vec2 p, float scale, float speed, float soft, float n) {
  p = p * scale + vec2(time * speed, time * speed * 0.35) + seed * 7.0 + n;
  vec2 cell = floor(p);
  vec3 sum = vec3(0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = cell + vec2(x, y);
    float h = hash(c + n);
    if (h < 0.62) continue;
    vec2 at = c + vec2(hash(c * 1.7), hash(c * 2.9)) + 0.18 * vec2(sin(time * 0.9 + h * 30.0), cos(time * 0.7 + h * 50.0));
    float r = 0.16 + 0.3 * hash(c * 5.1);
    float d = length(p - at) / r;
    float disc = smoothstep(1.0, 1.0 - soft, d);
    float rim = disc * smoothstep(0.55, 0.95, d);
    sum += mix(second, light, hash(c * 8.3)) * (disc * 0.45 + rim * 0.55) * (0.6 + 0.4 * sin(time * 1.3 + h * 40.0));
  }
  return sum;
}
void main() {
  vec2 uv = gl_FragCoord.xy / size;
  vec2 p = (gl_FragCoord.xy - 0.5 * size) / min(size.x, size.y);
  float t = time * 0.35;
  vec2 warp = vec2(fbm(p * 1.8 + seed + t), fbm(p * 1.8 - seed - t * 0.8));
  float lit;
  if (kind < 0.5) lit = smoothstep(0.34, 0.86, fbm(p * 2.2 + warp * 2.4 + vec2(t * 0.7, -t)));
  else if (kind < 1.5) {
    vec2 q = p * 4.0 + warp * 2.6;
    lit = pow(1.0 - abs(sin(q.x + t * 2.0) * sin(q.y - t * 1.6) + 0.35 * sin(q.x * 1.7 + q.y + t)) * 0.9, 5.0) * 0.8 + 0.25 * warp.x;
  } else {
    float a = p.x * 0.9 + (p.y - 0.8) * (0.35 + 0.12 * sin(t * 1.3));
    lit = pow(fbm(vec2(a * 7.0 + seed + t * 1.6, t * 0.4)), 3.0) * 4.2 * smoothstep(-0.8, 0.7, p.y) + 0.2 * warp.y;
  }
  vec3 colour = shadow + mix(second, light, smoothstep(0.35, 0.95, lit + 0.25 * warp.y - 0.1)) * lit * 0.85;
  colour += bokeh(p, 7.0, 0.22, 0.12, 3.0) * 0.28 + bokeh(p, 3.6, 0.3, 0.2, 11.0) * 0.42 + bokeh(p, 1.7, 0.42, 0.55, 23.0) * 0.38;
  colour *= 1.0 - 0.55 * dot(uv - 0.5, uv - 0.5) * 2.0;
  colour = 1.0 - exp(-colour * 1.35);
  gl_FragColor = vec4(colour + (hash(gl_FragCoord.xy + time) - 0.5) / 255.0, 1.0);
}`

const browser = await chromium.launch({ channel: process.env.PLACEHOLDER_BROWSER ?? 'chrome' })
const page = await browser.newPage()
await page.evaluate((source) => {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true })
  const program = gl.createProgram()
  for (const [type, code] of [[gl.VERTEX_SHADER, 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }'], [gl.FRAGMENT_SHADER, source]]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, code)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  const at = (name) => gl.getUniformLocation(program, name)
  window.frame = ({ width, height, time, seed, kind, colours }) => {
    if (canvas.width !== width || canvas.height !== height) [canvas.width, canvas.height] = [width, height]
    gl.viewport(0, 0, width, height)
    gl.uniform2f(at('size'), width, height)
    gl.uniform1f(at('time'), time)
    gl.uniform1f(at('seed'), seed)
    gl.uniform1f(at('kind'), kind)
    ;['shadow', 'light', 'second'].forEach((name, i) => gl.uniform3fv(at(name), colours[i].map((v) => v / 255)))
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    return canvas.toDataURL('image/jpeg', 0.95).slice(23)
  }
}, fragment)

const rate = 24
for (const [index, [shape, seconds, colours, kind]] of films.entries()) {
  const n = String(index + 1).padStart(2, '0')
  const [width, height] = sizes[shape]
  const mark = Math.round(Math.min(width, height) * 0.032)
  const file = join(out, `placeholder-${n}.mp4`)
  const encoder = spawn(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(rate), '-i', '-',
    '-f', 'lavfi', '-i', `sine=frequency=${130 + index * 17}:sample_rate=44100:duration=${seconds},tremolo=f=0.4:d=0.7,volume=0.25`,
    '-vf', `drawtext=fontfile=font.ttf:text='PLACEHOLDER ${n}':fontsize=${mark}:fontcolor=white@0.62:x=(w-tw)/2:y=h*0.06,format=yuv420p`,
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '27', '-maxrate', '1100k', '-bufsize', '2200k', '-g', '48',
    '-c:a', 'aac', '-b:a', '48k', '-t', String(seconds), '-movflags', '+faststart', file], { cwd: work, stdio: ['pipe', 'inherit', 'inherit'] })
  for (let i = 0; i < seconds * rate; i++) {
    const jpeg = await page.evaluate((spec) => window.frame(spec), { width, height, time: i / rate, seed: index * 1.37, kind, colours })
    if (!encoder.stdin.write(Buffer.from(jpeg, 'base64'))) await once(encoder.stdin, 'drain')
  }
  encoder.stdin.end()
  const [status] = await once(encoder, 'close')
  if (status !== 0) throw new Error(`ffmpeg failed on ${file}`)
  console.log(`placeholder-${n}.mp4`)
  for (const stale of [`videos/previews/placeholder-${n}.mp4`, `images/thumbnails/placeholder-${n}.webp`, `images/thumbnails/placeholder-${n}.jpg`]) {
    rmSync(join(root, 'public', stale), { force: true })
  }
}
await browser.close()

const prepared = spawnSync(process.execPath, [join(root, 'scripts/prepare-media.mjs')], { stdio: 'inherit' })
if (prepared.status !== 0) process.exit(prepared.status ?? 1)
ffmpeg(['-ss', '4', '-i', join(out, 'placeholder-06.mp4'), '-frames:v', '1', '-vf', 'scale=1200:675,crop=1200:630', '-q:v', '4', join(root, 'public/branding/og.jpg')])
