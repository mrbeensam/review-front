// Writes the per-film pages, 404 page, sitemap and robots.txt into dist/.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadEnv } from 'vite'
import { reviews } from '../src/data/reviews.ts'
import { filmPage, homePage, notFoundPage, renderPage, robots, shareImage, sitemap } from './lib/page.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const dist = join(root, 'dist')
const siteUrl = (loadEnv('production', root, 'VITE_').VITE_SITE_URL ?? '').replace(/\/+$/, '')
if (!siteUrl) console.warn('\nWARNING: VITE_SITE_URL is not set. Canonical URLs, social images, JSON-LD and sitemap.xml are left out.\n')

const template = readFileSync(join(dist, 'index.html'), 'utf8')
// The server writes its own pages from the untouched template, which lies outside what is served.
mkdirSync(join(root, 'dist-server'), { recursive: true })
writeFileSync(join(root, 'dist-server', 'index.html'), template)

writeFileSync(join(dist, 'index.html'), renderPage(template, siteUrl, homePage))
writeFileSync(join(dist, '404.html'), renderPage(template, siteUrl, notFoundPage))

const inPublic = (path) => existsSync(join(root, 'public', path))
for (const review of reviews) {
  mkdirSync(join(dist, 'review', review.id), { recursive: true })
  writeFileSync(
    join(dist, 'review', review.id, 'index.html'),
    renderPage(template, siteUrl, filmPage(siteUrl, review, shareImage(review.thumbnail, inPublic))),
  )
}

writeFileSync(join(dist, 'robots.txt'), robots(siteUrl))
if (siteUrl) writeFileSync(join(dist, 'sitemap.xml'), sitemap(siteUrl, reviews))
console.log(`postbuild: ${reviews.length} film pages, 404.html, robots.txt${siteUrl ? ', sitemap.xml' : ''}`)
