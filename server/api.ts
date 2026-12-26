import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { places } from '../src/data/places.ts'
import { resolvePlaces } from '../src/utils/films.ts'
import * as auth from './auth.ts'
import { config } from './config.ts'
import { HttpError } from './errors.ts'
import { randomId, remove } from './files.ts'
import * as films from './films.ts'
import { address, cookieToken, readBody, readJsonBody, receiveFile, sameOrigin, sendJson, sessionCookie } from './http.ts'
import { posterFromImage, posterFromMoment } from './media.ts'
import { openingStatus } from './opening.ts'
import { filmById, publishedFilms, read } from './store.ts'
import * as check from './validate.ts'

const signInLimit = auth.limiter()
const setupLimit = auth.limiter()

async function signIn(req: IncomingMessage, res: ServerResponse) {
  const token = await auth.startSession()
  sendJson(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, token, auth.SESSION_DAYS * 86_400) })
}

/** The only routes that do not need a session. */
async function open(req: IncomingMessage, res: ServerResponse, route: string) {
  if (route === 'GET /api/auth/state') {
    await auth.offerSetup()
    return sendJson(res, 200, { setup: !(await auth.login()), signedIn: await auth.checkSession(cookieToken(req)) })
  }
  if (route === 'POST /api/auth/login') {
    const succeeded = signInLimit(address(req))
    const body = await readJsonBody(req)
    if (!(await auth.checkLogin(check.password(body.email).trim(), check.password(body.password)))) {
      throw new HttpError(401, 'That email and password do not match.')
    }
    succeeded()
    return signIn(req, res)
  }
  if (route === 'POST /api/auth/setup') {
    const succeeded = setupLimit(address(req))
    const body = await readJsonBody(req)
    const code = typeof body.code === 'string' ? body.code : ''
    if (!auth.setupCodeMatches(code)) throw new HttpError(403, 'This setup link is not valid. Use the newest one printed by the server.')
    succeeded()
    await auth.createLogin(code, check.email(body.email), check.newPassword(body.password))
    return signIn(req, res)
  }
  throw new HttpError(404, 'There is nothing here.')
}

async function overview() {
  const published = publishedFilms()
  const shown = resolvePlaces(published, read().places)
  return {
    email: (await auth.login())!.email,
    maxUploadMB: config.maxUploadMB,
    films: read().films,
    places: read().places,
    /** What each place shows on the page now. */
    shown: Object.fromEntries(places.map((place) => [place.id, shown[place.id].map((film) => film.id)])),
    opening: openingStatus(),
  }
}

/** Takes the body into a temporary file, hands it over, and clears up. */
async function withUpload<T>(req: IncomingMessage, limit: number | undefined, use: (file: string) => Promise<T>) {
  const file = join(config.temporary, randomId())
  await receiveFile(req, file, limit)
  try {
    return await use(file)
  } finally {
    await remove(file)
  }
}

async function admin(req: IncomingMessage, res: ServerResponse, url: URL, route: string, token: string) {
  const done = () => sendJson(res, 200, { ok: true })
  switch (route) {
    case 'GET /api/admin/site':
      return sendJson(res, 200, await overview())
    case 'POST /api/admin/logout':
      await auth.endSession(token)
      return sendJson(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, '', 0) })
    case 'POST /api/admin/password': {
      const succeeded = signInLimit(address(req))
      const body = await readJsonBody(req)
      const email = (await auth.login())!.email
      // Not 401: the session is fine, only the typed password is not.
      if (!(await auth.checkLogin(email, check.password(body.current)))) throw new HttpError(403, 'The current password is not right.')
      succeeded()
      await auth.changePassword(check.newPassword(body.next), token)
      return done()
    }
    case 'POST /api/admin/films': {
      req.emit('upload')
      const id = await withUpload(req, undefined, (file) => films.addFilm(file, url.searchParams.get('name') ?? '', url.searchParams.get('place')))
      return sendJson(res, 201, { id })
    }
    case 'POST /api/admin/placeholders/remove':
      await films.removePlaceholders()
      return done()
  }

  const place = /^PUT \/api\/admin\/places\/([a-z]+)$/.exec(route)
  if (place) {
    await films.setPlace(place[1], (await readJsonBody(req)).ids)
    return done()
  }

  const match = /^(\w+) \/api\/admin\/films\/([a-z0-9-]+)(?:\/([a-z-]+))?$/.exec(route)
  const film = match && filmById(match[2])
  if (!match) throw new HttpError(404, 'There is nothing here.')
  if (!film) throw new HttpError(404, 'That film no longer exists.')
  const ready = () => {
    if (film.status !== 'draft' && film.status !== 'published') throw new HttpError(409, 'This film is not ready yet.')
  }
  switch (`${match[1]} ${match[3] ?? ''}`) {
    case 'PATCH ':
      await films.updateFilm(film.id, await readJsonBody(req))
      break
    case 'DELETE ':
      await films.deleteFilm(film.id)
      break
    case 'POST publish':
      await films.setStatus(film.id, 'draft', 'published')
      break
    case 'POST unpublish':
      await films.setStatus(film.id, 'published', 'draft')
      break
    case 'POST retry':
      await films.retry(film.id)
      break
    case 'POST move':
      await films.moveFilm(film.id, (await readJsonBody(req)).to)
      break
    case 'PUT poster':
      ready()
      req.emit('upload')
      await withUpload(req, Math.min(15, config.maxUploadMB) * (1 << 20), (file) => posterFromImage(film, file))
      break
    case 'POST poster-moment':
      ready()
      await posterFromMoment(film, check.seconds((await readJsonBody(req)).seconds, film.duration))
      break
    case 'PUT captions':
      await films.setCaptions(film.id, await readBody(req))
      break
    case 'DELETE captions':
      await films.setCaptions(film.id, null)
      break
    default:
      throw new HttpError(404, 'There is nothing here.')
  }
  return done()
}

export async function api(req: IncomingMessage, res: ServerResponse, url: URL) {
  const route = `${req.method} ${url.pathname}`
  const changes = req.method !== 'GET' && req.method !== 'HEAD'
  const guarded = url.pathname === '/api/admin' || url.pathname.startsWith('/api/admin/')
  // The one place that asks for a session, before anything is routed.
  const token = cookieToken(req)
  if (guarded && !(await auth.checkSession(token))) throw new HttpError(401, 'Sign in to continue.')
  if (changes && !sameOrigin(req)) throw new HttpError(403, 'That request did not come from this site.')
  return guarded ? admin(req, res, url, route, token!) : open(req, res, route)
}
