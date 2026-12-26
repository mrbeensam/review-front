import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { ChevronDown, ExternalLink } from 'lucide-react'
import { site as brand } from '../data/site.ts'
import { api, whenExpired, type Site } from './api.ts'
import { AuthForm, AuthScreen, Password } from './Auth.tsx'
import { Edit } from './Edit.tsx'
import { Places } from './Places.tsx'
import { AdminContext, Confirm, Dialog, useAdmin } from './ui.tsx'
import { useUploads } from './uploads.ts'
import { Videos } from './Videos.tsx'

// Read once, then taken out of the address so that it does not stay in the history.
const setupCode = /^#setup=([A-Za-z0-9_-]+)$/.exec(location.hash)?.[1]
if (setupCode) history.replaceState(null, '', location.pathname)

type Session = { state: 'loading' } | { state: 'out'; setup: boolean } | { state: 'in' }

export function App() {
  const [session, setSession] = useState<Session>({ state: 'loading' })
  const [failed, setFailed] = useState('')
  const check = useCallback(() => {
    api<{ setup: boolean; signedIn: boolean }>('GET', 'auth/state')
      .then(({ setup, signedIn }) => setSession(signedIn ? { state: 'in' } : { state: 'out', setup }))
      .catch((error: Error) => setFailed(error.message))
  }, [])
  useEffect(check, [check])

  if (failed) return <main className="centre"><p role="alert">{failed}</p></main>
  if (session.state === 'loading') return <main className="centre"><p role="status">Loading</p></main>
  if (session.state === 'out') {
    return (
      <AuthScreen
        code={session.setup ? setupCode : undefined}
        needsLink={session.setup && !setupCode}
        onDone={() => setSession({ state: 'in' })}
      />
    )
  }
  return <SignedIn onSignOut={() => setSession({ state: 'out', setup: false })} />
}

function ChangePassword({ onClose }: { onClose: () => void }) {
  const { site, announce } = useAdmin()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    try {
      await api('POST', 'admin/password', { current, next })
      announce('Password changed. Other sessions are signed out.')
      onClose()
    } catch (failure) {
      setError((failure as Error).message)
    }
  }
  return (
    <Dialog title="Change password" onDismiss={onClose}>
      <form onSubmit={submit}>
        <input type="email" autoComplete="username" value={site.email} readOnly hidden />
        <Password id="current" label="Current password" autoComplete="current-password" value={current} onChange={(event) => setCurrent(event.target.value)} />
        <Password id="next" label="New password" hint="At least 12 characters." autoComplete="new-password" minLength={12} value={next} onChange={(event) => setNext(event.target.value)} />
        <p className="error" role="alert">{error}</p>
        <div className="row row--end">
          <button type="button" className="button button--ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button--primary">
            Change password
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function Account({ onPassword, onSignOut }: { onPassword: () => void; onSignOut: () => void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (event: Event) => !box.current!.contains(event.target as Node) && setOpen(false)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [open])
  const choose = (action: () => void) => () => {
    setOpen(false)
    button.current!.focus()
    action()
  }
  return (
    <div
      className="account"
      ref={box}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return
        setOpen(false)
        button.current!.focus()
      }}
    >
      <button ref={button} type="button" className="bar__link" aria-expanded={open} aria-controls="account-menu" onClick={() => setOpen(!open)}>
        Account <ChevronDown aria-hidden />
      </button>
      <ul id="account-menu" hidden={!open}>
        <li><button type="button" onClick={choose(onPassword)}>Change password</button></li>
        <li><button type="button" onClick={choose(onSignOut)}>Sign out</button></li>
      </ul>
    </div>
  )
}

const hashNow = () => location.hash.slice(1) || 'videos'

function SignedIn({ onSignOut }: { onSignOut: () => void }) {
  const [site, setSite] = useState<Site | null>(null)
  const [expired, setExpired] = useState(false)
  const [message, setMessage] = useState('')
  const [screen, setScreen] = useState(hashNow)
  const [leaving, setLeaving] = useState<(() => void) | null>(null)
  const [changing, setChanging] = useState(false)
  const [problem, setProblem] = useState('')
  const dirty = useRef(false)
  const latest = useRef(0)
  const main = useRef<HTMLElement>(null)

  whenExpired(() => setExpired(true))

  const refresh = useCallback(async () => {
    const turn = ++latest.current
    const next = await api<Site>('GET', 'admin/site')
    // An older answer that arrives late is dropped.
    if (turn === latest.current) {
      setSite(next)
      setProblem('')
    }
  }, [])
  useEffect(() => void refresh().catch((error: Error) => setProblem(error.message)), [refresh])

  // While something is being prepared, the screen keeps itself up to date.
  const busy = site?.opening === 'updating' || !!site?.films.some((film) => film.status === 'processing')
  useEffect(() => {
    if (!busy || expired) return
    const timer = setInterval(() => void refresh().catch(() => {}), 1500)
    return () => clearInterval(timer)
  }, [busy, expired, refresh])

  const uploads = useUploads(site?.maxUploadMB ?? 0, refresh)
  const announce = useCallback((text: string) => {
    // Cleared first, so that the same words said twice are heard twice.
    setMessage('')
    setTimeout(() => setMessage(text), 50)
  }, [])
  const onDirty = useCallback((value: boolean) => {
    dirty.current = value
  }, [])

  /** Does it now, or first asks about unsaved changes. */
  const guarded = useCallback((action: () => void) => {
    if (dirty.current) setLeaving(() => action)
    else action()
  }, [])

  const shown = useRef(screen)
  useEffect(() => {
    const show = (next: string) => {
      dirty.current = false
      shown.current = next
      setScreen(next)
      scrollTo(0, 0)
      requestAnimationFrame(() => main.current?.querySelector('h1')?.focus())
    }
    const onHash = () => {
      const next = hashNow()
      if (next === shown.current) return
      if (!dirty.current) return show(next)
      // Stay put while asking.
      history.replaceState(null, '', `#${shown.current}`)
      setLeaving(() => () => {
        history.pushState(null, '', `#${next}`)
        show(next)
      })
    }
    const unload = (event: BeforeUnloadEvent) => dirty.current && event.preventDefault()
    window.addEventListener('hashchange', onHash)
    window.addEventListener('popstate', onHash)
    window.addEventListener('beforeunload', unload)
    return () => {
      window.removeEventListener('hashchange', onHash)
      window.removeEventListener('popstate', onHash)
      window.removeEventListener('beforeunload', unload)
    }
  }, [])

  const signOut = () =>
    guarded(() => {
      api('POST', 'admin/logout').then(onSignOut, (error: Error) => setProblem(error.message))
    })

  const filmId = /^film\/(.+)$/.exec(screen)?.[1]
  const film = site?.films.find((other) => other.id === filmId)
  const tab = screen === 'places' ? 'places' : 'videos'

  return (
    <>
      <a
        className="skip-link"
        href="#main"
        onClick={(event) => {
          event.preventDefault()
          main.current!.focus()
        }}
      >
        Skip to content
      </a>
      <header className="bar">
        <p className="bar__brand">
          <img src={brand.logo.nav} alt="" width={44} height={44} />
          <span>
            <span className="visually-hidden">{brand.brandName} </span>Admin
          </span>
        </p>
        <nav aria-label="Admin">
          <a className="bar__link" href="#videos" aria-current={tab === 'videos' ? 'page' : undefined}>Videos</a>
          <a className="bar__link" href="#places" aria-current={tab === 'places' ? 'page' : undefined}>Places</a>
        </nav>
        <div className="bar__end">
          <a className="bar__link" href="/" target="_blank" rel="noreferrer">
            View site <ExternalLink aria-hidden />
            <span className="visually-hidden">(opens in a new tab)</span>
          </a>
          {site && <Account onPassword={() => setChanging(true)} onSignOut={signOut} />}
        </div>
      </header>
      <main id="main" ref={main} tabIndex={-1}>
        <p className="error" role="alert">{problem}</p>
        {!site ? (
          <p role="status">Loading</p>
        ) : (
          <AdminContext.Provider value={{ site, uploads, refresh, announce }}>
            {screen === 'places' ? (
              <Places />
            ) : film ? (
              <Edit
                key={film.id}
                film={film}
                onDirty={onDirty}
                onDeleted={() => {
                  dirty.current = false
                  location.hash = 'videos'
                }}
              />
            ) : (
              <Videos />
            )}
            {changing && <ChangePassword onClose={() => setChanging(false)} />}
          </AdminContext.Provider>
        )}
      </main>
      <p className="visually-hidden" role="status">{message}</p>
      {leaving && (
        <Confirm
          title="Leave without saving?"
          text="The changes to this video have not been saved."
          action="Leave"
          onCancel={() => setLeaving(null)}
          onConfirm={() => {
            dirty.current = false
            setLeaving(null)
            leaving()
          }}
        />
      )}
      {expired && (
        // Laid over the screen, which stays as it was, unsaved text and all.
        <Dialog title="Sign in again">
          <p>Your session has ended. Anything you have typed is still here.</p>
          <AuthForm
            onDone={() => {
              setExpired(false)
              void refresh()
            }}
          />
        </Dialog>
      )}
    </>
  )
}
