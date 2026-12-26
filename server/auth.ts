import { createHash, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { config } from './config.ts'
import { HttpError } from './errors.ts'
import { oneAtATime, readJson, writeJson } from './files.ts'

const derive = promisify(scrypt) as (password: string, salt: Buffer, length: number, options: ScryptOptions) => Promise<Buffer>
const cost: ScryptOptions = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
const DAY = 86_400_000
export const SESSION_DAYS = 30
const IDLE_DAYS = 7

export const authFile = join(config.storage, 'auth.json')
export const sessionsFile = join(config.storage, 'sessions.json')

interface Login {
  email: string
  salt: string
  hash: string
}
interface Session {
  created: number
  seen: number
}
type Sessions = Record<string, Session>

const sha = (text: string) => createHash('sha256').update(text).digest()
const same = (a: string, b: string) => timingSafeEqual(sha(a), sha(b))

export const login = () => readJson<Login>(authFile)

async function hashed(email: string, password: string): Promise<Login> {
  const salt = randomBytes(16)
  return { email, salt: salt.toString('base64'), hash: (await derive(password, salt, 64, cost)).toString('base64') }
}

/** The same work and the same answer whichever of the two is wrong. */
export async function checkLogin(email: string, password: string) {
  const stored = await login()
  if (!stored) return false
  const given = await derive(password, Buffer.from(stored.salt, 'base64'), 64, cost)
  const passwordRight = timingSafeEqual(given, Buffer.from(stored.hash, 'base64'))
  const emailRight = same(email.toLowerCase(), stored.email.toLowerCase())
  return passwordRight && emailRight
}

// Sessions are kept by the hash of their token, so the file alone signs nobody in.
const alive = (session: Session, now: number) => now - session.seen < IDLE_DAYS * DAY && now - session.created < SESSION_DAYS * DAY

async function sessions() {
  const all = (await readJson<Sessions>(sessionsFile)) ?? {}
  const now = Date.now()
  return Object.fromEntries(Object.entries(all).filter(([, session]) => alive(session, now)))
}

export function startSession() {
  return oneAtATime(async () => {
    const token = randomBytes(32).toString('base64url')
    const now = Date.now()
    await writeJson(sessionsFile, { ...(await sessions()), [sha(token).toString('hex')]: { created: now, seen: now } })
    return token
  })
}

export async function checkSession(token: string | undefined) {
  if (!token || !(await login())) return false
  const key = sha(token).toString('hex')
  const session = (await sessions())[key]
  if (!session) return false
  if (Date.now() - session.seen > 60_000) {
    await oneAtATime(async () => {
      const all = await sessions()
      if (all[key]) await writeJson(sessionsFile, { ...all, [key]: { ...all[key], seen: Date.now() } })
    })
  }
  return true
}

export function endSession(token: string) {
  return oneAtATime(async () => {
    const all = await sessions()
    delete all[sha(token).toString('hex')]
    await writeJson(sessionsFile, all)
  })
}

export async function changePassword(password: string, keep: string) {
  const next = await hashed((await login())!.email, password)
  await oneAtATime(async () => {
    const key = sha(keep).toString('hex')
    const all = await sessions()
    await writeJson(sessionsFile, all[key] ? { [key]: all[key] } : {})
    await writeJson(authFile, next)
  })
}

/** At most `each` failures from one address and `total` altogether within the window. */
export function limiter(each = 5, total = 30, window = 15 * 60_000) {
  let attempts: { address: string; at: number }[] = []
  return (address: string) => {
    const now = Date.now()
    attempts = attempts.filter((attempt) => now - attempt.at < window)
    const own = attempts.filter((attempt) => attempt.address === address)
    if (own.length >= each || attempts.length >= total) {
      const oldest = own.length >= each ? own[0] : attempts[0]
      const minutes = Math.ceil((oldest.at + window - now) / 60_000)
      throw new HttpError(429, `Too many attempts. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`)
    }
    // Counted before it is checked, so that attempts made at once cannot slip past together.
    const attempt = { address, at: now }
    attempts.push(attempt)
    return () => (attempts = attempts.filter((other) => other !== attempt))
  }
}

let setupCode: string | null = null

/** While there is no login, the one link that can create it is printed on the server's console. */
export async function offerSetup() {
  if (setupCode || (await login())) return
  // Looked at again: another request may have printed one while this one waited.
  if (setupCode) return
  setupCode = randomBytes(18).toString('base64url')
  const host = config.host === '0.0.0.0' || config.host === '::' ? 'localhost' : config.host
  console.log(`\nCreate the admin login (this link works once):\n  ${config.siteUrl || `http://${host}:${config.port}`}/admin#setup=${setupCode}\n`)
}

export async function createLogin(code: string, email: string, password: string) {
  const stored = await hashed(email, password)
  await oneAtATime(async () => {
    if (!setupCode || !same(code, setupCode) || (await login())) throw new HttpError(403, 'This setup link is not valid. Use the newest one printed by the server.')
    await writeJson(authFile, stored)
    await writeJson(sessionsFile, {})
    setupCode = null
  })
}

export const setupCodeMatches = (code: string) => !!setupCode && same(code, setupCode)
