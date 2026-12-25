import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Heading } from '../components/ui/Heading.tsx'
import { IconButton } from '../components/ui/IconButton.tsx'
import { useOpenFilm } from '../components/video/OpenFilm.ts'
import { films } from '../utils/films.ts'

const genuine = films.filter((film) => film.quotation && !film.placeholder)

// ?preview=quotes shows the layout on a developer's machine, with text that cannot pass for a quotation.
const layoutPreview =
  new URLSearchParams(location.search).get('preview') === 'quotes' &&
  (import.meta.env.DEV || ['localhost', '127.0.0.1'].includes(location.hostname))

const quotes = genuine.length
  ? genuine
  : layoutPreview
    ? films.slice(0, 2).map((film, i) => ({
        ...film,
        reviewerName: 'Placeholder attribution',
        designation: undefined,
        quotation: `Placeholder quotation ${i + 1}. This is not a real quote; a reviewer's own words will appear here.`,
      }))
    : []

export function Quotes() {
  const open = useOpenFilm()
  const [index, setIndex] = useState(0)
  if (!quotes.length) return null
  const film = quotes[index]
  const go = (step: number) => setIndex((index + step + quotes.length) % quotes.length)

  return (
    <section className="section quotes" aria-labelledby="quotes-title">
      <Heading id="quotes-title" text="Their Words. Their Experiences." italic="Their Experiences." />
      <figure aria-live="polite">
        <blockquote>{film.quotation}</blockquote>
        <figcaption>
          {film.reviewerName && <span>{film.reviewerName}</span>}
          {film.designation && <span className="quiet">{film.designation}</span>}
          <button type="button" className="button button--ghost" onClick={(e) => open(film.id, e.currentTarget)}>
            Watch the film
          </button>
        </figcaption>
      </figure>
      {quotes.length > 1 && (
        <div className="quotes__arrows">
          <IconButton label="Previous quotation" onClick={() => go(-1)}>
            <ChevronLeft aria-hidden />
          </IconButton>
          <IconButton label="Next quotation" onClick={() => go(1)}>
            <ChevronRight aria-hidden />
          </IconButton>
        </div>
      )}
    </section>
  )
}
