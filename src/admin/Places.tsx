import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, X } from 'lucide-react'
import { places, type Place } from '../data/places.ts'
import { api, type Film } from './api.ts'
import { Dialog, FILM_TYPES, FileButton, STATUS, Thumb, UploadList, useAdmin } from './ui.tsx'

type Definition = (typeof places)[number]

/** Choosing from the library, or uploading straight into the place. */
function Library({ place, onClose, onAdd }: { place: Definition; onClose: () => void; onAdd: (ids: string[]) => void }) {
  const { site, uploads } = useAdmin()
  const chosen = site.places[place.id]
  const room = place.max === 1 ? 1 : place.max - chosen.length
  const [picked, setPicked] = useState<string[]>([])
  const films = site.films.filter((film) => !chosen.includes(film.id) && film.status !== 'failed')
  return (
    <Dialog title={`Add to ${place.name}`} onDismiss={onClose} className="dialog--wide">
      <FileButton
        multiple={place.max !== 1}
        accept={FILM_TYPES}
        label="Upload videos into this place"
        onFiles={(files) => {
          uploads.add(files, place.id)
          onClose()
        }}
      />
      {place.max !== Infinity && <p className="hint">{place.max === 1 ? 'Choose one film.' : `Room for ${room} more. Uploads beyond that go to the library only.`}</p>}
      {films.length === 0 && <p>Every film in the library is already here.</p>}
      <ul className="library">
        {films.map((film) => (
          <li key={film.id}>
            <label className="check">
              <input
                type={place.max === 1 ? 'radio' : 'checkbox'}
                name="film"
                checked={picked.includes(film.id)}
                disabled={place.max !== 1 && !picked.includes(film.id) && picked.length >= room}
                onChange={(event) =>
                  setPicked(place.max === 1 ? [film.id] : event.target.checked ? [...picked, film.id] : picked.filter((id) => id !== film.id))
                }
              />
              <Thumb film={film} />
              <span>
                {film.title}
                <small>{STATUS[film.status]}</small>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="row row--end dialog__foot">
        <button type="button" className="button button--ghost" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="button button--primary" disabled={!picked.length} onClick={() => onAdd(picked)}>
          Add
        </button>
      </div>
    </Dialog>
  )
}

export function Places() {
  const { site, refresh, announce } = useAdmin()
  const [adding, setAdding] = useState<Definition | null>(null)
  const [error, setError] = useState<{ place: Place; message: string } | null>(null)
  const focusNext = useRef<string[]>([])
  const byId = new Map(site.films.map((film) => [film.id, film]))

  // The button that was pressed may have moved or gone; focus goes to the first of these that is there.
  useEffect(() => {
    const target = focusNext.current.map((id) => document.getElementById(id)).find(Boolean)
    if (!target) return
    target.focus()
    focusNext.current = []
  }, [site])

  async function save(place: Definition, ids: string[], message: string, ...focus: string[]) {
    setError(null)
    focusNext.current = focus
    try {
      await api('PUT', `admin/places/${place.id}`, { ids })
      await refresh()
      announce(message)
    } catch (failure) {
      setError({ place: place.id, message: (failure as Error).message })
    }
  }

  return (
    <>
      <h1 tabIndex={-1}>Places</h1>
      <p className="hint">Where films appear, in the order of the page. All Reviews always shows every published film, in the order on the Videos screen.</p>
      <UploadList />
      {places.map((place) => {
        const chosen = site.places[place.id].flatMap((id) => byId.get(id) ?? [])
        const automatic = !chosen.length
        const list: Film[] = automatic ? site.shown[place.id].flatMap((id) => byId.get(id) ?? []) : chosen
        const ids = chosen.map((film) => film.id)
        const full = place.max !== 1 && chosen.length >= place.max
        const swap = (index: number, step: -1 | 1) => {
          const next = [...ids]
          ;[next[index], next[index + step]] = [next[index + step], next[index]]
          const way = step < 0 ? 'up' : 'down'
          void save(place, next, `${chosen[index].title} moved ${way}`, `${place.id}-${way}-${ids[index]}`)
        }
        return (
          <section key={place.id} className="place" aria-labelledby={`${place.id}-title`}>
            <div className="place__head">
              <h2 id={`${place.id}-title`}>{place.name}</h2>
              <span className={automatic ? 'badge' : 'badge badge--on'}>{automatic ? 'Automatic' : 'Chosen'}</span>
            </div>
            <p className="hint">{place.about}</p>
            {place.id === 'opening' && site.opening !== 'ready' && (
              <p className="notice" role="status">
                {site.opening === 'updating' ? 'Updating the logo opening' : 'The logo opening could not be updated. The previous one is still in use. Change this place to try again.'}
              </p>
            )}
            <p className="error" role="alert">{error?.place === place.id && error.message}</p>
            {list.length === 0 ? (
              <p className="hint">No published films to show here yet.</p>
            ) : (
              <ol className={`placed ${automatic ? 'placed--automatic' : ''}`} aria-label={automatic ? `${place.name}: chosen automatically now` : `${place.name}: your films`}>
                {list.map((film, index) => (
                  <li key={film.id}>
                    <Thumb film={film} />
                    <span className="placed__title">
                      {film.title}
                      {film.status !== 'published' && <small>{STATUS[film.status]}. Hidden until published.</small>}
                    </span>
                    {!automatic && (
                      <span className="placed__actions">
                        <button type="button" id={`${place.id}-up-${film.id}`} className="icon-button" aria-label={`Move ${film.title} up in ${place.name}`} aria-disabled={index === 0} onClick={() => index > 0 && swap(index, -1)}>
                          <ArrowUp aria-hidden />
                        </button>
                        <button type="button" id={`${place.id}-down-${film.id}`} className="icon-button" aria-label={`Move ${film.title} down in ${place.name}`} aria-disabled={index === list.length - 1} onClick={() => index < list.length - 1 && swap(index, 1)}>
                          <ArrowDown aria-hidden />
                        </button>
                        <button
                          type="button"
                          id={`${place.id}-remove-${film.id}`}
                          className="icon-button"
                          aria-label={`Remove ${film.title} from ${place.name}`}
                          onClick={() => {
                            const neighbour = ids[index + 1] ?? ids[index - 1]
                            void save(place, ids.filter((id) => id !== film.id), `${film.title} removed from ${place.name}`, `${place.id}-remove-${neighbour}`, `${place.id}-add`)
                          }}
                        >
                          <X aria-hidden />
                        </button>
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            )}
            <div className="row">
              <button type="button" id={`${place.id}-add`} className="button button--ghost" aria-disabled={full} aria-label={place.max === 1 ? `Choose video for ${place.name}` : `Add videos to ${place.name}`} onClick={() => !full && setAdding(place)}>
                {place.max === 1 ? 'Choose video' : 'Add videos'}
              </button>
              {!automatic && (
                <button type="button" className="button button--ghost" aria-label={`Back to automatic: ${place.name}`} onClick={() => save(place, [], `${place.name} is automatic again`, `${place.id}-add`)}>
                  Back to automatic
                </button>
              )}
              {full && <span className="hint">Full: {place.max} of {place.max}. Remove one to add another.</span>}
              {automatic && <span className="hint">Adding a film replaces the automatic choice.</span>}
            </div>
          </section>
        )
      })}
      {adding && (
        <Library
          place={adding}
          onClose={() => setAdding(null)}
          onAdd={(ids) => {
            const place = adding
            setAdding(null)
            void save(place, place.max === 1 ? ids : [...site.places[place.id], ...ids], `Added to ${place.name}`, `${place.id}-add`)
          }}
        />
      )}
    </>
  )
}
