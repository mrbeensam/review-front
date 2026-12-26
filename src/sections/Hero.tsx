import { useEffect, useRef, useState } from 'react'
import { Pause, Play, RotateCcw } from 'lucide-react'
import type { Review } from '../data/reviews.ts'
import { useLoop } from '../animations/useLoop.ts'
import { marqueeSpeed } from '../animations/tokens.ts'
import { gsap, useGSAP, NO_REDUCE } from '../animations/gsap.ts'
import { Heading } from '../components/ui/Heading.tsx'
import { IconButton } from '../components/ui/IconButton.tsx'
import { Frame } from '../components/video/Film.tsx'
import { useOpenFilm } from '../components/video/OpenFilm.ts'
import { setGroupPaused } from '../components/video/playback.ts'
import { useReducedMotion } from '../hooks/useMediaQuery.ts'
import { films, shown } from '../utils/films.ts'
import { site } from '../data/site.ts'

const rows = shown.hero.length
  ? [0, 1, 2].map((row) => {
      const own = shown.hero.filter((_, index) => index % 3 === row)
      return own.length >= 3 ? own : shown.hero
    })
  : []

function Row({ items, row, paused }: { items: Review[]; row: number; paused: boolean }) {
  const open = useOpenFilm()
  const loop = useLoop({ speed: marqueeSpeed.heroRows[row], direction: row === 1 ? -1 : 1, paused })
  return (
    <div className="loop wall__row" ref={loop.viewport}>
      <div className="loop__track" ref={loop.track}>
        {Array.from({ length: loop.copies }, (_, copy) => (
          <div className="loop__set" key={copy}>
            {items.map((film) => (
              // The wall is a backdrop: every film here is also reachable by keyboard further down.
              <div className="wall__tile" key={film.id} data-hover onClick={(event) => open(film.id, event.currentTarget)}>
                <Frame film={film} group="hero" auto eager={copy === 0} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

export function Hero({ covered, onReplay }: { covered: boolean; onReplay: () => void }) {
  const section = useRef<HTMLElement>(null)
  const [paused, setPaused] = useState(false)
  const reduced = useReducedMotion()

  useEffect(() => setGroupPaused('hero', paused), [paused])

  // Warm spotlight and a slight parallax, for mice and trackpads only.
  useGSAP(
    () => {
      gsap.matchMedia().add(`${NO_REDUCE} and (pointer: fine)`, () => {
        const node = section.current!
        let frame = 0
        const target = { x: 0.6, y: 0.4 }
        const current = { ...target }
        const step = () => {
          current.x += (target.x - current.x) * 0.08
          current.y += (target.y - current.y) * 0.08
          node.style.setProperty('--mx', `${current.x * 100}%`)
          node.style.setProperty('--my', `${current.y * 100}%`)
          node.style.setProperty('--px', `${(0.5 - current.x) * 24}px`)
          node.style.setProperty('--py', `${(0.5 - current.y) * 16}px`)
          const settled = Math.abs(target.x - current.x) + Math.abs(target.y - current.y) < 0.002
          frame = settled ? 0 : requestAnimationFrame(step)
        }
        const move = (event: PointerEvent) => {
          const box = node.getBoundingClientRect()
          target.x = (event.clientX - box.left) / box.width
          target.y = (event.clientY - box.top) / box.height
          frame ||= requestAnimationFrame(step)
        }
        node.addEventListener('pointermove', move)
        return () => {
          node.removeEventListener('pointermove', move)
          cancelAnimationFrame(frame)
        }
      })
    },
    { scope: section },
  )

  return (
    <section id="home" className="hero" ref={section} aria-labelledby="hero-title">
      <div className="wall" aria-hidden>
        <div className="wall__tilt">
          {rows.map((items, row) => (
            <Row key={row} items={items} row={row} paused={paused || covered} />
          ))}
        </div>
      </div>
      <div className="hero__scrim" aria-hidden />
      <div className="hero__light" aria-hidden />
      <div className="hero__text">
        {/* The logo at rest: large beside the headline, small above it on phones, absent where there is no room. */}
        <picture className="hero__badge">
          <source media="(max-width: 1023px)" srcSet={site.logo.footer} />
          <img src={site.logo.original} alt="" width={640} height={640} />
        </picture>
        <p className="label">REAL PEOPLE. REAL EXPERIENCES.</p>
        <Heading as="h1" id="hero-title" className="hero__title" text="Every Experience Has a Story." italic="Story." immediate hold={covered} />
        <p className="hero__sub">Hear It From Them.</p>
        <p className="hero__description">
          Discover genuine experiences, honest feedback, and inspiring stories shared by the people themselves.
        </p>
        {films.length > 0 && (
          <div className="hero__actions">
            <a className="button button--primary" href="#reels">
              Watch Their Stories
            </a>
            <a className="button button--ghost" href="#reviews">
              Explore All Reviews
            </a>
          </div>
        )}
      </div>
      {!reduced && films.length > 0 && (
        <IconButton className="hero__replay" label="Replay opening" onClick={onReplay}>
          <RotateCcw aria-hidden />
        </IconButton>
      )}
      {!reduced && films.length > 0 && (
        <IconButton
          className="hero__pause"
          label={paused ? 'Play the film wall' : 'Pause the film wall'}
          onClick={() => setPaused(!paused)}
        >
          {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
        </IconButton>
      )}
    </section>
  )
}
