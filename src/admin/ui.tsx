import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Film as FilmIcon, Upload as UploadIcon } from 'lucide-react'
import { api, type Film, type Site } from './api.ts'
import type { Uploads } from './uploads.ts'

export interface Admin {
  site: Site
  uploads: Uploads
  refresh: () => Promise<unknown>
  /** Says something to a screen reader, politely. */
  announce: (message: string) => void
}

export const AdminContext = createContext<Admin | null>(null)
export const useAdmin = () => useContext(AdminContext)!

export const STATUS = { processing: 'Preparing', draft: 'Draft', published: 'Published', failed: 'Could not be prepared' }

/** A native modal dialog. Focus goes back where it was when it closes. Without onDismiss it cannot be closed. */
export function Dialog({ title, onDismiss, children, className = '' }: { title: string; onDismiss?: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const node = ref.current!
    const before = document.activeElement as HTMLElement | null
    node.showModal()
    return () => {
      node.close()
      if (before?.isConnected) before.focus()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className={`dialog ${className}`}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault()
        onDismiss?.()
      }}
      // The browser closes it regardless on a second Escape.
      onClose={() => {
        if (ref.current?.open) return
        if (onDismiss) onDismiss()
        else ref.current?.showModal()
      }}
    >
      <h2 id={id}>{title}</h2>
      {children}
    </dialog>
  )
}

export function Confirm({ title, text, action, onConfirm, onCancel }: { title: string; text: string; action: string; onConfirm: () => void; onCancel: () => void }) {
  return (
    <Dialog title={title} onDismiss={onCancel}>
      <p>{text}</p>
      <div className="row row--end">
        <button type="button" className="button button--ghost" onClick={onCancel} autoFocus>
          Cancel
        </button>
        <button type="button" className="button button--primary" onClick={onConfirm}>
          {action}
        </button>
      </div>
    </Dialog>
  )
}

export function Thumb({ film }: { film: Film }) {
  return (
    <span className="thumb" aria-hidden>
      {film.thumbnail ? <img src={film.thumbnail} alt="" loading="lazy" /> : <FilmIcon />}
    </span>
  )
}

export function FileButton({ label, accept, multiple, primary, onFiles }: { label: ReactNode; accept: string; multiple?: boolean; primary?: boolean; onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button type="button" className={`button button--${primary ? 'primary' : 'ghost'}`} onClick={() => input.current!.click()}>
        {label}
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        hidden
        onChange={(event) => {
          const files = [...(event.target.files ?? [])]
          event.target.value = ''
          if (files.length) onFiles(files)
        }}
      />
    </>
  )
}

export const FILM_TYPES = 'video/mp4,video/quicktime,video/webm,.mp4,.m4v,.mov,.webm,.mkv,.avi'

export function DropArea({ onFiles }: { onFiles: (files: File[]) => void }) {
  const [over, setOver] = useState(false)
  return (
    <div
      className={`drop ${over ? 'is-over' : ''}`}
      onDragOver={(event) => {
        event.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault()
        setOver(false)
        onFiles([...event.dataTransfer.files])
      }}
    >
      <UploadIcon aria-hidden />
      <p>Drop films here, or</p>
      <FileButton primary multiple accept={FILM_TYPES} label="Upload videos" onFiles={onFiles} />
    </div>
  )
}

/** Each upload from first byte to ready film. */
export function UploadList() {
  const { site, uploads, refresh, announce } = useAdmin()
  const rows = uploads.items.map((item) => {
    const film = site.films.find((other) => other.id === item.filmId)
    const failed = item.state === 'failed' || film?.status === 'failed'
    const status =
      item.state === 'failed' ? 'Upload failed'
      : item.state === 'waiting' ? 'Waiting'
      : item.state === 'sending' ? (item.percent < 100 ? 'Uploading' : 'Checking')
      : !film ? 'Removed'
      : film.status === 'processing' ? 'Preparing'
      : film.status === 'failed' ? 'Could not be prepared'
      : 'Ready'
    return { item, film, failed, status, error: item.error ?? film?.error }
  })

  // Said once for each step, not for each percent.
  const said = useRef(new Map<number, string>())
  useEffect(() => {
    for (const { item, status, error } of rows) {
      if (said.current.get(item.key) === status) continue
      if (said.current.has(item.key) || status !== 'Removed') announce(`${item.file.name}: ${status}${error ? `. ${error}` : ''}`)
      said.current.set(item.key, status)
    }
  })

  if (!rows.length) return null
  return (
    <ul className="uploads" aria-label="Uploads">
      {rows.map(({ item, film, failed, status, error }) => (
        <li key={item.key} className={failed ? 'is-failed' : ''}>
          <div className="uploads__name">
            <strong>{item.file.name}</strong>
            <span>
              {status}
              {status === 'Uploading' && ` ${item.percent}%`}
            </span>
            {failed && <span className="error">{error}</span>}
          </div>
          {item.state === 'sending' && <progress max={100} value={item.percent} aria-label={`Uploading ${item.file.name}`} />}
          <div className="row">
            {failed && (item.state === 'failed' ? item.retry : true) && (
              <button
                type="button"
                className="button button--ghost"
                onClick={() => {
                  if (item.state === 'failed') uploads.again(item.key)
                  else void api('POST', `admin/films/${film!.id}/retry`).then(refresh)
                }}
              >
                Try again
              </button>
            )}
            {item.state !== 'sending' && (
              <button type="button" className="button button--ghost" onClick={() => uploads.dismiss(item.key)} aria-label={`Dismiss ${item.file.name}`}>
                Dismiss
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}
