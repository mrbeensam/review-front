export const motion = {
  micro: 0.2,
  standard: 0.35,
  reveal: 0.6,
  cinematic: 1.1,
  ease: 'cubic-bezier(.22,1,.36,1)',
} as const

/** Drift speeds in px per second. */
export const marqueeSpeed = { heroRows: [22, 16, 26], carousel: 30 } as const

export function exposeMotionTokens(root: HTMLElement) {
  for (const key of ['micro', 'standard', 'reveal', 'cinematic'] as const) {
    root.style.setProperty(`--${key}`, `${motion[key]}s`)
  }
  root.style.setProperty('--ease', motion.ease)
}

export const openingTokens = {
  /** The one speed setting: 1 gives the whole sequence its 14.3 seconds. */
  speed: 1,
  /** Films rushing at the camera: how long each holds the lead, and which tile of the atlas it is. */
  rush: 4.5,
  slots: [0.9, 0.75, 0.65, 0.55, 0.47, 0.4, 0.33, 0.27, 0.18],
  order: [3, 0, 6, 5, 1, 8, 4, 7, 2],
  /** When the camera passes each of its poses among the walls (seconds). */
  inside: [5.6, 6.5, 7.4, 8.2, 8.6],
  /** Just clear of the plate, looking down steeply into the neighbouring wells. */
  steep: [9.05, 10.15],
  /** The whole logo, seen at an angle with every film playing. */
  hold: [10.65, 12.15],
  /** Front-on and flush; then the artwork itself dissolves in; then it is handed to the page. */
  flat: 12.85,
  front: 13.3,
  end: 14.3,
  /** Seconds to fade away when skipped, and to wait for the scene before giving up. */
  exit: 0.3,
  maxWait: 2.5,
  /**
   * How large things are on screen. `rest` is the flat logo before it is handed over, as a share of
   * the screen's shorter side, up to `max` CSS px. The others are the share of the frame's width and
   * height that the lettering (close view) and the whole plate (diagonal) may take.
   */
  frame: {
    wide: { rest: { vmin: 0.5, max: 460 }, close: { width: 0.86, height: 0.8 }, diagonal: { width: 0.9, height: 0.67 } },
    phone: { rest: { vmin: 0.62, max: 460 }, close: { width: 0.9, height: 0.7 }, diagonal: { width: 0.79, height: 0.68 } },
  },
} as const
