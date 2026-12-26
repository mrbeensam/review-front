import { Play } from 'lucide-react'
import { Heading } from '../components/ui/Heading.tsx'
import { Frame } from '../components/video/Film.tsx'
import { useOpenFilm } from '../components/video/OpenFilm.ts'
import { featuredFilm } from '../utils/films.ts'
import { timecode } from '../utils/format.ts'

export function Featured() {
  const open = useOpenFilm()
  const film = featuredFilm
  if (!film) return null
  return (
    <section id="featured" className="section featured" aria-labelledby="featured-title">
      <div className={`featured__film featured__film--${film.orientation}`}>
        <button type="button" className="film-button" data-hover onClick={(e) => open(film.id, e.currentTarget)} aria-label={`Play ${film.title}`}>
          <Frame film={film} group="featured" />
          <span className="play-disc play-disc--large" aria-hidden>
            <Play />
          </span>
        </button>
      </div>
      <div className="featured__text">
        <Heading id="featured-title" text="One Story. A Real Experience." italic="Real Experience." />
        <div className="featured__about">
          <p className="meta">
            <span className="time">{timecode(film.duration)}</span>
            {film.categories.length > 0 && <span>{film.categories.join(' · ')}</span>}
          </p>
          <h3 className="card-title">{film.title}</h3>
          {film.reviewerName && <p>{film.reviewerName}</p>}
          {film.designation && <p className="quiet">{film.designation}</p>}
          {film.description && <p className="quiet">{film.description}</p>}
        </div>
      </div>
    </section>
  )
}
