# Admin specification

One administrator signs in at `/admin`, uploads films and decides where on the page each one appears. A small Node server, part of this project, runs the site, the admin area and the storage. Decided by the owner: own server (no cloud accounts), one administrator, file uploads (no pasted links).

## Principles

- The public site keeps its look, speed and behaviour. The admin area is a separate bundle that visitors never download.
- The static build still works without the server, showing the films bundled in `src/data/reviews.ts`.
- No invented content: every text field except the title is optional and is left out of the page when empty. Nothing is suggested or prefilled as if it were real.
- A new upload is a draft. Only Publish makes it public.
- No web framework and no database: Node's own modules, JSON written atomically (temporary file, then rename), one write at a time.

## Pieces

| Path | Role |
|---|---|
| `server/` | TypeScript that Node 24 runs directly, type-checked by `tsc -b` |
| `admin.html`, `src/admin/` | the admin interface, a second Vite entry |
| `storage/` (`STORAGE_DIR`) | films, login, sessions and media; ignored by git; the only folder to back up |
| `scripts/lib/` | film preparation, opening builder and page head, shared by the scripts and the server |

Commands: `npm start` runs the server on built files (`PORT`, default 4320; binds to 127.0.0.1 unless `HOST` is set). `npm run admin:reset` clears the login and every session, never films. In `npm run dev`, Vite proxies `/api` and `/media` to the server.

Settings, all optional, in `.env.example`: `PORT`, `HOST`, `STORAGE_DIR`, `SITE_URL` (falls back to `VITE_SITE_URL`), `TRUST_PROXY`, `MAX_UPLOAD_MB` (2048).

## Data

`storage/site.json`: `{ films: StoredFilm[], places: Record<Place, string[]> }`.

`StoredFilm` is `Review` plus `status: 'processing' | 'draft' | 'published' | 'failed'`, an `error` message and `createdAt`. Orders follow the array. First run seeds the twelve placeholder films as published.

Places, each an ordered list of film ids. An empty list means automatic: exactly the choice the site makes today.

| Place | Shown to the admin as | Most |
|---|---|---|
| `opening` | Logo opening | 9 |
| `hero` | Hero background | any |
| `featured` | Featured review | 1 |
| `reels` | Reels | any |
| `carousel` | Moving strip | any |
| `stories` | Stories | 4 |
| `closing` | Closing arch | 9 |

The wall, All Reviews, always shows every published film in list order. Unpublishing or deleting a film takes it out of the public page at once; deleting also takes it out of every place. Drafts may be placed but stay hidden until published.

## How the page gets its films

For `/` and `/review/:id` the server writes the published films, the places and the opening's folder into the HTML as `<script type="application/json" id="site-data">` (with `<` escaped), and the right title, description, social and JSON-LD tags. `src/utils/films.ts` reads it synchronously and falls back to the bundled list. There is no extra request, no loading state and no flash. HTML is `no-cache`, hashed assets and media are immutable, and media supports byte ranges. An unknown or unpublished `/review/:id` gives 404. `sitemap.xml` and `robots.txt` follow the published films; `/admin` is disallowed and `noindex`.

With no published films every section that needs one is absent, the hero keeps its text, and nothing throws.

## Uploads and preparation

- The file is sent as a raw request body with progress, streamed to a temporary file, and refused beyond the limit. Several files upload one after another. The stored name is a random id; the original name only becomes the draft's title.
- One background queue. Each film is converted to H.264/AAC MP4 at up to 1080p with fast start (so iPhone HEVC works everywhere), then gets its six-second muted preview and WebP and JPEG posters. Duration and shape are measured, never typed. ffmpeg may only read local files of the allowed container formats (MP4/MOV, WebM/MKV, AVI).
- The admin can replace the poster with an image or take it from any moment of the film, and can add WebVTT captions and a transcript.
- Progress is shown as Uploading (with percent), Preparing, Ready, or a plain-language failure with Try again. Work interrupted by a restart is resumed.
- When the nine films behind the logo opening change, its footage is rebuilt in the background into a new folder named by its contents, and the page switches when it is complete. Until then the previous footage plays. The admin sees "Updating the logo opening". The rush of changes is gathered for a few seconds first, and only the current and previous folders are kept.

## Sign-in and security

- First run has no login. The server prints a one-time link, `/admin#setup=<code>`, and only that code can create the login (email and password, at least 12 characters). It works once. Being on localhost is never enough, since a proxy looks the same.
- Password: scrypt with a random salt, compared in constant time. The same message and the same work for a wrong email as for a wrong password.
- Session: 256-bit random token in an `HttpOnly`, `SameSite=Strict`, `Path=/` cookie, `Secure` over HTTPS; only its hash is stored. Ends after 7 days unused, 30 days at most, or on sign out. Changing the password asks for the current one and ends all other sessions.
- Failed sign-ins: after 5 in 15 minutes from one address, or 30 in total, further attempts wait. The setup code has the same limits. Proxy headers count only with `TRUST_PROXY`.
- Every `/api/admin` route needs a session, checked in one place before routing. Every request that changes something must carry a same-origin `Origin`.
- Every field is validated on the server: type, length, known ids, known places. Ids are generated, never used from input to form a path. Static files are resolved and confirmed to lie inside their folder; dotfiles and `storage/*.json` are never served, nor is the media of drafts to visitors without a session.
- Headers: `nosniff`, `Referrer-Policy`, `frame-ancestors 'none'` for the admin, and a strict Content-Security-Policy for the admin (`self` only). JSON bodies are limited to 256 KB. Request header and idle timeouts are set, without cutting off slow uploads.
- Errors return a short message; details go to the server's log, never passwords, tokens or codes.

## Interface

Uses the site's tokens: obsidian, carbon, ivory, hairlines, champagne only for the primary action, focus and what is active. Manrope throughout, Playfair only for the page title. It is a tool: calm, dense enough to work in, no decorative motion. The unmodified logo sits at top left.

- **Sign in / Create your login.** One centred column, visible labels, show-password control, correct `autocomplete`.
- **Top bar.** Logo and "Admin"; tabs Videos and Places; View site (new tab); account menu with Change password and Sign out.
- **Videos.** A drop area with an "Upload videos" button, then the list: poster, title, status in words, length, where it is shown, Move up / Move down, Edit. Filter: All, Published, Drafts. While placeholders remain, one line says so and offers "Remove placeholders" (with confirmation).
- **Edit.** Film player and poster tools at left; at right Title (required), Reviewer name, Role, Description, Quotation ("Only the reviewer's own words"), Categories (chips, existing ones offered), Date, Captions, Transcript, and "Show in" checkboxes for the places. Sticky footer: Save, Publish or Unpublish, Delete (with confirmation). Leaving with unsaved changes asks first.
- **Places.** One row per place in page order, each with one sentence saying what it is and its films in order, or "Automatic" with the films chosen for it now. Add videos (choose from the library, or upload straight into this place), remove, move, and Back to automatic. "Logo opening" explains that nine films play inside the logo and that fewer repeat.

Requirements: WCAG 2.2 AA, everything by keyboard, 44px targets, usable at 360px, status changes announced politely, native `<dialog>` for confirmations, and focus returned sensibly. An expired session shows the sign-in without losing unsaved text.

## Tests

`tests/admin.mjs` with its own storage folder, port and small generated films:

- setup code: works once, wrong code refused; sign in, sign out, limits, password change ends other sessions
- every admin route without a session gives 401, and a cross-origin change is refused
- path traversal, dotfiles, storage JSON and draft media are refused
- upload through the interface, preparation, edit, publish, and the film visible on the public page in the chosen places and playing; unpublish and delete remove it
- a file that is not a film, and one over the limit, fail with a clear message
- a rotated phone film gets the right shape; byte ranges work
- the opening's footage is rebuilt after a place change, and the old one serves until then
- no films at all: the page renders without errors
- text with `</script>` and markup is shown as text
- axe on every admin screen, at desktop and 360px
