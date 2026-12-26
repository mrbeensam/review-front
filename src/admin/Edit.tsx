import { useEffect, useRef, useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import { places, type Place } from '../data/places.ts'
import { useMediaQuery } from '../hooks/useMediaQuery.ts'
import { api, type Film, type Site } from './api.ts'
import { Confirm, FileButton, STATUS, useAdmin } from './ui.tsx'

const valuesOf = (film: Film, site: Site) => ({
  title: film.title,
  reviewerName: film.reviewerName ?? '',
  designation: film.designation ?? '',
  description: film.description ?? '',
  quotation: film.quotation ?? '',
  categories: film.categories,
  publishedAt: film.publishedAt ?? '',
  transcript: film.transcript ?? '',
  places: places.filter((place) => site.places[place.id].includes(film.id)).map((place) => place.id as Place),
})
type Values = ReturnType<typeof valuesOf>

function Text({ id, label, value, onChange, rows, max, hint, required }: {
  id: string; label: string; value: string; onChange: (value: string) => void; rows?: number; max: number; hint?: string; required?: boolean
}) {
  const props = { id, value, required, maxLength: max, 'aria-describedby': hint ? `${id}-hint` : undefined, onChange: (event: { target: { value: string } }) => onChange(event.target.value) }
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {required && <span aria-hidden> (required)</span>}
      </label>
      {rows ? <textarea {...props} rows={rows} /> : <input {...props} type="text" />}
      {hint && <p className="hint" id={`${id}-hint`}>{hint}</p>}
    </div>
  )
}

function Categories({ chosen, onChange }: { chosen: string[]; onChange: (next: string[]) => void }) {
  const { site } = useAdmin()
  const [entry, setEntry] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const offered = [...new Set(site.films.flatMap((film) => film.categories))].filter((name) => !chosen.includes(name)).sort()
  const add = (name: string) => {
    const clean = name.trim()
    if (clean && !chosen.includes(clean) && chosen.length < 8) onChange([...chosen, clean])
    setEntry('')
  }
  return (
    <div className="field">
      <label htmlFor="category">Categories</label>
      {chosen.length > 0 && (
        <ul className="chips">
          {chosen.map((name) => (
            <li key={name}>
              <button
                type="button"
                className="chip chip--on"
                aria-label={`Remove category ${name}`}
                onClick={() => {
                  onChange(chosen.filter((other) => other !== name))
                  input.current!.focus()
                }}
              >
                {name} <X aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="row">
        <input
          ref={input}
          id="category"
          type="text"
          value={entry}
          maxLength={40}
          onChange={(event) => setEntry(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            add(entry)
          }}
        />
        <button type="button" className="button button--ghost" onClick={() => add(entry)}>
          Add
        </button>
      </div>
      {offered.length > 0 && (
        <ul className="chips" aria-label="Existing categories">
          {offered.map((name) => (
            <li key={name}>
              <button type="button" className="chip" aria-label={`Add category ${name}`} onClick={() => add(name)}>
                + {name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function Edit({ film, onDirty, onDeleted }: { film: Film; onDirty: (dirty: boolean) => void; onDeleted: () => void }) {
  const { site, refresh, announce } = useAdmin()
  const [saved, setSaved] = useState(() => valuesOf(film, site))
  const [values, setValues] = useState(saved)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const ready = film.status === 'draft' || film.status === 'published'
  const dirty = JSON.stringify(values) !== JSON.stringify(saved)

  // Braced, so that nothing is returned for React to take as a clean-up.
  useEffect(() => {
    onDirty(dirty)
  }, [dirty, onDirty])
  useEffect(() => {
    return () => {
      onDirty(false)
    }
  }, [onDirty])

  const set = <K extends keyof Values>(key: K) => (value: Values[K]) => {
    setNote('')
    setValues((current) => ({ ...current, [key]: value }))
  }

  /** Runs a change and says how it went. */
  async function run(action: () => Promise<unknown>, message: string) {
    setError('')
    setNote('')
    setBusy(true)
    try {
      await action()
      await refresh()
      setNote(message)
      announce(message)
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    if (!values.title.trim()) throw new Error('A film needs a title.')
    const sent = values
    await api('PATCH', `admin/films/${film.id}`, sent)
    setSaved(sent)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    void run(save, 'Saved')
  }

  const published = film.status === 'published'
  const changePublished = () =>
    run(async () => {
      if (dirty) await save()
      await api('POST', `admin/films/${film.id}/${published ? 'unpublish' : 'publish'}`)
    }, published ? 'Unpublished. It is no longer on the page.' : 'Published')

  // Where a film appears matters most: beside the film on wide screens, straight after the title on narrow ones.
  const wide = useMediaQuery('(min-width: 900px)')
  const showIn = (
    <fieldset>
      <legend>Show in</legend>
      <p className="hint">Every published film is also in All Reviews. A place marked “Automatic” picks its own films until you choose one.</p>
      {places.map((place) => (
        <label key={place.id} className="check">
          <input
            type="checkbox"
            checked={values.places.includes(place.id)}
            onChange={(event) => set('places')(places.map((p) => p.id).filter((id) => (id === place.id ? event.target.checked : values.places.includes(id))))}
          />
          <span>
            {place.name}
            {!site.places[place.id].length && <small>Automatic now</small>}
            {place.max === 1 && site.places[place.id].length > 0 && !site.places[place.id].includes(film.id) && <small>Replaces the film there now.</small>}
          </span>
        </label>
      ))}
    </fieldset>
  )

  return (
    <>
      <p>
        <a className="back" href="#videos">← All videos</a>
      </p>
      <h1 tabIndex={-1}>Edit video</h1>
      <p>
        <span className={`status status--${film.status}`}>{STATUS[film.status]}</span>
      </p>
      <form onSubmit={submit} noValidate>
        <div className="edit">
          <div className="edit__film">
            {ready && film.source.type === 'file' ? (
              <video ref={video} src={film.source.src} poster={film.thumbnail} controls playsInline preload="metadata" aria-label={film.title}>
                {film.captions?.map((caption) => (
                  <track key={caption.src} kind="captions" src={caption.src} srcLang={caption.srclang} label={caption.label} />
                ))}
              </video>
            ) : film.status === 'processing' ? (
              <p className="notice">The film is being prepared. It can be played and published when that is done.</p>
            ) : (
              <div className="notice">
                <p className="error">{film.error}</p>
                <button type="button" className="button button--ghost" onClick={() => run(() => api('POST', `admin/films/${film.id}/retry`), 'Preparing again')}>
                  Try again
                </button>
              </div>
            )}
            {ready && (
              <fieldset>
                <legend>Poster</legend>
                <img className="edit__poster" src={film.thumbnail} alt="Current poster" />
                <div className="row">
                  <FileButton
                    label="Replace with an image"
                    accept="image/jpeg,image/png,image/webp"
                    onFiles={([image]) => run(() => api('PUT', `admin/films/${film.id}/poster`, image), 'Poster replaced')}
                  />
                  <button
                    type="button"
                    className="button button--ghost"
                    onClick={() => run(() => api('POST', `admin/films/${film.id}/poster-moment`, { seconds: video.current?.currentTime ?? 0 }), 'Poster taken from the film')}
                  >
                    Use this moment
                  </button>
                </div>
                <p className="hint">Pause the film where the poster should come from, then choose “Use this moment”.</p>
              </fieldset>
            )}
            {wide && showIn}
          </div>

          <div className="edit__fields">
            <Text id="title" label="Title" required max={120} value={values.title} onChange={set('title')} />
            {!wide && showIn}
            <Text id="reviewerName" label="Reviewer name" max={80} value={values.reviewerName} onChange={set('reviewerName')} />
            <Text id="designation" label="Role" max={120} value={values.designation} onChange={set('designation')} />
            <Text id="description" label="Description" rows={3} max={1000} value={values.description} onChange={set('description')} />
            <Text id="quotation" label="Quotation" rows={2} max={500} hint="Only the reviewer’s own words." value={values.quotation} onChange={set('quotation')} />
            <Categories chosen={values.categories} onChange={set('categories')} />
            <div className="field">
              <label htmlFor="date">Date</label>
              <input id="date" type="date" value={values.publishedAt} onChange={(event) => set('publishedAt')(event.target.value)} />
            </div>
            <div className="field">
              <span className="field__label">Captions</span>
              <p className="hint">{film.captions ? 'This film has captions.' : 'A WebVTT file (.vtt).'}</p>
              <div className="row">
                <FileButton
                  label={film.captions ? 'Replace captions' : 'Add captions'}
                  accept=".vtt,text/vtt"
                  onFiles={([file]) => run(() => api('PUT', `admin/films/${film.id}/captions`, file), 'Captions saved')}
                />
                {film.captions && (
                  <button type="button" className="button button--ghost" onClick={() => run(() => api('DELETE', `admin/films/${film.id}/captions`), 'Captions removed')}>
                    Remove captions
                  </button>
                )}
              </div>
            </div>
            <Text id="transcript" label="Transcript" rows={6} max={20000} value={values.transcript} onChange={set('transcript')} />
          </div>
        </div>

        <div className="savebar">
          <div className="savebar__message">
            <p className="error" role="alert">{error}</p>
            {!error && <p>{dirty ? 'Unsaved changes' : note}</p>}
          </div>
          <button type="button" className="button button--ghost" onClick={() => setConfirming(true)}>
            Delete
          </button>
          <button type="submit" className="button button--ghost" disabled={busy}>
            Save
          </button>
          {ready && (
            <button type="button" className="button button--primary" disabled={busy} onClick={changePublished}>
              {published ? 'Unpublish' : 'Publish'}
            </button>
          )}
        </div>
      </form>
      {confirming && (
        <Confirm
          title="Delete this video?"
          text={`“${film.title}” and its files will be deleted and taken out of every place. This cannot be undone.`}
          action="Delete"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false)
            void run(async () => {
              await api('DELETE', `admin/films/${film.id}`)
              onDeleted()
            }, 'Video deleted')
          }}
        />
      )}
    </>
  )
}
