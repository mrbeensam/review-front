// Outlines of the supplied logo's coloured shapes, read from its own pixels, for the opening's 3D
// wells. They are temporary animation geometry and are never shown as a logo. The coordinates
// below describe this artwork (640 px); a different logo needs its own.
/** The artwork is read enlarged this many times, so that curves are followed closely. */
export const ENLARGE = 3
const SIZE = 640 * ENLARGE
const CENTRE = 320 * ENLARGE
const INNER = 299 * ENLARGE

/** How much of each pixel is covered by each of the two inks, against the white disc. */
function coverage(pixels) {
  const inks = [
    [246, 145, 37],
    [44, 53, 86],
  ].map((ink) => ink.map((v) => v - 254))
  const fields = inks.map(() => new Float32Array(SIZE * SIZE))
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (Math.hypot(x - CENTRE, y - CENTRE) > INNER - 2 * ENLARGE) continue
      const i = y * SIZE + x
      const from = [0, 1, 2].map((c) => pixels[i * 3 + c] - 254)
      let best = { ink: 0, amount: 0, miss: Infinity }
      inks.forEach((to, ink) => {
        const amount = Math.min(1, Math.max(0, (from[0] * to[0] + from[1] * to[1] + from[2] * to[2]) / (to[0] ** 2 + to[1] ** 2 + to[2] ** 2)))
        const miss = from.reduce((sum, v, c) => sum + (v - to[c] * amount) ** 2, 0)
        if (miss < best.miss) best = { ink, amount, miss }
      })
      fields[best.ink][i] = best.amount
    }
  }
  return fields
}

/** Marching squares: closed outlines where coverage crosses one half, placed between pixels. */
function outlines(field) {
  const points = new Map()
  const links = new Map()
  const edge = (x, y, down) => {
    const id = (y * SIZE + x) * 2 + (down ? 1 : 0)
    if (!points.has(id)) {
      const a = field[y * SIZE + x]
      const b = field[down ? (y + 1) * SIZE + x : y * SIZE + x + 1]
      const t = (0.5 - a) / (b - a)
      points.set(id, down ? [x + 0.5, y + 0.5 + t] : [x + 0.5 + t, y + 0.5])
    }
    return id
  }
  const join = (a, b) => {
    links.set(a, [...(links.get(a) ?? []), b])
    links.set(b, [...(links.get(b) ?? []), a])
  }
  for (let y = 0; y < SIZE - 1; y++) {
    for (let x = 0; x < SIZE - 1; x++) {
      const i = y * SIZE + x
      const [tl, tr, br, bl] = [field[i], field[i + 1], field[i + SIZE + 1], field[i + SIZE]].map((v) => v > 0.5)
      const crossed = []
      if (tl !== tr) crossed.push(edge(x, y, false))
      if (tr !== br) crossed.push(edge(x + 1, y, true))
      if (br !== bl) crossed.push(edge(x, y + 1, false))
      if (bl !== tl) crossed.push(edge(x, y, true))
      for (let k = 0; k + 1 < crossed.length; k += 2) join(crossed[k], crossed[k + 1])
    }
  }
  const loops = []
  const seen = new Set()
  for (const start of links.keys()) {
    if (seen.has(start)) continue
    const loop = []
    let at = start
    while (at !== undefined) {
      seen.add(at)
      loop.push(points.get(at))
      at = links.get(at).find((next) => !seen.has(next))
    }
    // Specks of antialiasing are not shapes.
    if (loop.length > 12 * ENLARGE) loops.push(loop.map(([x, y]) => [x / ENLARGE, y / ENLARGE]))
  }
  return loops
}

const STEP = 0.7

/** Points evenly spaced along a closed loop. */
function resample(loop) {
  const out = []
  let carry = 0
  loop.forEach((a, i) => {
    const b = loop[(i + 1) % loop.length]
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    for (; carry < length; carry += STEP) out.push([a[0] + ((b[0] - a[0]) * carry) / length, a[1] + ((b[1] - a[1]) * carry) / length])
    carry -= length
  })
  return out
}

/**
 * Fits smooth curves to a traced outline: true corners are found and kept sharp, everything between
 * them is smoothed, and only then are points dropped, leaving many on curves and few on straights.
 */
function smooth(raw) {
  const loop = resample(raw)
  const n = loop.length
  const at = (i) => loop[((i % n) + n) % n]
  const turn = loop.map((p, i) => {
    const [a, b] = [at(i - 6), at(i + 6)]
    const angle = Math.atan2(b[1] - p[1], b[0] - p[0]) - Math.atan2(p[1] - a[1], p[0] - a[0])
    return Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)))
  })
  // A corner turns sharply within a few pixels; the sharpest point of each such turn marks it.
  const corner = turn.map((v, i) => v > 0.7 && Array.from({ length: 13 }, (_, k) => turn[(i + k - 6 + n) % n]).every((other) => other <= v))
  const soft = loop.map((p, i) => {
    if (corner[i]) return p
    let reach = 1
    while (reach < 8 && !corner[(i + reach) % n] && !corner[(i - reach + n) % n]) reach++
    let [x, y, total] = [0, 0, 0]
    for (let k = -reach; k <= reach; k++) {
      const weight = Math.exp((-k * k) / (2 * (reach / 2) ** 2))
      x += at(i + k)[0] * weight
      y += at(i + k)[1] * weight
      total += weight
    }
    return [x / total, y / total]
  })
  const thin = (points) => {
    const [a, b] = [points[0], points.at(-1)]
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    let far = 0
    let cut = 0
    points.forEach((p, i) => {
      const d = Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / length
      if (d > far) [far, cut] = [d, i]
    })
    return far > 0.14 ? [...thin(points.slice(0, cut + 1)).slice(0, -1), ...thin(points.slice(cut))] : [a, b]
  }
  const half = Math.floor(n / 2)
  return [...thin(soft.slice(0, half + 1)).slice(0, -1), ...thin([...soft.slice(half), soft[0]]).slice(0, -1)]
}

/** Which film a shape shows: N, the orange arc, F with the swoosh, then S K I L L S. */
function tileOf(ink, x, y) {
  if (y < 395) return ink === 1 ? 2 : y < 150 ? 1 : 0
  return x < 180 ? 3 : x < 273 ? 4 : x < 318 ? 5 : x < 394 ? 6 : x < 470 ? 7 : 8
}

const inside = ([x, y], loop) =>
  loop.reduce((hit, a, i) => {
    const b = loop[(i + 1) % loop.length]
    return a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0] ? !hit : hit
  }, false)

/**
 * Takes the artwork as raw RGB, enlarged by ENLARGE. A loop inside an even number of others is the mouth of a well; one
 * inside an odd number is an island of plate left standing in a well.
 */
export function logoShapes(pixels) {
  const loops = coverage(pixels).flatMap((field, ink) =>
    outlines(field).map((raw) => {
      const xs = raw.map((p) => p[0])
      const ys = raw.map((p) => p[1])
      const tile = tileOf(ink, (Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2)
      return { tile, points: smooth(raw) }
    }),
  )
  loops.forEach((loop) => (loop.around = loops.filter((other) => other !== loop && inside(loop.points[0], other.points))))
  const flat = (points) => points.flatMap(([x, y]) => [+x.toFixed(2), +y.toFixed(2)])
  const holesOf = (loop) => loops.filter((l) => l.around.length === loop.around.length + 1 && l.around.includes(loop))
  const piece = (loop) => ({ tile: loop.tile, outer: flat(loop.points), holes: holesOf(loop).map((l) => flat(l.points)) })
  return {
    size: 640,
    wells: loops.filter((l) => l.around.length % 2 === 0).map(piece),
    islands: loops.filter((l) => l.around.length % 2 === 1).map(piece),
  }
}
