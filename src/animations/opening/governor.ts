/**
 * Watches the opening's frame times and says when its quality should change. A stutter means nothing:
 * only slowness that lasts counts, and nothing is judged while the sequence is still starting.
 */
import { openingTokens as T } from '../tokens.ts'

/** From least to most demanding. */
export const qualities = ['low', 'light', 'medium', 'high'] as const
export type Quality = (typeof qualities)[number]

const STARTUP = 1.5 // seconds of the sequence that are not judged
const SPAN = 1500 // milliseconds of frames behind each judgement
const SLOW = 22 // a typical frame longer than this is too slow
const CRAWL = 30 // and one this long is not worth waiting for a good moment
const SMOOTH = 3000 // milliseconds without trouble before trying one step up again
const HOPELESS = 70

/** Where the picture moves fast enough to hide a change. */
const fast = (t: number) => t < T.rush + 0.45 || [[8.2, 9], [10.15, 10.65], [T.hold[1], T.hold[1] + 0.35]].some(([from, to]) => t >= from && t <= to)
const phase = (t: number) => [T.rush, T.inside[4], T.hold[1]].filter((end) => t >= end).length

export function createGovernor(start: Quality) {
  let level = qualities.indexOf(start)
  let gaps: number[] = []
  let spanned = 0
  let smooth = 0
  let changedIn = -1
  let raised = false
  let settled = false // a step up that did not hold is not tried again

  return {
    /** `gap` is the last frame's length in milliseconds, `t` the sequence's clock. */
    frame(gap: number, t: number): Quality | 'give-up' | null {
      // A single long stall is the browser or the machine doing something else.
      if (t < STARTUP || gap > 250) return null
      gaps.push(gap)
      spanned += gap
      while (spanned - gaps[0] >= SPAN) spanned -= gaps.shift()!
      smooth = gap > 20 ? 0 : smooth + gap
      if (spanned < SPAN) return null
      const median = [...gaps].sort((a, b) => a - b)[gaps.length >> 1]
      if (level === 0 && median > HOPELESS) return 'give-up'

      const down = median > SLOW && level > 0
      const up = !down && !settled && smooth >= SMOOTH && level < qualities.indexOf(start)
      if ((!down && !up) || !(fast(t) || (down && median > CRAWL)) || phase(t) === changedIn) return null
      level += down ? -1 : 1
      settled ||= down && raised
      raised ||= up
      changedIn = phase(t)
      gaps = []
      spanned = smooth = 0
      return qualities[level]
    },
  }
}
