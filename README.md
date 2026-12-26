# NFSkills

A video-review landing page (Vite, React, TypeScript, GSAP) with an admin area and a small Node server. It can also be published as static files, without the admin area. Visual direction, logo rules and the opening: `docs/DESIGN.md`.
The films in the repository are **placeholders**: abstract light studies.

## Run

Needs Node 24 and npm.

```sh
npm install
npm run dev       # http://localhost:5173
npm run build     # type check, build, per-film pages -> dist/
npm run preview   # serve dist/ on http://localhost:4173
npm start         # the server on the built files: site and admin, http://127.0.0.1:4320
npm test          # build, then the site and admin tests in the installed Chrome and Edge, side by side
```

`BROWSERS=chrome npm test` (PowerShell: `$env:BROWSERS='chrome'; npm test`) runs one browser.

## Admin area

The specification is `docs/ADMIN.md`.

### Start and create the login

```sh
npm run build
npm start
```

While there is no login, the server prints a one-time link ending in `/admin#setup=…` in its console. Open it and choose an email and a password of at least 12 characters. The link works once; a restart prints a new one. Afterwards sign in at `/admin`.

Upload films on **Videos**, then **Publish** them: a new upload is a draft and is not public. **Places** decides which films appear where; a place left on "Automatic" chooses as the site always has.

While developing, run `npm start` and `npm run dev` side by side and open `http://localhost:5173/admin` (put the code from the server's link after `#setup=`). The dev server passes `/api` and `/media` to the server; the public page in `npm run dev` still shows the bundled films.

### Reset the login

```sh
npm run admin:reset
```

This clears the login and every session, never films. Reload `/admin` and use the new link the server prints (run it with the same `STORAGE_DIR` as the server).

### Back up

Everything the admin changes is in `storage/` (or `STORAGE_DIR`): films, pictures, captions, places, login and sessions. Back up that folder, with the server stopped or at a quiet moment, and restore it by copying it back. It is ignored by git. It holds the password's hash, so keep copies private. A project folder that a sync client such as OneDrive watches is better avoided for it: set `STORAGE_DIR` elsewhere.

### Settings

All optional; see `.env.example`: `PORT` (4320), `HOST` (127.0.0.1), `STORAGE_DIR`, `SITE_URL` (falls back to `VITE_SITE_URL`), `TRUST_PROXY`, `MAX_UPLOAD_MB` (2048).

## Logo and opening

- The logo is `public/branding/nfskills-original.png` (640×640) and is used as supplied. After replacing it, run `npm run brand`: it makes the nav, footer, favicon and touch-icon copies and traces the shapes the opening cuts into its plate (`src/animations/opening/logo-shapes.json`). The tracing is tuned to this artwork's colours and layout (`scripts/lib/logo-shapes.mjs`), and the camera path to its shapes (`src/animations/opening/camera.ts`).
- The opening is WebGL (three.js), loaded only when it plays. It plays on every arrival and reload of the home page. Phases, look and the exceptions: `docs/DESIGN.md`.
- Quality starts at **high** (phones: **medium**). The first 1.5s and single stalls are not judged; lasting slow frames (typical frame over 22ms for 1.5s) lower it one step, three smooth seconds raise it again, at most once per phase and during a fast move (at once if under about 33 frames a second). Rules: `src/animations/opening/governor.ts`. To hold one for measuring, set `window.__quality` before the page's script runs.

  | Quality | Pixel ratio up to | Anti-aliasing | Bloom | Depth of field | Soft reflections | Motion blur |
  |---|---|---|---|---|---|---|
  | high | 2 | 4× (2× above 1.5 million pixels) | ¼ size | yes | yes | yes |
  | medium | 2 | 2× | ⅛ size | no | no | yes |
  | light | 1.4 | none | ⅛ size | no | no | no |
  | low | 1 | none | none | no | no | no |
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

With the server, upload it in the admin area: films are converted, and previews and posters made, automatically. The steps below are for the static site. (The server takes its first list of films from `src/data/reviews.ts` on its first run only; later edits to that file do not change what it shows.)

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

### With the admin area

Needs a host that runs a Node 24 process all the time, with **permanent disk storage** (static hosting and serverless functions will not do, and a disk that is emptied on each deploy loses every upload).

1. Copy the project, run `npm ci`, set `VITE_SITE_URL`, run `npm run build`, then `npm prune --omit=dev` if wanted.
2. Point `STORAGE_DIR` at the permanent disk, set `SITE_URL`, and run `npm start` under whatever restarts it after a crash or reboot. The server needs `server/`, `scripts/lib/`, `src/`, `dist/`, `dist-server/` and `node_modules/`.
3. Put a reverse proxy with HTTPS in front of it, passing `Host`, `X-Forwarded-Proto` and `X-Forwarded-For`, and set `TRUST_PROXY=1`. Leave `HOST` unset if the proxy is on the same machine. Allow request bodies as large as `MAX_UPLOAD_MB` in the proxy, and do not let it time out long uploads.

Converting a film takes processor time and, briefly, about twice its size on disk.

### Static only

Static hosting: set `VITE_SITE_URL`, run `npm run build`, publish `dist/`. It shows the films in `src/data/reviews.ts`; `dist/admin.html` does nothing without the server.

- The site must sit at the root of its domain.
- Each film has its own page at `dist/review/<id>/index.html`; unknown addresses get `404.html`.
- Without `VITE_SITE_URL` the build warns and leaves out canonical links, social images, `VideoObject` data and `sitemap.xml`.
- Placeholder pages are marked `noindex` and are left out of the sitemap.
- Serve video with range requests (normal on static hosts) so seeking and streaming work.
- Set cache headers. The opening plays on every refresh, so without them a returning visitor may fetch its films again:
  - `/assets/*` (names change with content): `Cache-Control: public, max-age=31536000, immutable`
  - `/videos/*`, `/images/*`, `/branding/*` (names stay the same): `Cache-Control: public, max-age=86400, stale-while-revalidate=604800`. A replaced file under the same name can be seen old for that long.

## Known limits

- Admin: one administrator; no password reset by email (use `npm run admin:reset`). Sign-in limits are kept in memory and start afresh when the server restarts.
- HDR phone films are converted without tone mapping and can look flat.
- While new opening footage is being made, the previous footage plays. If it shows a film that has since been unpublished or deleted, posters are used instead. Browsers that already have a film cached can keep showing it.
- Tested only in Chrome and Edge on one Windows machine (Intel Iris Xe), including emulated phone size and touch. Not tested on real phones, Safari, iOS or Firefox.
- The opening's motion blur blends frames rather than following motion. Close among the walls its films are enlarged about twofold and look soft.
- A 2× display of 1440×900 or larger is more than an Intel Iris Xe can draw at full sharpness and 60 frames a second: the opening steps down to `light` there.
- YouTube and Vimeo embeds have not been tried.
- Video files are served as they are: one quality, no adaptive streaming. For long or many films, use a video host.
- Sections ship in one script; only the player is loaded separately.
- The hero wall is a decorative backdrop: it can be clicked or tapped but not tabbed into. The same films are reachable in the review wall.
- On iPhone, fullscreen uses the system video player, and page scroll locking behind the player is weaker before iOS 16.
- The reels progress segments are 36 px tall and narrow when there are many films.
