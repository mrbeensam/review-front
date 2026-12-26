// Runs the site, the admin area and the storage: npm start.
import { existsSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { join } from 'node:path'
import { api } from './api.ts'
import { checkSession, offerSetup } from './auth.ts'
import { config } from './config.ts'
import { HttpError } from './errors.ts'
import { remove } from './files.ts'
import { stopAll } from './ffmpeg.ts'
import { cookieToken, sendJson } from './http.ts'
import { resume } from './media.ts'
import { mayServeOpening, openOpening } from './opening.ts'
import { notFound, openPages, sendPage } from './pages.ts'
import { sendFile } from './static.ts'
import { filmById, openStore } from './store.ts'

const IMMUTABLE = 'public, max-age=31536000, immutable'
const ADMIN_POLICY = [
  "default-src 'self'", "img-src 'self'", "media-src 'self'", "style-src 'self'", "script-src 'self'", "font-src 'self'",
  "connect-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ')

/** Uploaded media. Drafts are for the administrator alone. */
async function media(req: IncomingMessage, res: ServerResponse, path: string) {
  const relative = path.slice('/media/'.length)
  const opening = /^opening\/([a-f0-9]{16})\/(?:(?:atlas|rush)-(?:large|small)\.mp4|atlas\.jpg)$/.exec(relative)
  if (opening) return mayServeOpening(opening[1]) && sendFile(req, res, config.media, relative, IMMUTABLE)
  const match = /^([a-z0-9-]+)\/(film\.mp4|preview\.mp4|poster-[a-f0-9]+\.(?:webp|jpg)|captions-[a-f0-9]+\.vtt)$/.exec(relative)
  const film = match && filmById(match[1])
  if (!film) return false
  if (film.status === 'published') return sendFile(req, res, config.media, relative, IMMUTABLE)
  if (!(await checkSession(cookieToken(req)))) return false
  return sendFile(req, res, config.media, relative, 'private, no-cache')
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  const url = new URL(`http://server${req.url}`)
  if (url.pathname.startsWith('/api/')) return api(req, res, url)
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'That is not allowed here.')

  let path: string
  try {
    path = decodeURIComponent(url.pathname)
  } catch {
    throw new HttpError(400, 'That address could not be read.')
  }
  if (path === '/admin' || path === '/admin/') {
    res.setHeader('Content-Security-Policy', ADMIN_POLICY)
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Robots-Tag', 'noindex')
    if (await sendFile(req, res, config.dist, 'admin.html', 'no-cache')) return
  }
  if (sendPage(req, res, path)) return
  if (path.startsWith('/media/')) {
    if (await media(req, res, path)) return
  } else if (!path.endsWith('.html')) {
    // Built pages are not sent as files: they would show the bundled films, whatever has been removed since.
    const cache = path.startsWith('/assets/') ? IMMUTABLE : 'public, max-age=86400, stale-while-revalidate=604800'
    if (await sendFile(req, res, config.dist, path.slice(1), cache)) return
  }
  notFound(req, res)
}

/** A request whose body is still arriving after this long is dropped, unless it is an upload. */
const BODY_TIME = 30_000

const server = createServer((req, res) => {
  if (Number(req.headers['content-length'] ?? 0) > 0 || req.headers['transfer-encoding']) {
    const slow = setTimeout(() => !req.complete && req.destroy(), BODY_TIME)
    req.once('upload', () => clearTimeout(slow))
    res.once('finish', () => req.complete && clearTimeout(slow))
  }
  handle(req, res).catch((error: unknown) => {
    const known = error instanceof HttpError
    if (!known) console.error(`${req.method} ${req.url?.split('?')[0]}:`, error)
    if (res.headersSent) return void res.destroy()
    const status = known ? error.status : 500
    // Someone who may not send a body is not left sending it.
    const close = status === 401 || status === 403 ? { Connection: 'close' } : undefined
    sendJson(res, status, { error: known ? error.message : 'Something went wrong on the server.' }, close)
  })
})
server.headersTimeout = 20_000
// No overall limit on a request, which would cut off a slow upload; a silent connection is closed.
server.requestTimeout = 0
server.timeout = 120_000

openPages()
if (!existsSync(join(config.dist, 'admin.html'))) throw new Error('The admin area has not been built. Run "npm run build" first.')
await openStore()
for (const left of await readdir(config.temporary)) await remove(join(config.temporary, left))
await openOpening()
resume()

server.listen(config.port, config.host, () => {
  console.log(`NFSkills is running at http://${config.host}:${config.port} (admin at /admin)`)
  void offerSetup()
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    stopAll()
    server.close()
    setTimeout(() => process.exit(0), 200)
  })
}
