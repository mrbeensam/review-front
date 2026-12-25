/**
 * The plate and its wells, built from the artwork's outlines. All of it is temporary animation
 * geometry; the finished logo is the artwork itself.
 */
import { BufferAttribute, BufferGeometry, ShapeUtils, Vector2 } from 'three'
import shapes from './logo-shapes.json'

export type Point = [number, number]
type Shape = (typeof shapes.wells)[number]

const wells: Shape[] = shapes.wells
// This artwork has no islands, which leaves their type to be said here.
const islands = shapes.islands as Shape[]

/** How far the walls stand in from the mouth of a well: the width of the bevel. */
const BEVEL = 1.7

/** Outlines in the plate's coordinates: centred on the logo, y up. */
const points = (flat: number[]): Point[] => Array.from({ length: flat.length / 2 }, (_, i) => [flat[i * 2] - 320, 320 - flat[i * 2 + 1]])

/**
 * The loops of a shape, each running so that the well is on its left: the outline anticlockwise and
 * anything standing in it clockwise (the other way round for an island of plate).
 */
function loops(shape: Shape, island: boolean) {
  return [shape.outer, ...shape.holes].map((flat, index) => {
    const loop = points(flat)
    const area = loop.reduce((sum, [x, y], i) => sum + x * loop[(i + 1) % loop.length][1] - loop[(i + 1) % loop.length][0] * y, 0)
    return area > 0 === ((index === 0) !== island) ? loop : [...loop].reverse()
  })
}

const every = () => [...wells.map((s) => ({ shape: s, loops: loops(s, false) })), ...islands.map((s) => ({ shape: s, loops: loops(s, true) }))]

/** Each point moved into the well, and the direction it went. */
function inset(loop: Point[]) {
  return loop.map((p, i) => {
    const [a, c] = [loop[(i + loop.length - 1) % loop.length], loop[(i + 1) % loop.length]]
    const left = (from: Point, to: Point) => {
      const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1
      return [-(to[1] - from[1]) / length, (to[0] - from[0]) / length]
    }
    const [m, n] = [left(a, p), left(p, c)]
    const sum = [m[0] + n[0], m[1] + n[1]]
    const length = Math.hypot(sum[0], sum[1]) || 1
    const normal: Point = [sum[0] / length, sum[1] / length]
    // Mitred, but never far at a very sharp corner.
    const reach = BEVEL / Math.max(0.55, normal[0] * m[0] + normal[1] * m[1])
    return { point: [p[0] + normal[0] * reach, p[1] + normal[1] * reach] as Point, normal }
  })
}

/** Cuts a loop into stretches, each with its own film: at sharp turns, and when one has run far. */
function panels(loop: Point[]) {
  const runs: number[][] = []
  let run = [0]
  let length = 0
  for (let i = 1; i <= loop.length; i++) {
    const [a, b, c] = [loop[i - 1], loop[i % loop.length], loop[(i + 1) % loop.length]]
    run.push(i % loop.length)
    length += Math.hypot(b[0] - a[0], b[1] - a[1])
    const turn = Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])))
    if (turn > 0.6 || length > 150 || i === loop.length) {
      runs.push(run)
      run = [i % loop.length]
      length = 0
    }
  }
  return runs
}

function geometry(attributes: Record<string, [number[], number]>) {
  const result = new BufferGeometry()
  for (const [name, [values, size]] of Object.entries(attributes)) result.setAttribute(name, new BufferAttribute(new Float32Array(values), size))
  return result
}

/** Walls, from the foot of the bevel (z 0) down to the floor (z -1). */
export function walls() {
  const position: number[] = []
  const panel: number[] = []
  const facing: number[] = []
  for (const { shape, loops } of every()) {
    let other = shape.tile
    for (const outline of loops) {
      const edge = inset(outline)
      const loop = edge.map((e) => e.point)
      for (const run of panels(loop)) {
        const lengths = run.slice(1).map((index, i) => Math.hypot(loop[index][0] - loop[run[i]][0], loop[index][1] - loop[run[i]][1]))
        const total = lengths.reduce((sum, v) => sum + v, 0)
        if (total < 1) continue
        // The end of the F's stem carries the last film of the rush; its neighbours each differ.
        const end = shape.tile === 2 && total < 90 && run.every((i) => loop[i][1] < -90)
        other = (other + 4) % 9
        if (other === shape.tile) other = (other + 4) % 9
        const films = [shape.tile, end ? shape.tile : other]
        let along = 0
        lengths.forEach((length, i) => {
          const [a, b] = [run[i], run[i + 1]]
          const next = along + length
          for (const [v, s, z] of [[a, along, 0], [a, along, -1], [b, next, 0], [b, next, 0], [a, along, -1], [b, next, -1]] as const) {
            position.push(loop[v][0], loop[v][1], z)
            facing.push(...edge[v].normal)
            panel.push(s, total, ...films)
          }
          along = next
        })
      }
    }
  }
  return geometry({ position: [position, 3], panel: [panel, 4], facing: [facing, 2] })
}

/** The chamfer round every mouth, from the plate (drop 0) to the head of the wall (drop 1). */
export function bevels() {
  const position: number[] = []
  const facing: number[] = []
  const tile: number[] = []
  for (const { shape, loops } of every()) {
    for (const outline of loops) {
      const edge = inset(outline)
      outline.forEach((_, i) => {
        const j = (i + 1) % outline.length
        for (const [v, drop] of [[i, 0], [i, 1], [j, 0], [j, 0], [i, 1], [j, 1]] as const) {
          const [x, y] = drop ? edge[v].point : outline[v]
          position.push(x, y, drop)
          facing.push(...edge[v].normal)
          tile.push(shape.tile)
        }
      })
    }
  }
  return geometry({ position: [position, 3], facing: [facing, 2], tile: [tile, 1] })
}

/** Flat fills of shapes with holes. */
function fill(outer: Point[], holes: Point[][], add: (x: number, y: number) => void) {
  const contour = outer.map(([x, y]) => new Vector2(x, y))
  const cuts = holes.map((hole) => hole.map(([x, y]) => new Vector2(x, y)))
  const faces = ShapeUtils.triangulateShape(contour, cuts)
  const vertices = [contour, ...cuts].flat()
  for (const face of faces) for (const index of face) add(vertices[index].x, vertices[index].y)
}

export function floors() {
  const position: number[] = []
  const box: number[] = []
  const tile: number[] = []
  for (const well of wells) {
    const outer = points(well.outer)
    const xs = outer.map((p) => p[0] + 320)
    const ys = outer.map((p) => 320 - p[1])
    const bounds = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
    fill(outer, well.holes.map(points), (x, y) => {
      position.push(x, y, 0)
      box.push(...bounds)
      tile.push(well.tile)
    })
  }
  return geometry({ position: [position, 3], box: [box, 4], tile: [tile, 1] })
}

/** The plate: a disc with the wells cut out, plus any islands left standing inside them. */
export function face() {
  const position: number[] = []
  const add = (x: number, y: number) => position.push(x, y, 0)
  const disc = Array.from({ length: 720 }, (_, i): Point => [320 * Math.cos((i * Math.PI) / 360), 320 * Math.sin((i * Math.PI) / 360)])
  fill(disc, wells.map((well) => points(well.outer)), add)
  for (const island of islands) fill(points(island.outer), island.holes.map(points), add)
  return geometry({ position: [position, 3] })
}

export function dust() {
  const position: number[] = []
  const seed: number[] = []
  // A fixed scatter, so every showing is the same.
  const random = (n: number) => (Math.sin(n * 91.7) * 43758.5453) % 1
  for (let i = 0; i < 260; i++) {
    position.push(random(i * 3 + 1) * 330, random(i * 3 + 2) * 330, Math.abs(random(i * 3 + 3)) * 200 - 110)
    seed.push(Math.abs(random(i + 7)))
  }
  return geometry({ position: [position, 3], seed: [seed, 1] })
}

/**
 * Two soft maps over the artwork's square, drawn once: where the wells are (for the shade in their
 * corners), and the colour each throws onto the plate around it.
 */
export function lightMaps(colour: (tile: number) => string) {
  const draw = (blur: number, style: (tile: number) => string) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 640
    const context = canvas.getContext('2d')!
    context.fillStyle = '#000'
    context.fillRect(0, 0, 640, 640)
    context.filter = `blur(${blur}px)`
    for (const well of wells) {
      context.fillStyle = style(well.tile)
      context.beginPath()
      for (const flat of [well.outer, ...well.holes]) {
        for (let i = 0; i < flat.length; i += 2) context[i ? 'lineTo' : 'moveTo'](flat[i], flat[i + 1])
        context.closePath()
      }
      context.fill('evenodd')
    }
    return canvas
  }
  return { shade: draw(5, () => '#fff'), spill: draw(16, colour) }
}
