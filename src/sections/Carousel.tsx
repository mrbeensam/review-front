import { useEffect, useRef, useState, type FocusEvent, type MouseEvent, type PointerEvent } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { useLoop } from '../animations/useLoop.ts'
import { marqueeSpeed, motion } from '../animations/tokens.ts'
import { gsap, EASE } from '../animations/gsap.ts'
import { IconButton } from '../components/ui/IconButton.tsx'
import { Frame } from '../components/video/Film.tsx'
import { useOpenFilm } from '../components/video/OpenFilm.ts'
import { setGroupPaused } from '../components/video/playback.ts'
import { useReducedMotion } from '../hooks/useMediaQuery.ts'
import { shown } from '../utils/films.ts'
import { prefersReducedMotion } from '../utils/media.ts'

const films = shown.carousel

export function Carousel() {
  return films.length ? <Strip /> : null
}

function Strip() {
  const open = useOpenFilm()
  const [paused, setPaused] = useState(false)
  const reduced = useReducedMotion()
  const loop = useLoop({ speed: marqueeSpeed.carousel, direction: 1, paused })
  const drag = useRef({ id: -1, x: 0, start: 0, moved: false })
  const hover = useRef(false)
  const focus = useRef(false)

  useEffect(() => setGroupPaused('carousel', paused), [paused])

  const settle = () => loop.hold(hover.current || focus.current || drag.current.id >= 0)

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0) return
    drag.current = { id: event.pointerId, x: event.clientX, start: event.clientX, moved: false }
    settle()
  }

  function onPointerMove(event: PointerEvent) {
    const state = drag.current
    if (state.id !== event.pointerId) return
    if (!state.moved && Math.abs(event.clientX - state.start) > 6) {
      state.moved = true
      loop.viewport.current!.setPointerCapture(event.pointerId)
    }
    if (state.moved) loop.move(state.x - event.clientX)
    state.x = event.clientX
  }

  function onPointerEnd(event: PointerEvent) {
    if (drag.current.id !== event.pointerId) return
    drag.current.id = -1
    settle()
  }

  // A drag that ends over a film must not open it.
  function onClickCapture(event: MouseEvent) {
    if (drag.current.moved && event.detail > 0) {
      event.preventDefault()
      event.stopPropagation()
    }
    drag.current.moved = false
  }

  function step(direction: 1 | -1) {
    const item = loop.track.current!.querySelector<HTMLElement>('.strip__item')!
    const proxy = { value: 0 }
    let last = 0
    gsap.to(proxy, {
      value: direction * Math.max(item.offsetWidth, 280),
      duration: prefersReducedMotion() ? 0 : motion.reveal,
      ease: EASE,
      onUpdate: () => {
        loop.move(proxy.value - last)
        last = proxy.value
      },
    })
  }

  function onFocus(event: FocusEvent<HTMLElement>) {
    if (!event.target.matches(':focus-visible')) return
    focus.current = true
    settle()
    const box = event.target.getBoundingClientRect()
    const view = loop.viewport.current!.getBoundingClientRect()
    if (box.left < view.left + 16 || box.right > view.right - 16) loop.move(box.left - view.left - 32)
  }

  return (
    <section className="carousel" aria-labelledby="carousel-title">
      <div className="carousel__head">
        <h2 id="carousel-title" className="carousel__title">
          More from the <em>screening room</em>
        </h2>
        <div className="carousel__controls">
          <IconButton label="Previous films" onClick={() => step(-1)}>
            <ChevronLeft aria-hidden />
          </IconButton>
          {!reduced && (
            <IconButton label={paused ? 'Play the film strip' : 'Pause the film strip'} onClick={() => setPaused(!paused)}>
              {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
            </IconButton>
          )}
          <IconButton label="Next films" onClick={() => step(1)}>
            <ChevronRight aria-hidden />
          </IconButton>
        </div>
      </div>
      <div
        className="loop strip"
        ref={loop.viewport}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onPointerEnter={(event) => {
          hover.current = event.pointerType === 'mouse'
          settle()
        }}
        onPointerLeave={() => {
          hover.current = false
          settle()
        }}
        onFocus={onFocus}
        onBlur={() => {
          focus.current = false
          settle()
        }}
        onClickCapture={onClickCapture}
      >
        <div className="loop__track" ref={loop.track}>
          {Array.from({ length: loop.copies }, (_, copy) => (
            <ul className="loop__set" key={copy} aria-hidden={copy > 0 || undefined}>
              {films.map((film) => (
                <li className={`strip__item strip__item--${film.orientation}`} key={film.id} data-hover>
                  <button
                    type="button"
                    className="film-button"
                    tabIndex={copy > 0 ? -1 : undefined}
                    onClick={(event) => open(film.id, event.currentTarget)}
                    aria-label={`Watch ${film.title}`}
                  >
                    <Frame film={film} group="carousel" auto />
                  </button>
                  <p className="quiet">{film.title}</p>
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </section>
  )
}
