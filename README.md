# NFSkills

A static video-review landing page (Vite, React, TypeScript, GSAP). Visual direction, logo rules and the opening: `docs/DESIGN.md`.
The films in the repository are **placeholders**: abstract light studies.

## Run

Needs Node 24 and npm.

```sh
npm install
npm run dev       # http://localhost:5173
npm run build     # type check, build, per-film pages -> dist/
npm run preview   # serve dist/ on http://localhost:4173
npm test          # build, then end-to-end tests in the installed Chrome and Edge, side by side
```

`BROWSERS=chrome npm test` (PowerShell: `$env:BROWSERS='chrome'; npm test`) runs one browser.

## Logo and opening

- The logo is `public/branding/nfskills-original.png` (640×640) and is used as supplied. After replacing it, run `npm run brand`: it makes the nav, footer, favicon and touch-icon copies and traces the shapes the opening cuts into its plate (`src/animations/opening/logo-shapes.json`). The tracing is tuned to this artwork's colours and layout (`scripts/lib/logo-shapes.mjs`), and the camera path to its shapes (`src/animations/opening/camera.ts`).
- The opening is WebGL (three.js), loaded only when it plays. It plays on every arrival and reload of the home page. Phases, look and the exceptions: `docs/DESIGN.md`.
- Quality is chosen at the start and only steps down. **High:** up to 1.5× pixel ratio, 4× anti-aliasing, bloom, depth of field, motion blur. **Medium** (where phones start): 1.15×, 2×, bloom, motion blur. **Low:** 0.8×, none of these. To hold one for measuring, set `window.__quality` before the page's script runs.
- A larger or vector original from the designer would allow a sharper resting size on high-density screens; today it is capped at 640 CSS px.

## Films in the opening

`npm run media` builds these into `public/videos/opening/` from the first nine films by `order`, and rebuilds them when those films, their order or the timings change. Run it and commit the results whenever films change. Fewer than nine films repeat.

| File | Used | Now |
|---|---|---|
| `atlas-large.mp4` | walls on desktop: 3×3 grid, 2562×1440 | 3.66 MB |
| `rush-large.mp4` | the rush on desktop: 1280×720 pictures, stacked in pairs | 1.40 MB |
| `atlas-small.mp4` | walls on phones and low-memory devices, 1920×1080 | 1.42 MB |
| `rush-small.mp4` | the rush there, 640×360 pictures | 0.34 MB |
| `atlas.jpg` | first still | 0.04 MB |

So about 5.1 MB on desktop and 1.8 MB on phones, plus about 150 KB (gzip) of 3D code. They stream while the opening runs. With Data Saver on, no opening video is fetched and the posters are used.

## Add a real review

1. Get the person's permission to publish their film, name and words.
2. Export it as **H.264 video with AAC audio in an .mp4** (long side 1920 px or less). Phone `.mov` files are often HEVC, which many browsers cannot play.
3. Copy it to `public/videos/reviews/`, with a short lowercase name such as `anna-kitchen.mp4`.
4. Run `npm run media`. It makes the muted preview loop and the posters if they are missing, and prints a starting entry.
5. Paste that entry into the `reviews` array in `src/data/reviews.ts`. Fill in `title` and `order`. Add only what is true: `reviewerName`, `designation`, `quotation`, `description`, `categories`, `publishedAt` (needed for search engines), `featured`. Leave out what you do not have; nothing is shown for a missing field.
6. Captions: put a WebVTT file in `public/captions/` and add `captions: [{ src: '/captions/anna-kitchen.vtt', srclang: 'en', label: 'English' }]`. Add `transcript` if you have one.
7. Delete the placeholder entries (and their files) as real films arrive.
8. `npm run dev` to check, then `npm run build`.

If you replace a film but keep its file name, delete its preview and posters first so they are made again.

A YouTube or Vimeo film: `source: { type: 'embed', provider: 'youtube', id: 'VIDEO_ID' }`, plus your own `thumbnail` (and `.jpg` beside a `.webp`). Embeds open in the player with the provider's controls and are not included in the reels.

What appears by itself:

- Quotations section: once a non-placeholder review has a `quotation`. To see the layout before that, open `/?preview=quotes` (works in `npm run dev` and on localhost only).
- Numbers section: computed from non-placeholder reviews.
- Search: from 20 films.
- Filters: from the `categories` in use.

## Configure

- `src/data/site.ts`: brand name, description, navigation, and the optional `contact`, `social`, `privacyUrl`, `termsUrl`, `submitUrl` ("Share Your Experience"). Each link appears only when set. `index.html` repeats the name and description; change both.
- `VITE_SITE_URL`: the public address, e.g. `https://example.com` (see `.env.example`; put it in `.env.local` or the host's settings).
- `src/animations/tokens.ts`: motion timings and drift speeds.
- `public/branding/`: the logo, its copies and the default social image (`og.jpg`, 1200×630).

`npm run placeholders` re-renders the placeholder films, then runs `npm run media` and remakes `og.jpg`. It needs the installed Chrome and a font (`C:/Windows/Fonts/arial.ttf`; set `PLACEHOLDER_FONT` elsewhere).

## Deploy

Static hosting: set `VITE_SITE_URL`, run `npm run build`, publish `dist/`.

- The site must sit at the root of its domain.
- Each film has its own page at `dist/review/<id>/index.html`; unknown addresses get `404.html`.
- Without `VITE_SITE_URL` the build warns and leaves out canonical links, social images, `VideoObject` data and `sitemap.xml`.
- Placeholder pages are marked `noindex` and are left out of the sitemap.
- Serve video with range requests (normal on static hosts) so seeking and streaming work.
- Set cache headers. The opening plays on every refresh, so without them a returning visitor may fetch its films again:
  - `/assets/*` (names change with content): `Cache-Control: public, max-age=31536000, immutable`
  - `/videos/*`, `/images/*`, `/branding/*` (names stay the same): `Cache-Control: public, max-age=86400, stale-while-revalidate=604800`. A replaced file under the same name can be seen old for that long.

## Known limits

- Tested only in Chrome and Edge on one Windows machine (Intel Iris Xe), including emulated phone size and touch. Not tested on real phones, Safari, iOS or Firefox.
- The opening's textures have no mipmaps or anisotropic filtering, so very slanted walls can look slightly soft or sparkle. Its motion blur blends frames rather than following motion.
- YouTube and Vimeo embeds have not been tried.
- Video files are served as they are: one quality, no adaptive streaming. For long or many films, use a video host.
- Sections ship in one script; only the player is loaded separately.
- The hero wall is a decorative backdrop: it can be clicked or tapped but not tabbed into. The same films are reachable in the review wall.
- On iPhone, fullscreen uses the system video player, and page scroll locking behind the player is weaker before iOS 16.
- The reels progress segments are 36 px tall and narrow when there are many films.
