import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Pause, Play } from 'lucide-react'
import { gsap, ScrollTrigger, useGSAP, NO_REDUCE } from '../animations/gsap.ts'
import { Heading } from '../components/ui/Heading.tsx'
import { IconButton } from '../components/ui/IconButton.tsx'
import { Frame, Poster, Preview } from '../components/video/Film.tsx'
import { useOpenFilm } from '../components/video/OpenFilm.ts'
import { setGroupPaused } from '../components/video/playback.ts'
import { useReducedMotion } from '../hooks/useMediaQuery.ts'
import { aspect, featuredFilm, films } from '../utils/films.ts'
import { timecode } from '../utils/format.ts'

const others = films.filter((film) => film !== featuredFilm)
// Spread the picks across the collection.
const steps = (others.length ? others : films).filter((_, i, all) => i % Math.max(1, Math.floor(all.length / 4)) === 0).slice(0, 4)

export function Story() {
  const open = useOpenFilm()
  const [active, setActive] = useState(0)
  const [paused, setPaused] = useState(false)
  const reduced = useReducedMotion()
  const section = useRef<HTMLElement>(null)

  useEffect(() => setGroupPaused('story', paused), [paused])

  useGSAP(
    () => {
      gsap.utils.toArray<HTMLElement>('.story__step').forEach((step, index) => {
        ScrollTrigger.create({
          trigger: step,
          start: 'top 55%',
          end: 'bottom 55%',
          onToggle: (trigger) => trigger.isActive && setActive(index),
        })
      })
      gsap.matchMedia().add(NO_REDUCE, () => {
        gsap.fromTo(
          '.story__progress i',
          { scaleY: 0 },
          { scaleY: 1, ease: 'none', scrollTrigger: { trigger: '.story__steps', start: 'top 55%', end: 'bottom 55%', scrub: true } },
        )
      })
    },
    { scope: section },
  )

  if (!steps.length) return null

  return (
    <section id="stories" className="section story" ref={section} aria-labelledby="stories-title">
      <Heading id="stories-title" text="Every Story Deserves to Be Heard." italic="Heard." />
      <div className="story__layout">
        <div className="story__text">
          <div className="story__progress" aria-hidden>
            <i />
          </div>
          <ol className="story__steps">
            {steps.map((film, index) => (
              <li className={`story__step ${index === active ? 'is-active' : ''}`} key={film.id}>
                <button type="button" className="film-button story__inline" data-hover onClick={(e) => open(film.id, e.currentTarget)} aria-label={`Watch ${film.title}`} style={{ '--fit-ratio': aspect[film.orientation] } as CSSProperties}>
                  <Frame film={film} group="story-inline" />
                </button>
                <p className="time">
                  {String(index + 1).padStart(2, '0')} — {timecode(film.duration)}
                </p>
                <h3 className="card-title">{film.title}</h3>
                {film.reviewerName && <p>{film.reviewerName}</p>}
                {film.description && <p className="quiet">{film.description}</p>}
                <button type="button" className="button button--ghost story__watch" onClick={(e) => open(film.id, e.currentTarget)}>
                  Watch this film<span className="visually-hidden">: {film.title}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
        <div className="story__media">
          <div className="story__screen" data-film={steps[active].id} onClick={(e) => open(steps[active].id, e.currentTarget)}>
            {steps.map((film, index) => (
              <div className={`story__layer ${index <= active ? 'is-shown' : ''}`} key={film.id} aria-hidden>
                <Poster film={film} />
                <Preview film={film} group="story" auto={index === active} />
              </div>
            ))}
          </div>
          {!reduced && (
            <IconButton className="story__pause" label={paused ? 'Play story film' : 'Pause story film'} onClick={() => setPaused(!paused)}>
              {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
            </IconButton>
          )}
        </div>
      </div>
    </section>
  )
}
