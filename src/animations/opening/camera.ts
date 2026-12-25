/** The camera's journey through the plate, as keyframes on the opening's clock (seconds). */
import { openingTokens as T } from '../tokens.ts'

export interface Pose {
  position: [number, number, number]
  target: [number, number, number]
  up: [number, number, number]
  fov: number
  /** How deep the wells are. */
  depth: number
}

/** Artwork pixels (640 square, y down) to the plate's own coordinates (centred, y up). */
const art = (x: number, y: number, z: number): [number, number, number] => [x - 320, 320 - y, z]

type Vector = [number, number, number]

/** The lettering's corners and the plate's rim, which the outside views keep in frame. */
const LETTERS: Vector[] = [art(96, 74, 0), art(548, 74, 0), art(96, 514, 0), art(548, 514, 0)]
const rim = (degrees: number): Vector => [320 * Math.cos((degrees * Math.PI) / 180), 320 * Math.sin((degrees * Math.PI) / 180), 0]
/** Everything on the close view: the lettering, with the rim above it and to one side. */
const CLOSE = [...LETTERS, rim(90), rim(180)]
const PLATE = Array.from({ length: 36 }, (_, i) => rim(i * 10))

const sub = (a: Vector, b: Vector): Vector => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Vector, b: Vector): Vector => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: Vector): Vector => {
  const length = Math.hypot(...a) || 1
  return [a[0] / length, a[1] / length, a[2] / length]
}

/** Where points fall on screen, each from -1 to 1 across the frame. */
export function onScreen(pose: Pick<Pose, 'position' | 'target' | 'up' | 'fov'>, aspect: number, points: Vector[]) {
  const forward = unit(sub(pose.target, pose.position))
  const right = unit(cross(forward, pose.up))
  const above = cross(right, forward)
  const half = Math.tan((pose.fov * Math.PI) / 360)
  return points.map((point) => {
    const from = sub(point, pose.position)
    const depth = dot(from, forward)
    return [dot(from, right) / (depth * half * aspect), dot(from, above) / (depth * half)] as [number, number]
  })
}

/**
 * The same view, moved back or forward along its own line and recentred, so that the points take the
 * given share of the frame.
 */
function fitted(pose: Pose, aspect: number, points: Vector[], share: { width: number; height: number }): Pose {
  const back = unit(sub(pose.position, pose.target))
  const half = Math.tan((pose.fov * Math.PI) / 360)
  let target: Vector = [...pose.target]
  let distance = Math.hypot(...sub(pose.position, pose.target))
  const at = (): Pose => ({ ...pose, target, position: [0, 1, 2].map((i) => target[i] + back[i] * distance) as Vector })
  for (let turn = 0; turn < 40; turn++) {
    const seen = onScreen(at(), aspect, points)
    const [xs, ys] = [seen.map((p) => p[0]), seen.map((p) => p[1])]
    const middle = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
    const forward: Vector = [-back[0], -back[1], -back[2]]
    const right = unit(cross(forward, pose.up))
    const above = cross(right, forward)
    target = [0, 1, 2].map((i) => target[i] + distance * half * (right[i] * middle[0] * aspect + above[i] * middle[1]) * 0.7) as Vector
    const taken = Math.max((Math.max(...xs) - Math.min(...xs)) / 2 / share.width, (Math.max(...ys) - Math.min(...ys)) / 2 / share.height)
    distance *= 1 + (taken - 1) * 0.6
  }
  return at()
}

export const phoneFrame = (width: number) => width < 768

const UP: Pose['up'] = [0, 0, 1]
const DEEP = 88

/** Times at which the camera passes each pose. The first stretch stays inside the F's stem. */
function poses(aspect: number, front: number, phone: boolean): [number, Pose][] {
  // Narrow screens see less to each side: look wider inside, and stand further off outside.
  const inside = aspect < 1 ? 82 : 66
  const frame = T.frame[phone ? 'phone' : 'wide']
  const close = (position: Vector, target: Vector, up: Vector, depth: number) =>
    fitted({ position, target, up, fov: 50, depth }, aspect, CLOSE, frame.close)
  const whole = (position: Vector, target: Vector, up: Vector, depth: number) =>
    fitted({ position, target, up, fov: 36, depth }, aspect, PLATE, frame.diagonal)
  const t = T.inside
  return [
    [T.rush, { position: art(388, 389, -55), target: art(388, 416, -53), up: UP, fov: inside, depth: DEEP }],
    [t[0], { position: art(392, 296, -56), target: art(387, 416, -54), up: UP, fov: inside, depth: DEEP }],
    [t[1], { position: art(381, 270, -58), target: art(470, 262, -56), up: UP, fov: inside, depth: DEEP }],
    [t[2], { position: art(392, 264, -60), target: art(306, 318, -56), up: UP, fov: inside, depth: DEEP }],
    [t[3], { position: art(337, 281, -54), target: art(262, 334, -62), up: UP, fov: inside, depth: DEEP }],
    [t[4], { position: art(322, 294, 34), target: art(286, 322, -88), up: UP, fov: 64, depth: DEEP }],
    [T.steep[0], close([-70, -262, 250], [-12, -10, -40], [0, 0.45, 0.9], 82)],
    [T.steep[1], close([-5, -248, 268], [18, -6, -40], [0.03, 0.5, 0.86], 78)],
    [T.hold[0], whole([-285, -400, 610], [0, -12, -30], [-0.1, 1, 0.2], 62)],
    [T.hold[1], whole([-195, -370, 690], [0, -6, -24], [-0.06, 1, 0.12], 54)],
    [T.flat, { position: [0, 0, front], target: [0, 0, 0], up: [0, 1, 0], fov: 36, depth: 0.05 }],
  ]
}

/** A smooth curve through the keys that never overshoots one (monotone cubic). */
function curve(times: number[], values: number[]) {
  const secant = times.slice(1).map((t, i) => (values[i + 1] - values[i]) / (t - times[i]))
  const slope = values.map((_, i) => {
    const [a, b] = [secant[i - 1] ?? 0, secant[i] ?? 0]
    return a * b > 0 ? (2 * a * b) / (a + b) : 0
  })
  return (t: number) => {
    let i = 0
    while (i < times.length - 2 && t > times[i + 1]) i++
    const h = times[i + 1] - times[i]
    const p = Math.min(1, Math.max(0, (t - times[i]) / h))
    const q = 1 - p
    return values[i] * (1 + 2 * p) * q * q + slope[i] * h * p * q * q + values[i + 1] * p * p * (3 - 2 * p) - slope[i + 1] * h * p * p * q
  }
}

/** `front` is the distance from which the flat plate fills the logo's resting size exactly. */
export function cameraPath(aspect: number, frontFor: (fov: number) => number, phone: boolean) {
  const keys = poses(aspect, frontFor(36), phone)
  const times = keys.map(([time]) => time)
  const channel = (read: (pose: Pose) => number) => curve(times, keys.map(([, pose]) => read(pose)))
  const vector = (name: 'position' | 'target' | 'up') => [0, 1, 2].map((axis) => channel((pose) => pose[name][axis]))
  const [position, target, up] = [vector('position'), vector('target'), vector('up')]
  const fov = channel((pose) => pose.fov)
  const depth = channel((pose) => pose.depth)
  const at = (curves: ((t: number) => number)[], t: number) => curves.map((c) => c(t)) as Pose['position']
  const exact = (t: number): Pose => ({ position: at(position, t), target: at(target, t), up: at(up, t), fov: fov(t), depth: depth(t) })

  /**
   * The keys, rounded off: each moment is a weighted look a little either side of it, so speed and
   * acceleration both change smoothly, without ever swinging wide of a wall. The window closes at
   * both ends, so the journey still starts and lands exactly. A slight drift keeps it alive.
   */
  return (t: number): Pose => {
    const reach = Math.max(0, Math.min(0.34, t - T.rush, T.flat - t))
    const samples = [-3, -2, -1, 0, 1, 2, 3].map((k) => ({ pose: exact(t + (k * reach) / 3), weight: 4 - Math.abs(k) }))
    const mean = (read: (pose: Pose) => number) => samples.reduce((sum, s) => sum + read(s.pose) * s.weight, 0) / 16
    const drift = Math.min(1, Math.max(0, (T.hold[1] + 0.3 - t) / 0.8))
    const sway = [Math.sin(t * 1.7), Math.sin(t * 1.3 + 2), Math.sin(t * 1.1 + 4) * 0.7]
    return {
      position: [0, 1, 2].map((i) => mean((p) => p.position[i]) + sway[i] * drift) as Pose['position'],
      target: [0, 1, 2].map((i) => mean((p) => p.target[i])) as Pose['target'],
      up: [0, 1, 2].map((i) => mean((p) => p.up[i])) as Pose['up'],
      fov: mean((p) => p.fov),
      depth: mean((p) => p.depth),
    }
  }
}
