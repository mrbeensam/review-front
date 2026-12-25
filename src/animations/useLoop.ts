import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { gsap } from './gsap.ts'
import { isModalOpen } from '../components/video/playback.ts'
import { useReducedMotion } from '../hooks/useMediaQuery.ts'

interface Options {
  /** px per second */
  speed: number
  /** 1 drifts right to left, -1 left to right */
  direction: 1 | -1
  paused: boolean
}

/**
 * A seamless horizontal loop. The track holds `copies` identical sets; each set ends with the
 * same gap that separates its items, so one set's width is exactly the loop distance.
 */
export function useLoop<V extends HTMLElement = HTMLDivElement>({ speed, direction, paused }: Options) {
  const viewport = useRef<V>(null)
  const track = useRef<HTMLDivElement>(null)
  const [copies, setCopies] = useState(2)
  const reduced = useReducedMotion()
  const state = useRef({ offset: 0, distance: 0, visible: false, held: false, paused, reduced })
  state.current.paused = paused
  state.current.reduced = reduced

  const [api] = useState(() => ({
    render() {
      const s = state.current
      if (!track.current || !s.distance) return
      s.offset = gsap.utils.wrap(0, s.distance, s.offset)
      track.current.style.transform = `translate3d(${-s.offset}px, 0, 0)`
    },
    move(delta: number) {
      state.current.offset += delta
      api.render()
    },
    /** Temporarily stops the drift, for hover, focus and dragging. */
    hold(held: boolean) {
      state.current.held = held
    },
    distance: () => state.current.distance,
    offset: () => state.current.offset,
  }))

  useLayoutEffect(() => {
    const set = track.current?.firstElementChild as HTMLElement | null
    if (!set || !viewport.current) return
    const measure = () => {
      // The fractional layout width: offsetWidth rounds, which would show as a jump at the wrap.
      const distance = parseFloat(getComputedStyle(set).width)
      if (!distance) return
      state.current.distance = distance
      track.current!.dataset.distance = String(distance)
      setCopies(Math.ceil((Math.max(viewport.current!.offsetWidth, 2560) * 1.25) / distance) + 1)
      api.render()
    }
    const resize = new ResizeObserver(measure)
    resize.observe(set)
    resize.observe(viewport.current)
    measure()
    return () => resize.disconnect()
  }, [api])

  useEffect(() => {
    const seen = new IntersectionObserver(([entry]) => (state.current.visible = entry.isIntersecting))
    seen.observe(viewport.current!)
    const tick = (_time: number, delta: number) => {
      const s = state.current
      if (s.paused || s.reduced || s.held || !s.visible || document.hidden || isModalOpen()) return
      api.move((direction * speed * Math.min(delta, 50)) / 1000)
    }
    gsap.ticker.add(tick)
    return () => {
      gsap.ticker.remove(tick)
      seen.disconnect()
    }
  }, [api, speed, direction])

  return { viewport, track, copies, ...api }
}
