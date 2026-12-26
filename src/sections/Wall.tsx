import { useLayoutEffect, useRef, useState } from 'react'
import { Play, Search } from 'lucide-react'
import type { Review } from '../data/reviews.ts'
import { Flip, ScrollTrigger, gsap, useGSAP, EASE } from '../animations/gsap.ts'
import { motion } from '../animations/tokens.ts'
import { Heading } from '../components/ui/Heading.tsx'
import { Frame } from '../components/video/Film.tsx'
import { useOpenFilm } from '../components/video/OpenFilm.ts'
import { categories, films } from '../utils/films.ts'
import { timecode } from '../utils/format.ts'
import { prefersReducedMotion } from '../utils/media.ts'

const ALL = 'All'
const ROW = 4
const searchable = films.length >= 20

function Card({ film, hidden }: { film: Review; hidden: boolean }) {
  const open = useOpenFilm()
  return (
    <li className={`card card--${film.orientation} ${film.featured ? 'card--featured' : ''}`} hidden={hidden} data-flip-id={film.id}>
      <article className="card__body" data-hover>
        <button type="button" className="film-button card__button" onClick={(e) => open(film.id, e.currentTarget)} aria-label={`Watch ${film.title}`}>
          <Frame film={film} group="wall" />
          <span className="play-disc" aria-hidden>
            <Play />
          </span>
        </button>
        <div className="card__about">
          <h3 className="card-title">{film.title}</h3>
          <span className="time">{timecode(film.duration)}</span>
          <p className="quiet">
            {[film.reviewerName, film.designation, film.categories.join(' · ')].filter(Boolean).join(' — ')}
          </p>
        </div>
      </article>
    </li>
  )
}

export function Wall() {
  return films.length ? <Reviews /> : null
}

function Reviews() {
  const [filter, setFilter] = useState(ALL)
  const [query, setQuery] = useState('')
  const section = useRef<HTMLElement>(null)
  const grid = useRef<HTMLUListElement>(null)
  const underline = useRef<HTMLSpanElement>(null)
  const before = useRef<Flip.FlipState | null>(null)

  const term = query.trim().toLowerCase()
  const shown = films.filter(
    (film) =>
      (filter === ALL || film.categories.includes(filter)) &&
      (!term || [film.title, film.reviewerName, film.description].join(' ').toLowerCase().includes(term)),
  )
  const visible = new Set(shown.map((film) => film.id))

  const remember = () => {
    before.current = Flip.getState(grid.current!.children)
  }

  // Masonry: each card claims as many thin rows as its real height needs, so any mix of films packs.
  useLayoutEffect(() => {
    const pack = () => {
      for (const card of grid.current!.children as HTMLCollectionOf<HTMLElement>) {
        const body = card.firstElementChild as HTMLElement
        if (body.offsetHeight) card.style.gridRowEnd = `span ${Math.ceil((body.offsetHeight + parseFloat(getComputedStyle(grid.current!).columnGap)) / ROW)}`
      }
    }
    const resize = new ResizeObserver(() => {
      pack()
      ScrollTrigger.refresh()
    })
    // Card bodies, not the grid: packing changes the grid's height, which would loop the observer.
    for (const card of grid.current!.children) resize.observe(card.firstElementChild!)
    pack()
    return () => resize.disconnect()
  }, [])

  useGSAP(
    () => {
      const state = before.current
      before.current = null
      if (!state) return
      if (!prefersReducedMotion()) {
        Flip.from(state, {
          duration: motion.reveal,
          ease: EASE,
          onEnter: (elements) => gsap.fromTo(elements, { opacity: 0, scale: 0.94 }, { opacity: 1, scale: 1, duration: motion.reveal, clearProps: 'all' }),
        })
      }
      ScrollTrigger.refresh()
    },
    { dependencies: [filter, query], scope: section },
  )

  useLayoutEffect(() => {
    const place = () => {
      const button = section.current!.querySelector<HTMLElement>('.filters [aria-pressed="true"]')
      if (!button || !underline.current) return
      underline.current.style.width = `${button.offsetWidth}px`
      underline.current.style.transform = `translate(${button.offsetLeft}px, ${button.offsetTop + button.offsetHeight - 1}px)`
    }
    place()
    void document.fonts.ready.then(place)
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [filter])

  return (
    <section id="reviews" className="section reviews" ref={section} aria-labelledby="reviews-title">
      <Heading id="reviews-title" text="A Wall of Real Experiences." italic="Real Experiences." />
      <div className="reviews__tools">
        {categories.length > 0 && (
          <div className="filters" role="group" aria-label="Filter by category">
            {[ALL, ...categories].map((category) => (
              <button
                type="button"
                key={category}
                aria-pressed={filter === category}
                onClick={() => {
                  if (category === filter) return
                  remember()
                  setFilter(category)
                }}
              >
                {category}
              </button>
            ))}
            <span className="underline" ref={underline} aria-hidden />
          </div>
        )}
        {searchable && (
          <label className="search">
            <Search aria-hidden />
            <span className="visually-hidden">Search films</span>
            <input
              type="search"
              value={query}
              placeholder="Search"
              onChange={(event) => {
                remember()
                setQuery(event.target.value)
              }}
            />
          </label>
        )}
        <p className="quiet reviews__count" role="status">
          {shown.length} {shown.length === 1 ? 'film' : 'films'}
        </p>
      </div>
      <ul className="grid" ref={grid}>
        {films.map((film) => (
          <Card key={film.id} film={film} hidden={!visible.has(film.id)} />
        ))}
      </ul>
      {shown.length === 0 && <p className="reviews__empty">No films match. Try another category or search.</p>}
    </section>
  )
}
