// The public pages, written with the published films in them.
import { existsSync, readFileSync, statSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { gzipSync } from 'node:zlib'
import { filmPage, homePage, notFoundPage, renderPage, robots, scriptJson, shareImage, sitemap, type Page } from '../scripts/lib/page.ts'
import type { SiteData } from '../src/utils/films.ts'
import { config } from './config.ts'
import { fileOf } from './media.ts'
import { openingFolder } from './opening.ts'
import { acceptsGzip } from './static.ts'
import { publishedFilms, read } from './store.ts'

let template = { changed: 0, html: '' }

/** Read again after a new build, whose pages name new files. */
function readTemplate() {
  const changed = statSync(config.template).mtimeMs
  if (changed !== template.changed) template = { changed, html: readFileSync(config.template, 'utf8') }
  return template.html
}

export function openPages() {
  if (!existsSync(config.template)) throw new Error('The site has not been built. Run "npm run build" first.')
  readTemplate()
}

function siteData(): SiteData {
  const films = publishedFilms()
  const published = new Set(films.map((film) => film.id))
  const places = Object.fromEntries(Object.entries(read().places).map(([place, ids]) => [place, ids.filter((id) => published.has(id))]))
  return { films, places, opening: openingFolder() }
}

function send(req: IncomingMessage, res: ServerResponse, status: number, type: string, text: string) {
  const zip = acceptsGzip(req)
  const body = zip ? gzipSync(text) : Buffer.from(text)
  res.writeHead(status, {
    'Content-Type': `${type}; charset=utf-8`,
    'Cache-Control': 'no-cache',
    'Content-Length': body.length,
    Vary: 'Accept-Encoding',
    ...(zip && { 'Content-Encoding': 'gzip' }),
  })
  res.end(req.method === 'HEAD' ? undefined : body)
}

function page(req: IncomingMessage, res: ServerResponse, status: number, head: Page) {
  const data = `<script type="application/json" id="site-data">${scriptJson(siteData())}</script>`
  const html = renderPage(readTemplate(), config.siteUrl, head).replace('</head>', () => `  ${data}\n  </head>`)
  send(req, res, status, 'text/html', html)
}

export const notFound = (req: IncomingMessage, res: ServerResponse) => page(req, res, 404, notFoundPage)

/** Answers if the address is one of the site's own pages. */
export function sendPage(req: IncomingMessage, res: ServerResponse, path: string) {
  const film = /^\/review\/([^/]+)\/?$/.exec(path)
  if (path === '/') page(req, res, 200, homePage)
  else if (path === '/index.html') res.writeHead(301, { Location: '/' }).end()
  else if (film) {
    const review = publishedFilms().find((other) => other.id === film[1])
    const exists = (address: string) => {
      const file = fileOf(address)
      return !!file && existsSync(file)
    }
    if (review) page(req, res, 200, filmPage(config.siteUrl, review, shareImage(review.thumbnail, exists)))
    else notFound(req, res)
  } else if (path === '/robots.txt') send(req, res, 200, 'text/plain', robots(config.siteUrl, ['/admin']))
  else if (path === '/sitemap.xml' && config.siteUrl) send(req, res, 200, 'application/xml', sitemap(config.siteUrl, publishedFilms()))
  else return false
  return true
}
