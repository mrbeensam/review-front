// The head of each page, the sitemap and robots.txt: shared by the static build and the server.
import type { Review } from '../../src/data/reviews.ts'
import { site } from '../../src/data/site.ts'

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
export const escape = (text: string) => text.replace(/[&<>"]/g, (c) => entities[c])
/** JSON that cannot close the script element it is written into. */
export const scriptJson = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c')

const absolute = (siteUrl: string, path: string) => new URL(path, `${siteUrl}/`).href
const tag = (attr: string, name: string, value: string) => `<meta ${attr}="${name}" content="${escape(value)}" />`

export interface Page {
  title: string
  description: string
  path: string | null
  image: string
  noindex?: boolean
  jsonLd?: object | null
}

export function renderPage(template: string, siteUrl: string, { title, description, path, image, noindex, jsonLd }: Page) {
  const head: string[] = []
  if (noindex) head.push(tag('name', 'robots', 'noindex'))
  if (siteUrl && path !== null) {
    head.push(`<link rel="canonical" href="${escape(absolute(siteUrl, path))}" />`, tag('property', 'og:url', absolute(siteUrl, path)))
  }
  if (siteUrl) head.push(tag('property', 'og:image', absolute(siteUrl, image)), tag('name', 'twitter:image', absolute(siteUrl, image)))
  head.push(tag('name', 'twitter:title', title), tag('name', 'twitter:description', description))
  if (jsonLd) head.push(`<script type="application/ld+json">${scriptJson(jsonLd)}</script>`)
  return template
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escape(title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, (_m, a, b) => a + escape(description) + b)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, (_m, a, b) => a + escape(title) + b)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, (_m, a, b) => a + escape(description) + b)
    .replace('</head>', () => `  ${head.join('\n    ')}\n  </head>`)
}

export const homePage: Page = { title: site.brandName, description: site.description, path: '/', image: '/branding/og.jpg' }
export const notFoundPage: Page = { ...homePage, path: null, noindex: true }

/** Social images must be JPEG or PNG; a .jpg is made beside every .webp poster. */
export function shareImage(thumbnail: string, exists: (path: string) => boolean) {
  const candidate = thumbnail.replace(/\.webp$/i, '.jpg')
  return /\.(jpe?g|png)$/i.test(candidate) && exists(candidate) ? candidate : homePage.image
}

export function filmPage(siteUrl: string, review: Review, image: string): Page {
  const description = review.description ?? site.description
  const jsonLd = !review.placeholder && siteUrl
    ? {
        '@context': 'https://schema.org',
        '@type': 'VideoObject',
        name: review.title,
        description,
        thumbnailUrl: absolute(siteUrl, image),
        duration: `PT${Math.round(review.duration)}S`,
        ...(review.publishedAt && { uploadDate: review.publishedAt }),
        ...(review.source.type === 'file'
          ? { contentUrl: absolute(siteUrl, review.source.src) }
          : {
              embedUrl: review.source.provider === 'youtube'
                ? `https://www.youtube.com/embed/${review.source.id}`
                : `https://player.vimeo.com/video/${review.source.id}`,
            }),
      }
    : null
  return { title: `${review.title} — ${site.brandName}`, description, path: `/review/${review.id}`, image, noindex: review.placeholder, jsonLd }
}

export const robots = (siteUrl: string, disallow: string[] = []) =>
  `User-agent: *\n${disallow.map((path) => `Disallow: ${path}\n`).join('')}Allow: /\n${siteUrl ? `Sitemap: ${siteUrl}/sitemap.xml\n` : ''}`

/** Home and every film that is not a placeholder. */
export const sitemap = (siteUrl: string, reviews: Review[]) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['/', ...reviews.filter((r) => !r.placeholder).map((r) => `/review/${r.id}`)]
    .map((path) => `  <url><loc>${escape(absolute(siteUrl, path))}</loc></url>`)
    .join('\n')}\n</urlset>\n`
