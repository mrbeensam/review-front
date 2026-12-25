// Writes the per-film pages, 404 page, sitemap and robots.txt into dist/.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadEnv } from 'vite'
import { reviews } from '../src/data/reviews.ts'
import { site } from '../src/data/site.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const dist = join(root, 'dist')
const siteUrl = (loadEnv('production', root, 'VITE_').VITE_SITE_URL ?? '').replace(/\/+$/, '')
if (!siteUrl) console.warn('\nWARNING: VITE_SITE_URL is not set. Canonical URLs, social images, JSON-LD and sitemap.xml are left out.\n')

const template = readFileSync(join(dist, 'index.html'), 'utf8')
const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const absolute = (path) => new URL(path, `${siteUrl}/`).href
const tag = (attr, name, value) => `<meta ${attr}="${name}" content="${escape(value)}" />`

function page({ title, description, path, image, noindex, jsonLd }) {
  const head = []
  if (noindex) head.push(tag('name', 'robots', 'noindex'))
  if (siteUrl && path !== null) {
    head.push(`<link rel="canonical" href="${escape(absolute(path))}" />`, tag('property', 'og:url', absolute(path)))
  }
  if (siteUrl) head.push(tag('property', 'og:image', absolute(image)), tag('name', 'twitter:image', absolute(image)))
  head.push(tag('name', 'twitter:title', title), tag('name', 'twitter:description', description))
  if (jsonLd) head.push(`<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`)
  return template
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escape(title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, (_m, a, b) => a + escape(description) + b)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, (_m, a, b) => a + escape(title) + b)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, (_m, a, b) => a + escape(description) + b)
    .replace('</head>', () => `  ${head.join('\n    ')}\n  </head>`)
}

/** Social images must be JPEG or PNG; prepare-media writes a .jpg beside every .webp poster. */
function shareImage(thumbnail) {
  const candidate = thumbnail.replace(/\.webp$/i, '.jpg')
  return /\.(jpe?g|png)$/i.test(candidate) && existsSync(join(root, 'public', candidate)) ? candidate : '/branding/og.jpg'
}

const home = { title: site.brandName, description: site.description, path: '/', image: '/branding/og.jpg' }
writeFileSync(join(dist, 'index.html'), page(home))
writeFileSync(join(dist, '404.html'), page({ ...home, path: null, noindex: true }))

const listed = ['/']
for (const review of reviews) {
  const path = `/review/${review.id}`
  const description = review.description ?? site.description
  const image = shareImage(review.thumbnail)
  const jsonLd = !review.placeholder && siteUrl
    ? {
        '@context': 'https://schema.org',
        '@type': 'VideoObject',
        name: review.title,
        description,
        thumbnailUrl: absolute(image),
        duration: `PT${Math.round(review.duration)}S`,
        ...(review.publishedAt && { uploadDate: review.publishedAt }),
        ...(review.source.type === 'file'
          ? { contentUrl: absolute(review.source.src) }
          : {
              embedUrl: review.source.provider === 'youtube'
                ? `https://www.youtube.com/embed/${review.source.id}`
                : `https://player.vimeo.com/video/${review.source.id}`,
            }),
      }
    : null
  mkdirSync(join(dist, 'review', review.id), { recursive: true })
  writeFileSync(
    join(dist, 'review', review.id, 'index.html'),
    page({ title: `${review.title} — ${site.brandName}`, description, path, image, noindex: review.placeholder, jsonLd }),
  )
  if (!review.placeholder) listed.push(path)
}

writeFileSync(join(dist, 'robots.txt'), `User-agent: *\nAllow: /\n${siteUrl ? `Sitemap: ${siteUrl}/sitemap.xml\n` : ''}`)
if (siteUrl) {
  writeFileSync(
    join(dist, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${listed
      .map((path) => `  <url><loc>${escape(absolute(path))}</loc></url>`)
      .join('\n')}\n</urlset>\n`,
  )
}
console.log(`postbuild: ${reviews.length} film pages, 404.html, robots.txt${siteUrl ? ', sitemap.xml' : ''}`)
