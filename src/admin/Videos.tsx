import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { places } from '../data/places.ts'
import { timecode } from '../utils/format.ts'
import { api, type Film, type Site } from './api.ts'
import { Confirm, DropArea, STATUS, Thumb, UploadList, useAdmin } from './ui.tsx'

const FILTERS = { all: 'All', published: 'Published', draft: 'Drafts' }

function where(site: Site, film: Film) {
  if (film.status === 'published') {
    const names = places.filter((place) => site.shown[place.id].includes(film.id)).map((place) => place.name)
    return `Shown in: ${[...names, 'All Reviews'].join(', ')}`
  }
  const names = places.filter((place) => site.places[place.id].includes(film.id)).map((place) => place.name)
  return names.length ? `Placed in ${names.join(', ')}. Hidden until published.` : 'Not on the page'
}

export function Videos() {
  const { site, uploads, refresh, announce } = useAdmin()
  const [filter, setFilter] = useState<keyof typeof FILTERS>('all')
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')
  const moved = useRef<string | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  // Drafts are all that is not public yet, whatever state they are in.
  const list = site.films.filter((film) => filter === 'all' || (film.status === 'published') === (filter === 'published'))
  const placeholders = site.films.filter((film) => film.placeholder).length

  // Moving a row can drop focus, so it is put back on the button that was used.
  useEffect(() => {
    if (!moved.current) return
    document.getElementById(moved.current)?.focus()
    moved.current = null
  }, [site])

  async function run(action: () => Promise<unknown>, message: string) {
    setError('')
    try {
      await action()
      await refresh()
      announce(message)
    } catch (failure) {
      setError((failure as Error).message)
    }
  }

  function move(film: Film, index: number, step: -1 | 1) {
    const other = list[index + step]
    if (!other) return
    moved.current = `${step < 0 ? 'up' : 'down'}-${film.id}`
    void run(
      () => api('POST', `admin/films/${film.id}/move`, { to: site.films.findIndex((item) => item.id === other.id) }),
      `${film.title} moved ${step < 0 ? 'up' : 'down'}`,
    )
  }

  return (
    <>
      <h1 ref={heading} tabIndex={-1}>Videos</h1>
      <DropArea onFiles={(files) => uploads.add(files)} />
      <UploadList />
      {placeholders > 0 && (
        <div className="notice">
          <p>
            {placeholders} placeholder {placeholders === 1 ? 'film is' : 'films are'} still here.
          </p>
          <button type="button" className="button button--ghost" onClick={() => setConfirming(true)}>
            Remove placeholders
          </button>
        </div>
      )}
      <div className="filter" role="group" aria-label="Filter videos">
        {Object.entries(FILTERS).map(([key, label]) => (
          <button type="button" key={key} aria-pressed={filter === key} onClick={() => setFilter(key as keyof typeof FILTERS)}>
            {label}
          </button>
        ))}
      </div>
      <p className="error" role="alert">{error}</p>
      {list.length === 0 && <p className="hint">{site.films.length ? 'No videos match this filter.' : 'No videos yet. Upload the first one above.'}</p>}
      <ul className="films">
        {list.map((film, index) => (
          <li key={film.id} className="film">
            <Thumb film={film} />
            <div className="film__about">
              <h2>{film.title}</h2>
              <p>
                <span className={`status status--${film.status}`}>{STATUS[film.status]}</span>
                {film.duration > 0 && <span> · {timecode(film.duration)}</span>}
              </p>
              <p className="hint">{film.status === 'failed' ? film.error : where(site, film)}</p>
            </div>
            <div className="film__actions">
              <button type="button" id={`up-${film.id}`} className="icon-button" aria-label={`Move ${film.title} up`} aria-disabled={index === 0} onClick={() => move(film, index, -1)}>
                <ArrowUp aria-hidden />
              </button>
              <button type="button" id={`down-${film.id}`} className="icon-button" aria-label={`Move ${film.title} down`} aria-disabled={index === list.length - 1} onClick={() => move(film, index, 1)}>
                <ArrowDown aria-hidden />
              </button>
              <a className="button button--ghost" href={`#film/${film.id}`} aria-label={`Edit ${film.title}`}>
                Edit
              </a>
            </div>
          </li>
        ))}
      </ul>
      {confirming && (
        <Confirm
          title="Remove placeholders?"
          text={`This deletes the ${placeholders} placeholder films and takes them out of every place. Your own films are not touched.`}
          action="Remove placeholders"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false)
            void run(() => api('POST', 'admin/placeholders/remove'), 'Placeholders removed').then(() => heading.current?.focus())
          }}
        />
      )}
    </>
  )
}
