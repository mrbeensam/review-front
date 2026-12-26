import { useState, type FormEvent, type InputHTMLAttributes } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { site } from '../data/site.ts'
import { api } from './api.ts'

export function Password({ label, hint, ...input }: { label: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const [shown, setShown] = useState(false)
  return (
    <div className="field">
      <label htmlFor={input.id}>{label}</label>
      <div className="password">
        <input {...input} type={shown ? 'text' : 'password'} required aria-describedby={hint ? `${input.id}-hint` : undefined} />
        <button type="button" className="icon-button" onClick={() => setShown(!shown)} aria-pressed={shown} aria-label={`Show ${label.toLowerCase()}`}>
          {shown ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
        </button>
      </div>
      {hint && <p className="hint" id={`${input.id}-hint`}>{hint}</p>}
    </div>
  )
}

/** Sign in, or with a setup code, create the login. */
export function AuthForm({ code, onDone }: { code?: string; onDone: () => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const creating = code !== undefined

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api('POST', creating ? 'auth/setup' : 'auth/login', { email, password, ...(creating && { code }) })
      onDone()
    } catch (failure) {
      setError((failure as Error).message)
      setBusy(false)
    }
  }

  return (
    <form className="auth" onSubmit={submit}>
      <div className="field">
        <label htmlFor="email">Email</label>
        <input id="email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
      </div>
      <Password
        id="password"
        label="Password"
        hint={creating ? 'At least 12 characters.' : undefined}
        autoComplete={creating ? 'new-password' : 'current-password'}
        minLength={creating ? 12 : undefined}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      <p className="error" role="alert">{error}</p>
      <button type="submit" className="button button--primary" disabled={busy}>
        {creating ? 'Create login' : 'Sign in'}
      </button>
    </form>
  )
}

export function AuthScreen({ code, needsLink, onDone }: { code?: string; needsLink: boolean; onDone: () => void }) {
  return (
    <main className="centre">
      <img src={site.logo.nav} alt="" width={64} height={64} />
      <h1>{needsLink || code !== undefined ? 'Create your login' : 'Sign in'}</h1>
      {needsLink ? (
        <p>Open the setup link printed by the server in its console. It is the only way to create the login.</p>
      ) : (
        <AuthForm code={code} onDone={onDone} />
      )}
    </main>
  )
}
