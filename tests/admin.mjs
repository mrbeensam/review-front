// End-to-end checks of the server and admin area, on built files, with storage of their own.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { AxeBuilder } from '@axe-core/playwright'
import { chromium } from 'playwright-core'
import { ffmpeg } from '../scripts/lib/ffmpeg.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const channel = (process.env.BROWSERS ?? 'chrome').split(',')[0]
const PORT = Number(process.env.PORT ?? 4350)
const DESKTOP = { width: 1280, height: 720 }
const PHONE = { width: 360, height: 740 }
const EMAIL = 'admin@example.com'
const PASSWORD = 'a long test passphrase'
const work = mkdtempSync(join(tmpdir(), 'nfskills-admin-'))
const file = (name) => join(work, name)
const servers = new Set()

function startServer(storage, port, env = {}) {
  const child = spawn(process.execPath, [join(root, 'server/main.ts')], {
    env: { ...process.env, STORAGE_DIR: file(storage), PORT: String(port), HOST: '127.0.0.1', SITE_URL: '', VITE_SITE_URL: '', TRUST_PROXY: '', MAX_UPLOAD_MB: '3', ...env },
  })
  const server = { child, output: '', base: `http://127.0.0.1:${port}` }
  server.stop = () =>
    new Promise((done) => {
      if (child.exitCode !== null || child.signalCode) return done()
      child.once('close', done)
      child.kill()
    })
  servers.add(server)
  return new Promise((done, fail) => {
    const read = (data) => {
      server.output += data
      server.code = /#setup=([A-Za-z0-9_-]+)/.exec(server.output)?.[1]
      const running = server.output.includes('is running at')
      // With no login yet, the link follows the first line.
      if (running && (server.code || env.HAS_LOGIN)) done(server)
    }
    child.stdout.on('data', read)
    child.stderr.on('data', read)
    child.once('exit', () => fail(new Error(`The server stopped:\n${server.output}`)))
  })
}

async function call(server, method, path, { body, cookie, origin = server.base, headers = {} } = {}) {
  const raw = body instanceof Buffer
  const response = await fetch(server.base + path, {
    method,
    headers: {
      ...(origin && { Origin: origin }),
      ...(cookie && { Cookie: cookie }),
      ...(body !== undefined && !raw && { 'Content-Type': 'application/json' }),
      ...headers,
    },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
  })
  const bytes = Buffer.from(await response.arrayBuffer())
  let json
  try {
    json = JSON.parse(bytes.toString())
  } catch {}
  return { status: response.status, headers: response.headers, bytes, text: bytes.toString(), json }
}

/** Sends the path exactly as written; fetch would tidy `..` away first. */
const rawGet = (server, path) =>
  new Promise((done, fail) => {
    const url = new URL(server.base)
    request({ host: url.hostname, port: url.port, path }, (res) => {
      let text = ''
      res.on('data', (data) => (text += data))
      res.on('end', () => done({ status: res.statusCode, text }))
    })
      .on('error', fail)
      .end()
  })

const cookieFrom = (response) => response.headers.get('set-cookie').split(';')[0]
const signIn = async (server, password = PASSWORD) => cookieFrom(await call(server, 'POST', '/api/auth/login', { body: { email: EMAIL, password } }))

async function waitFor(check, message, timeout = 120_000) {
  const end = Date.now() + timeout
  for (;;) {
    const value = await check()
    if (value) return value
    assert.ok(Date.now() < end, `timed out waiting for ${message}`)
    await new Promise((done) => setTimeout(done, 250))
  }
}

const siteData = async (server) => JSON.parse(/<script type="application\/json" id="site-data">(.*?)<\/script>/s.exec((await call(server, 'GET', '/')).text)[1])

function makeFilms() {
  const source = (size, name, extra = []) =>
    ffmpeg(['-f', 'lavfi', '-i', `testsrc2=size=${size}:rate=24:duration=3`, '-f', 'lavfi', '-i', 'sine=frequency=220:duration=3',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', ...extra, file(name)])
  source('480x270', 'first-film.mp4')
  source('320x180', 'sideways.mp4')
  // As a phone held upright records it: a landscape picture with a note to turn it.
  ffmpeg(['-display_rotation', '90', '-i', file('sideways.mp4'), '-c', 'copy', file('phone-film.mov')])
  writeFileSync(file('notes.mp4'), 'These are notes, not a film.')
  const head = Buffer.from('\0\0\0\x18ftypisom\0\0\0\0isomiso2', 'latin1')
  writeFileSync(file('damaged.mp4'), Buffer.concat([head, Buffer.alloc(2000, 7)]))
  writeFileSync(file('too-large.mp4'), Buffer.concat([head, Buffer.alloc(3.5 * (1 << 20))]))
  ffmpeg(['-f', 'lavfi', '-i', 'color=c=teal:size=320x180', '-frames:v', '1', file('poster.png')])
  writeFileSync(file('captions.vtt'), 'WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nA test caption.\n')
}

describe(`admin in ${channel}`, { timeout: 900_000 }, () => {
  let server
  let browser
  let context
  let page
  let cookie
  const errors = []
  const ids = {}

  before(async () => {
    makeFilms()
    server = await startServer('storage', PORT)
    browser = await chromium.launch({ channel })
    context = await browser.newContext({ viewport: DESKTOP })
    page = await context.newPage()
    watch(page)
  })
  after(async () => {
    await browser?.close()
    await Promise.all([...servers].map((s) => s.stop()))
    rmSync(work, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 })
  })

  function watch(target) {
    target.on('pageerror', (error) => errors.push(error.message))
    // Refused requests are expected here; anything else on the console is not.
    target.on('console', (m) => ['error', 'warning'].includes(m.type()) && !m.text().startsWith('Failed to load resource') && errors.push(m.text()))
  }

  async function visitor(prepare = () => (window.__noOpening = true)) {
    const own = await browser.newContext({ viewport: DESKTOP })
    await own.addInitScript(prepare)
    const view = await own.newPage()
    watch(view)
    view.on('dialog', () => errors.push('an alert was opened'))
    await view.goto(server.base, { waitUntil: 'load' })
    await view.locator('#hero-title').waitFor()
    return view
  }

  /** axe and sideways overflow, at desktop and phone width. */
  async function accessible(screen) {
    for (const size of [PHONE, DESKTOP]) {
      await page.setViewportSize(size)
      await page.waitForTimeout(250)
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
      assert.deepEqual(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`), [], `${screen} at ${size.width}px`)
      const [scroll, client] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
      assert.ok(scroll <= client, `${screen} at ${size.width}px scrolls sideways (${scroll} > ${client})`)
      const small = await page.evaluate(() =>
        [...document.querySelectorAll('button, a.button, .bar a, input:not([type=checkbox], [type=radio], [type=file]), label.check')]
          .filter((el) => el.getClientRects().length && !el.closest('.skip-link, video'))
          .map((el) => [el.getAttribute('aria-label') ?? el.textContent.trim().slice(0, 30), el.getBoundingClientRect()])
          .filter(([, box]) => box.height < 43.5 || box.width < 43.5)
          .map(([name, box]) => `${name}: ${box.width.toFixed(0)}x${box.height.toFixed(0)}`),
      )
      assert.deepEqual(small, [], `${screen} at ${size.width}px: targets under 44px`)
    }
  }

  const button = (name) => page.getByRole('button', { name, exact: true })
  const tab = (name) => page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name }).click()
  const row = (title) => page.locator('li.film', { has: page.getByRole('heading', { name: title, exact: true }) })
  const overview = async () => (await call(server, 'GET', '/api/admin/site', { cookie })).json
  const stored = async (id) => (await overview()).films.find((film) => film.id === id)
  const chooseFiles = async (...names) => {
    const chooser = page.waitForEvent('filechooser')
    await button('Upload videos').click()
    await (await chooser).setFiles(names.map(file))
  }

  test('the setup code is the only way to create the login, and works once', async () => {
    await page.goto(`${server.base}/admin`)
    await page.getByText('Open the setup link printed by the server').waitFor()
    const attempt = (code) => call(server, 'POST', '/api/auth/setup', { body: { code, email: EMAIL, password: PASSWORD } })
    assert.equal((await attempt('not-the-code')).status, 403)
    assert.equal((await call(server, 'POST', '/api/auth/login', { body: { email: EMAIL, password: PASSWORD } })).status, 401)

    await page.goto('about:blank')
    await page.goto(`${server.base}/admin#setup=${server.code}`)
    await page.getByRole('heading', { name: 'Create your login' }).waitFor()
    assert.equal(new URL(page.url()).hash, '', 'the code leaves the address')
    await accessible('create your login')
    await page.getByLabel('Email').fill(EMAIL)
    await page.getByRole('textbox', { name: 'Password' }).fill('too short')
    assert.equal((await call(server, 'POST', '/api/auth/setup', { body: { code: server.code, email: EMAIL, password: 'too short' } })).status, 400)
    await page.getByRole('textbox', { name: 'Password' }).fill(PASSWORD)
    await button('Show password').click()
    assert.equal(await page.locator('#password').getAttribute('type'), 'text')
    await button('Create login').click()
    await page.getByRole('heading', { name: 'Videos' }).waitFor()
    assert.equal((await attempt(server.code)).status, 403, 'the code is spent')
    cookie = await signIn(server)

    const [session] = await context.cookies()
    assert.deepEqual([session.httpOnly, session.sameSite, session.path], [true, 'Strict', '/'])
    const kept = readFileSync(file('storage/sessions.json'), 'utf8') + readFileSync(file('storage/auth.json'), 'utf8')
    assert.ok(!kept.includes(session.value) && !kept.includes(PASSWORD), 'neither token nor password is stored')
    assert.ok(!server.output.includes(PASSWORD) && !server.output.includes(session.value))
  })

  test('the admin page has a strict policy and is not for search engines', async () => {
    const admin = await call(server, 'GET', '/admin')
    assert.match(admin.headers.get('content-security-policy'), /default-src 'self'.*frame-ancestors 'none'/)
    assert.equal(admin.headers.get('x-content-type-options'), 'nosniff')
    assert.ok(admin.headers.get('referrer-policy'))
    assert.match(admin.text, /noindex/)
    assert.match((await call(server, 'GET', '/robots.txt')).text, /Disallow: \/admin/)
  })

  test('every admin route needs a session, and every change this origin', async () => {
    const id = 'placeholder-01'
    const routes = [
      ['GET', 'site'], ['POST', 'logout'], ['POST', 'password'], ['POST', 'films'], ['POST', 'placeholders/remove'],
      ['PUT', 'places/hero'], ['PATCH', `films/${id}`], ['DELETE', `films/${id}`], ['POST', `films/${id}/publish`],
      ['POST', `films/${id}/unpublish`], ['POST', `films/${id}/retry`], ['POST', `films/${id}/move`], ['PUT', `films/${id}/poster`],
      ['POST', `films/${id}/poster-moment`], ['PUT', `films/${id}/captions`], ['DELETE', `films/${id}/captions`], ['GET', 'anything-else'],
    ]
    for (const [method, path] of routes) {
      const body = method === 'GET' ? undefined : {}
      assert.equal((await call(server, method, `/api/admin/${path}`, { body })).status, 401, `${method} ${path}`)
      assert.equal((await call(server, method, `/api/admin/${path}`, { body, cookie: `session=${'x'.repeat(43)}` })).status, 401)
      if (method === 'GET') continue
      for (const origin of ['http://example.com', null, 'null']) {
        assert.equal((await call(server, method, `/api/admin/${path}`, { body, cookie, origin })).status, 403, `${method} ${path} from ${origin}`)
      }
    }
    const foreign = await call(server, 'POST', '/api/auth/login', { body: { email: EMAIL, password: PASSWORD }, origin: 'http://example.com' })
    assert.equal(foreign.status, 403)
    assert.equal((await overview()).films.length, 12, 'nothing was changed')
  })

  test('input is checked on the server', async () => {
    const patch = (body) => call(server, 'PATCH', '/api/admin/films/placeholder-12', { cookie, body })
    for (const body of [{ title: '' }, { title: 'x'.repeat(121) }, { title: 5 }, { publishedAt: '2026-02-30' }, { places: ['nowhere'] }, { categories: 'one' }]) {
      assert.equal((await patch(body)).status, 400, JSON.stringify(body))
    }
    assert.equal((await patch({ description: 'x'.repeat(300_000) })).status, 413)
    const place = (name, list) => call(server, 'PUT', `/api/admin/places/${name}`, { cookie, body: { ids: list } })
    assert.equal((await place('hero', ['nothing'])).status, 400)
    assert.equal((await place('featured', ['placeholder-01', 'placeholder-02'])).status, 400)
    assert.equal((await place('nowhere', [])).status, 400)
  })

  test('files outside what is served are refused', async () => {
    for (const path of [
      '/..%2fpackage.json', '/%2e%2e/%2e%2e/package.json', '/assets/..%2f..%2fpackage.json', '/assets/..%5c..%5cpackage.json',
      '/.env', '/.env.example', '/.gitignore', '/site.json', '/auth.json', '/storage/auth.json', '/media/auth.json', '/media/site.json',
      '/media/..%2fauth.json', '/media/..%2f..%2fpackage.json', '/media/opening/..%2f..%2fauth.json', '/media/placeholder-01/..%2f..%2fsessions.json',
      '/server/main.ts', '/dist-server/index.html', '/review/placeholder-01/index.html', '/%00', '//etc/passwd',
    ]) {
      const response = await rawGet(server, path)
      assert.ok([200, 400, 404].includes(response.status), `${path}: ${response.status}`)
      assert.ok(!/"hash"|"salt"|"devDependencies"|VITE_SITE_URL|node_modules/.test(response.text), path)
      if (path !== '//etc/passwd') assert.notEqual(response.status, 200, path)
    }
    assert.equal((await call(server, 'GET', '/review/no-such-film')).status, 404)
    assert.equal((await call(server, 'GET', '/index.html', {})).text.includes('site-data'), true, 'leads to the home page')
  })

  test('the public page carries its films and heads', async () => {
    const data = await siteData(server)
    assert.equal(data.films.length, 12)
    assert.equal(data.opening, '/videos/opening/')
    assert.equal((await call(server, 'GET', '/')).headers.get('cache-control'), 'no-cache')
    assert.match((await call(server, 'GET', '/review/placeholder-03')).text, /<title>Placeholder film 03 — NFSkills<\/title>/)
  })

  test('upload, preparation, a private draft, edit and publish', async () => {
    await accessible('videos')
    await chooseFiles('first-film.mp4')
    await page.locator('.uploads li', { hasText: 'first-film.mp4' }).getByText('Ready').waitFor({ timeout: 60_000 })
    const film = (await overview()).films.find((other) => other.title === 'first-film')
    ids.first = film.id
    assert.deepEqual([film.status, film.orientation, Math.round(film.duration)], ['draft', 'landscape', 3])
    assert.equal(film.reviewerName ?? film.description ?? film.quotation, undefined, 'nothing is filled in')

    const media = [film.source.src, film.preview, film.thumbnail, film.thumbnail.replace('webp', 'jpg')]
    for (const address of media) {
      assert.equal((await call(server, 'GET', address)).status, 404, `draft ${address} without a session`)
      assert.equal((await call(server, 'GET', address, { cookie })).status, 200, `draft ${address} signed in`)
    }
    assert.ok(!(await siteData(server)).films.some((other) => other.id === ids.first), 'a draft is not public')
    assert.equal((await call(server, 'GET', `/review/${ids.first}`)).status, 404)

    await row('first-film').getByRole('link', { name: 'Edit first-film' }).click()
    await page.getByRole('heading', { name: 'Edit video' }).waitFor()
    await accessible('edit')
    await page.getByLabel('Title').fill('A first test film')
    await page.getByLabel('Description').fill('A test pattern with a tone.')
    await page.getByRole('textbox', { name: 'Categories' }).fill('Test category')
    await page.getByRole('textbox', { name: 'Categories' }).press('Enter')
    await page.getByLabel('Date').fill('2026-03-14')
    await page.getByLabel('Transcript').fill('A steady tone.')
    for (const name of ['Hero background', 'Featured review', 'Moving strip', 'Stories', 'Closing arch']) {
      await page.getByRole('checkbox', { name: new RegExp(`^${name}`) }).check()
    }
    const chooser = page.waitForEvent('filechooser')
    await button('Add captions').click()
    await (await chooser).setFiles(file('captions.vtt'))
    await page.getByText('This film has captions.').waitFor()
    assert.equal(await page.getByLabel('Title').inputValue(), 'A first test film', 'unsaved text is kept')

    const before = (await stored(ids.first)).thumbnail
    const poster = page.waitForEvent('filechooser')
    await button('Replace with an image').click()
    await (await poster).setFiles(file('poster.png'))
    await waitFor(async () => (await stored(ids.first)).thumbnail !== before, 'the new poster')
    const replaced = (await stored(ids.first)).thumbnail
    await page.locator('.edit__film video').evaluate((video) => (video.currentTime = 2))
    await button('Use this moment').click()
    await waitFor(async () => (await stored(ids.first)).thumbnail !== replaced, 'the poster from the film')
    assert.equal((await call(server, 'GET', replaced, { cookie })).status, 404, 'the old poster is gone')

    // Leaving with unsaved changes asks first.
    await tab('Places')
    const leave = page.getByRole('dialog', { name: 'Leave without saving?' })
    await leave.waitFor()
    await accessible('leave dialog')
    await leave.getByRole('button', { name: 'Cancel' }).click()
    assert.equal(await page.getByLabel('Title').inputValue(), 'A first test film')

    await button('Publish').click()
    await page.locator('.savebar').getByText('Published').waitFor()
    const published = await stored(ids.first)
    assert.equal(published.status, 'published')
    assert.equal(published.title, 'A first test film')
    assert.equal(published.publishedAt, '2026-03-14')
    assert.equal((await call(server, 'GET', published.source.src)).status, 200)
  })

  test('editing: typing, ticking a place, saving and publishing raise no page errors', async () => {
    const before = errors.length
    const order = () =>
      page.evaluate(() => [...document.querySelectorAll('.edit video, .edit legend, .edit #title, .edit #reviewerName')].map((el) => el.id || el.textContent || el.tagName))
    await page.goto(`${server.base}/admin#film/placeholder-12`)
    await page.getByLabel('Title').fill('Placeholder film twelve')
    await page.getByRole('checkbox', { name: /^Moving strip/ }).check()
    await page.getByText('Unsaved changes').waitFor()
    assert.deepEqual(await order(), ['VIDEO', 'Poster', 'Show in', 'title', 'reviewerName'], 'under the poster tools on wide screens')
    await page.setViewportSize(PHONE)
    await waitFor(async () => (await order()).join() === 'VIDEO,Poster,title,Show in,reviewerName', 'after the title on phones', 5000)
    await page.setViewportSize(DESKTOP)
    assert.equal(await page.getByRole('checkbox', { name: /^Moving strip/ }).isChecked(), true)
    await button('Save').click()
    await page.locator('.savebar').getByText('Saved').waitFor()
    await page.getByLabel('Title').fill('Placeholder film 12')
    await page.getByRole('checkbox', { name: /^Moving strip/ }).uncheck()
    await button('Unpublish').click()
    await page.locator('.savebar').getByText('Unpublished').waitFor()
    await page.getByLabel('Title').fill('Placeholder film 12, edited')
    await button('Publish').click()
    await page.locator('.savebar').getByText('Published', { exact: true }).waitFor()
    const saved = await stored('placeholder-12')
    assert.deepEqual([saved.status, saved.title], ['published', 'Placeholder film 12, edited'])
    await tab('Videos')
    await page.getByRole('heading', { name: 'Videos' }).waitFor()
    assert.deepEqual(errors.slice(before), [])
  })

  test('the published film is on the page in its places, and plays', async () => {
    const view = await visitor()
    const id = ids.first
    for (const [section, selector] of [
      ['hero', `.wall [data-film="${id}"]`], ['featured', `#featured [data-film="${id}"]`], ['wall', `#reviews [data-film="${id}"]`],
      ['strip', `.strip [data-film="${id}"]`], ['stories', `#stories [data-film="${id}"]`],
    ]) assert.ok(await view.locator(selector).count(), section)
    assert.equal(await view.locator('.closing__tile').count(), 1)
    assert.equal(await view.locator(`#reels [aria-label*="A first test film"]`).count(), 0, 'reels are still automatic')
    await view.locator(`#featured button`).click()
    await view.waitForFunction(() => {
      const video = document.querySelector('dialog.player video')
      return video && !video.paused && video.currentTime > 0.2
    })
    assert.equal(await view.locator('dialog.player h2').textContent(), 'A first test film')
    assert.match((await call(server, 'GET', `/review/${id}`)).text, /<title>A first test film — NFSkills<\/title>/)
    await view.context().close()
  })

  test('a rotated phone film is upright, and media answers byte ranges', async () => {
    const sent = await call(server, 'POST', '/api/admin/films?name=phone-film.mov&place=reels', { cookie, body: readFileSync(file('phone-film.mov')) })
    assert.equal(sent.status, 201, sent.text)
    ids.phone = sent.json.id
    const film = await waitFor(async () => {
      const found = await stored(ids.phone)
      return found.status !== 'processing' && found
    }, 'the phone film')
    assert.deepEqual([film.status, film.orientation, film.title], ['draft', 'portrait', 'phone-film'])
    assert.equal((await call(server, 'POST', `/api/admin/films/${ids.phone}/publish`, { cookie })).status, 200)
    const view = await visitor()
    assert.equal(await view.locator('#reels .segments button').count(), 1)
    const size = await view.evaluate(async (src) => {
      const video = document.createElement('video')
      video.src = src
      await new Promise((done) => video.addEventListener('loadedmetadata', done))
      return [video.videoWidth, video.videoHeight]
    }, film.source.src)
    assert.deepEqual(size, [180, 320])
    await view.context().close()

    const whole = await call(server, 'GET', film.source.src)
    assert.match(whole.headers.get('cache-control'), /immutable/)
    assert.equal(whole.headers.get('accept-ranges'), 'bytes')
    const range = async (value) => call(server, 'GET', film.source.src, { headers: { Range: value } })
    const part = await range('bytes=10-99')
    assert.deepEqual([part.status, part.bytes.length, part.headers.get('content-range')], [206, 90, `bytes 10-99/${whole.bytes.length}`])
    assert.deepEqual(part.bytes, whole.bytes.subarray(10, 100))
    assert.deepEqual((await range('bytes=-50')).bytes, whole.bytes.subarray(-50))
    assert.equal((await range(`bytes=${whole.bytes.length - 5}-`)).bytes.length, 5)
    assert.equal((await range(`bytes=${whole.bytes.length}-`)).status, 416)
  })

  test('files that are not films, too large or damaged fail in plain words', async () => {
    await tab('Videos')
    await page.getByRole('heading', { name: 'Videos' }).waitFor()
    const item = (name) => page.locator('.uploads li', { hasText: name })
    await chooseFiles('notes.mp4', 'too-large.mp4', 'damaged.mp4')
    await item('notes.mp4').getByText('not a film that can be used').waitFor()
    await item('too-large.mp4').getByText('larger than the 3 MB limit').waitFor()
    await item('damaged.mp4').locator('.uploads__name > span:not(.error)', { hasText: 'Could not be prepared' }).waitFor({ timeout: 60_000 })
    await item('damaged.mp4').getByRole('button', { name: 'Try again' }).waitFor()
    await accessible('videos with failures')

    // The server holds the limit whatever the page does, with or without a declared length.
    const large = await call(server, 'POST', '/api/admin/films?name=too-large.mp4', { cookie, body: readFileSync(file('too-large.mp4')) })
    assert.deepEqual([large.status, large.json.error], [413, 'This file is larger than the 3 MB limit.'])
    const wrong = await call(server, 'POST', '/api/admin/films?name=notes.mp4', { cookie, body: readFileSync(file('notes.mp4')) })
    assert.equal(wrong.status, 415)
    assert.deepEqual(readdirSync(file('storage/tmp')), [], 'nothing is left behind')

    const damaged = (await overview()).films.find((film) => film.status === 'failed')
    const failures = () => server.output.split(`Preparing film ${damaged.id} failed`).length - 1
    await item('damaged.mp4').getByRole('button', { name: 'Try again' }).click()
    await waitFor(() => failures() === 2, 'the second attempt')
    await item('damaged.mp4').getByRole('button', { name: 'Try again' }).waitFor()
    assert.equal((await call(server, 'DELETE', `/api/admin/films/${damaged.id}`, { cookie })).status, 200)
  })

  test('the places screen adds, orders and removes, and can go back to automatic', async () => {
    await tab('Places')
    await page.getByRole('heading', { name: 'Places', exact: true }).waitFor()
    await accessible('places')
    const place = (name) => page.getByRole('region', { name })
    const names = () => place('Stories').locator('.placed__title').allTextContents()
    await button('Add videos to Stories').click()
    const dialog = page.getByRole('dialog', { name: 'Add to Stories' })
    await dialog.waitFor()
    await accessible('library dialog')
    await dialog.getByRole('checkbox', { name: /Placeholder film 01/ }).check()
    await dialog.getByRole('checkbox', { name: /Placeholder film 02/ }).check()
    await dialog.getByRole('button', { name: 'Add', exact: true }).click()
    await waitFor(async () => (await names()).length === 3, 'three films')
    await button('Move Placeholder film 02 up in Stories').focus()
    await page.keyboard.press('Enter')
    await waitFor(async () => (await names())[1] === 'Placeholder film 02', 'the new order')
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Move Placeholder film 02 up in Stories')
    await button('Remove Placeholder film 01 from Stories').click()
    await waitFor(async () => (await names()).length === 2, 'one removed')
    assert.deepEqual((await siteData(server)).places.stories, [ids.first, 'placeholder-02'].sort((a) => (a === ids.first ? -1 : 1)))
    await button('Back to automatic: Stories').click()
    await place('Stories').getByText('Automatic', { exact: true }).waitFor()
    assert.deepEqual((await siteData(server)).places.stories, [])
    await button('Choose video for Featured review').click()
    await page.getByRole('dialog').getByRole('radio', { name: /Placeholder film 05/ }).check()
    await page.getByRole('dialog').getByRole('button', { name: 'Add', exact: true }).click()
    await waitFor(async () => (await overview()).places.featured.join() === 'placeholder-05', 'the featured film to change')
    assert.equal((await call(server, 'PUT', '/api/admin/places/featured', { cookie, body: { ids: [ids.first] } })).status, 200)
  })

  test('the opening is rebuilt after a place change, the old one serving until then', async () => {
    const set = await call(server, 'PUT', '/api/admin/places/opening', { cookie, body: { ids: [ids.first, ids.phone] } })
    assert.equal(set.status, 200)
    assert.equal((await overview()).opening, 'updating')
    assert.equal((await siteData(server)).opening, '/videos/opening/')
    assert.equal((await call(server, 'GET', '/videos/opening/atlas-large.mp4', { headers: { Range: 'bytes=0-9' } })).status, 206)
    // The change was made from outside, so the screen is loaded afresh to see it.
    await page.reload()
    await page.getByText('Updating the logo opening').waitFor()

    const folder = await waitFor(async () => {
      const current = (await siteData(server)).opening
      return current !== '/videos/opening/' && current
    }, 'the new footage', 240_000)
    assert.match(folder, /^\/media\/opening\/[a-f0-9]{16}\/$/)
    assert.equal((await overview()).opening, 'ready')
    for (const name of ['atlas-large.mp4', 'atlas-small.mp4', 'rush-large.mp4', 'rush-small.mp4', 'atlas.jpg']) {
      assert.equal((await call(server, 'GET', folder + name)).status, 200, name)
    }
    const view = await visitor(() => {
      window.__sources = []
      const play = HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play = function () {
        window.__sources.push(this.src)
        return play.apply(this, arguments)
      }
    })
    await view.waitForFunction((path) => window.__sources.some((src) => src.includes(path)), folder, { timeout: 8000 })
    await view.context().close()

    // A film that is withdrawn must not go on playing in the footage made with it.
    assert.equal((await call(server, 'POST', `/api/admin/films/${ids.phone}/unpublish`, { cookie })).status, 200)
    assert.notEqual((await siteData(server)).opening, folder)
    assert.equal((await call(server, 'GET', `${folder}atlas.jpg`)).status, 404)
    await waitFor(async () => (await overview()).opening === 'ready', 'the footage without it', 240_000)
    const next = (await siteData(server)).opening
    assert.ok(next && next !== folder, next)
    assert.equal((await call(server, 'POST', `/api/admin/films/${ids.phone}/publish`, { cookie })).status, 200)
    await waitFor(async () => (await overview()).opening === 'ready', 'the footage with it again', 240_000)
    assert.equal((await siteData(server)).opening, folder)
    assert.ok(readdirSync(file('storage/media/opening')).length <= 2, 'only the current and previous folders')
  })

  test('unpublishing and deleting take a film off the page', async () => {
    await tab('Videos')
    await row('A first test film').getByRole('link').click()
    await button('Unpublish').click()
    await page.locator('.savebar').getByText('Unpublished').waitFor()
    let data = await siteData(server)
    assert.ok(!JSON.stringify(data).includes(ids.first))
    assert.equal((await call(server, 'GET', `/review/${ids.first}`)).status, 404)
    await button('Publish').click()
    await page.locator('.savebar').getByText('Published', { exact: true }).waitFor()

    await button('Delete').click()
    const confirm = page.getByRole('dialog', { name: 'Delete this video?' })
    await confirm.waitFor()
    await accessible('delete dialog')
    await confirm.getByRole('button', { name: 'Delete' }).click()
    await page.getByRole('heading', { name: 'Videos' }).waitFor()
    data = await siteData(server)
    assert.ok(!JSON.stringify(data).includes(ids.first))
    assert.ok(Object.values((await overview()).places).every((list) => !list.includes(ids.first)))
    assert.ok(!readdirSync(file('storage/media')).includes(ids.first), 'its files are deleted')
  })

  test('markup typed into a field is shown as text', async () => {
    const title = '</script><img src=x onerror=alert(1)><b>bold</b>'
    const body = { title, description: '<!--<script>', quotation: '"></title><svg onload=alert(2)>' }
    assert.equal((await call(server, 'PATCH', `/api/admin/films/${ids.phone}`, { cookie, body })).status, 200)
    const view = await visitor()
    assert.equal(await view.locator('#reels h3').textContent(), title)
    assert.equal(await view.locator('img[src="x"], #reviews b, svg[onload]').count(), 0)
    await view.goto(`${server.base}/review/${ids.phone}`)
    await view.locator('dialog.player h2').waitFor()
    assert.equal(await view.locator('dialog.player h2').textContent(), title)
    assert.equal(await view.locator('img[src="x"], svg[onload]').count(), 0)
    await view.context().close()
    await page.reload()
    await row(title).waitFor()
    assert.equal(await page.locator('img[src="x"]').count(), 0)
  })

  test('work interrupted by a restart is finished', async () => {
    const sent = await call(server, 'POST', '/api/admin/films?name=interrupted.mp4', { cookie, body: readFileSync(file('first-film.mp4')) })
    await server.stop()
    server = await startServer('storage', PORT, { HAS_LOGIN: '1' })
    const film = await waitFor(async () => {
      const found = await stored(sent.json.id)
      return found.status !== 'processing' && found
    }, 'the interrupted film')
    assert.equal(film.status, 'draft')
    assert.equal((await call(server, 'DELETE', `/api/admin/films/${film.id}`, { cookie })).status, 200)
  })

  test('an expired session asks to sign in again and keeps what was typed', async () => {
    await page.goto(`${server.base}/admin#film/${ids.phone}`)
    await page.getByLabel('Reviewer name').fill('Typed before the session ended')
    await context.clearCookies()
    await button('Save').click()
    const dialog = page.getByRole('dialog', { name: 'Sign in again' })
    await dialog.waitFor()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await dialog.waitFor()
    await accessible('sign in again')
    await dialog.getByLabel('Email').fill(EMAIL)
    await dialog.getByRole('textbox', { name: 'Password' }).fill(PASSWORD)
    await dialog.getByRole('button', { name: 'Sign in' }).click()
    await dialog.waitFor({ state: 'detached' })
    assert.equal(await page.getByLabel('Reviewer name').inputValue(), 'Typed before the session ended')
    await button('Save').click()
    await page.locator('.savebar').getByText('Saved').waitFor()
  })

  test('changing the password ends other sessions; signing out and in', async () => {
    const other = await signIn(server)
    await tab('Videos')
    await button('Account').click()
    await accessible('account menu')
    await button('Change password').click()
    const dialog = page.getByRole('dialog', { name: 'Change password' })
    await dialog.waitFor()
    await accessible('password dialog')
    await dialog.getByRole('textbox', { name: 'Current password' }).fill('not the password at all')
    await dialog.getByRole('textbox', { name: 'New password' }).fill('another long passphrase')
    await dialog.getByRole('button', { name: 'Change password' }).click()
    await dialog.getByText('The current password is not right.').waitFor()
    await dialog.getByRole('textbox', { name: 'Current password' }).fill(PASSWORD)
    await dialog.getByRole('button', { name: 'Change password' }).click()
    await dialog.waitFor({ state: 'detached' })
    assert.equal((await call(server, 'GET', '/api/admin/site', { cookie: other })).status, 401, 'the other session is over')
    assert.equal(await page.evaluate(async () => (await fetch('/api/admin/site')).status), 200, 'this one goes on')

    await button('Account').click()
    await button('Sign out').click()
    await page.getByRole('heading', { name: 'Sign in' }).waitFor()
    assert.deepEqual(await context.cookies(), [])
    await accessible('sign in')
    await page.getByLabel('Email').fill(EMAIL)
    await page.getByRole('textbox', { name: 'Password' }).fill(PASSWORD)
    await button('Sign in').click()
    await page.getByText('That email and password do not match.').waitFor()
    const wrongEmail = await call(server, 'POST', '/api/auth/login', { body: { email: 'someone@example.com', password: 'another long passphrase' } })
    assert.equal(wrongEmail.json.error, 'That email and password do not match.')
    await page.getByRole('textbox', { name: 'Password' }).fill('another long passphrase')
    await button('Sign in').click()
    await page.getByRole('heading', { name: 'Videos' }).waitFor()
    cookie = await signIn(server, 'another long passphrase')
    assert.equal((await call(server, 'POST', '/api/admin/logout', { cookie })).status, 200)
    assert.equal((await call(server, 'GET', '/api/admin/site', { cookie })).status, 401, 'a signed-out token is dead')
    cookie = await signIn(server, 'another long passphrase')
  })

  test('with no films at all the page still renders without errors', async () => {
    await tab('Videos')
    await button('Remove placeholders').click()
    const confirm = page.getByRole('dialog', { name: 'Remove placeholders?' })
    await confirm.waitFor()
    await accessible('remove placeholders dialog')
    await confirm.getByRole('button', { name: 'Remove placeholders' }).click()
    await waitFor(async () => (await overview()).films.length === 1, 'the placeholders to go')
    assert.equal((await call(server, 'DELETE', `/api/admin/films/${ids.phone}`, { cookie })).status, 200)
    await page.reload()
    await page.getByText('No videos yet.').waitFor()
    await accessible('no videos')
    await tab('Places')
    await page.getByText('No published films to show here yet.').first().waitFor()
    await accessible('empty places')

    assert.deepEqual((await siteData(server)).films, [])
    const before = errors.length
    const view = await visitor(() => {})
    await view.waitForTimeout(1500)
    for (const selector of ['#featured', '#reviews', '#reels', '.carousel', '#stories', '.quotes', '.stats', '.closing', '.opening', '.hero__actions']) {
      assert.equal(await view.locator(selector).count(), 0, selector)
    }
    assert.equal(await view.locator('#hero-title').isVisible(), true)
    assert.deepEqual(errors.slice(before), [])
    await view.context().close()
  })

  test('reset clears the login and sessions, never films', async () => {
    const reset = spawnSync(process.execPath, [join(root, 'server/reset.ts')], { env: { ...process.env, STORAGE_DIR: file('storage') }, encoding: 'utf8' })
    assert.equal(reset.status, 0, reset.stderr)
    assert.equal((await call(server, 'GET', '/api/admin/site', { cookie })).status, 401)
    assert.equal((await call(server, 'GET', '/api/auth/state')).json.setup, true)
    assert.ok(readdirSync(file('storage')).includes('site.json'))
    await waitFor(() => /#setup=/.test(server.output), 'a new link')
  })

  test('failed sign-ins and setup codes make further attempts wait', async () => {
    const limited = await startServer('limits', PORT + 1, { TRUST_PROXY: '1' })
    const from = (address) => ({ 'X-Forwarded-For': address })
    const setup = (code, address) => call(limited, 'POST', '/api/auth/setup', { body: { code, email: EMAIL, password: PASSWORD }, headers: from(address) })
    for (let i = 0; i < 5; i++) assert.equal((await setup('wrong', '10.0.0.1')).status, 403)
    assert.equal((await setup(limited.code, '10.0.0.1')).status, 429, 'even the right code waits')
    assert.equal((await setup(limited.code, '10.0.0.2')).status, 200)

    const login = (password, address) => call(limited, 'POST', '/api/auth/login', { body: { email: EMAIL, password }, headers: from(address) })
    for (let i = 0; i < 5; i++) assert.equal((await login('wrong password here', '10.0.1.1')).status, 401)
    const waiting = await login(PASSWORD, '10.0.1.1')
    assert.equal(waiting.status, 429)
    assert.match(waiting.json.error, /Try again in \d+ minutes?\./)
    assert.equal((await login(PASSWORD, '10.0.1.2')).status, 200, 'other addresses are unaffected')
    for (let i = 0; i < 25; i++) assert.equal((await login('wrong password here', `10.0.2.${i}`)).status, 401)
    assert.equal((await login(PASSWORD, '10.0.3.1')).status, 429, 'thirty failures in all')
    await limited.stop()
  })

  test('nothing unexpected reached the console', () => assert.deepEqual(errors, []))
})
