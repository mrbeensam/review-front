// End-to-end checks against the production preview, in the installed Chrome and Edge.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { AxeBuilder } from '@axe-core/playwright'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { reviews } from '../src/data/reviews.ts'
import { cameraPath, onScreen, phoneFrame } from '../src/animations/opening/camera.ts'
import { createGovernor } from '../src/animations/opening/governor.ts'
import { openingTokens as T } from '../src/animations/tokens.ts'

// Keeps the opening out of the way of the tests that are about the page.
const NO_OPENING = () => (window.__noOpening = true)
const root = fileURLToPath(new URL('..', import.meta.url))
const channels = (process.env.BROWSERS ?? 'chrome,msedge').split(',')
const DESKTOP = { width: 1440, height: 900 }
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
let server
let base

before(async () => {
  server = await preview({ root, preview: { port: Number(process.env.PORT ?? 4329), strictPort: true }, logLevel: 'error' })
  base = server.resolvedUrls.local[0].replace(/\/$/, '')
})
after(() => new Promise((done) => server.httpServer.close(done)))

/** Records every media element that is ever asked to play, detached ones included. */
function monitor() {
  const media = new Set()
  const play = HTMLMediaElement.prototype.play
  HTMLMediaElement.prototype.play = function () {
    media.add(this)
    return play.apply(this, arguments)
  }
  const list = () => [...media]
  window.__audible = () => list().filter((v) => !v.paused && !v.muted && v.volume > 0).length
  window.__previews = () => list().filter((v) => !v.paused && v.dataset.preview !== undefined).length
  window.__films = () => list().filter((v) => v.src.includes('/videos/opening/'))
  window.__maxAudible = 0
  setInterval(() => (window.__maxAudible = Math.max(window.__maxAudible, window.__audible())), 20)
}

describe('opening: quality and framing', () => {
  /** Feeds the governor frames of the given length from one moment of the sequence to another. */
  function run(governor, gap, from, to) {
    const changes = []
    for (let t = from; t < to; t += gap / 1000) {
      const change = governor.frame(gap, t)
      if (change) changes.push([Number(t.toFixed(2)), change])
    }
    return changes
  }

  test('neither start-up nor a single stall lowers the quality', () => {
    const governor = createGovernor('high')
    assert.deepEqual(run(governor, 90, 0, 1.5), [])
    assert.deepEqual(run(governor, 16.7, 1.5, 3), [])
    for (const stall of [120, 200, 900]) assert.equal(governor.frame(stall, 3), null)
    assert.deepEqual(run(governor, 16.7, 3, T.end), [])
  })

  test('lasting slowness lowers it, at most once a phase and out of sight', () => {
    const changes = run(createGovernor('high'), 25, 0, T.end)
    assert.deepEqual(changes.map(([, to]) => to), ['medium', 'light', 'low'])
    assert.ok(changes[0][0] >= 3, `first change at ${changes[0][0]}s`)
    const fast = (t) => t < T.rush + 0.45 || [[8.2, 9], [10.15, 10.65], [12.15, 12.5]].some(([a, b]) => t >= a && t <= b)
    changes.forEach(([t]) => assert.ok(fast(t), `change at ${t}s is in a fast move`))
  })

  test('ease restores it, and a step up that fails is not tried again', () => {
    const governor = createGovernor('high')
    assert.deepEqual(run(governor, 25, 0, 3.5).map(([, to]) => to), ['medium'])
    assert.deepEqual(run(governor, 16.7, 3.5, 10.5).map(([, to]) => to), ['high'])
    assert.deepEqual(run(governor, 25, 10.5, 12.5).map(([, to]) => to), ['medium'])
    assert.deepEqual(run(governor, 16.7, 12.5, 40), [])
  })

  const SCREENS = [[1280, 600], [1280, 720], [1440, 900], [1920, 1080], [390, 844], [320, 640]]
  const letters = [[96, 74], [548, 74], [96, 514], [548, 514]].map(([x, y]) => [x - 320, 320 - y, 0])
  const rim = Array.from({ length: 72 }, (_, i) => [320 * Math.cos((i * Math.PI) / 36), 320 * Math.sin((i * Math.PI) / 36), 0])

  test('frames the logo with room, clear of the Skip button', () => {
    for (const [width, height] of SCREENS) {
      const phone = phoneFrame(width)
      const { rest } = T.frame[phone ? 'phone' : 'wide']
      const size = Math.round(Math.min(Math.min(width, height) * rest.vmin, rest.max))
      const path = cameraPath(width / height, (fov) => ((height / size) * 320) / Math.tan((fov * Math.PI) / 360), phone)
      // The Skip button: 44px high, 24px up, a gutter in from the right and about 118px wide.
      const gutter = Math.min(72, Math.max(16, width * 0.04))
      const skip = { left: width - gutter - 118, top: height - 68 }
      const place = (t, points) => onScreen(path(t), width / height, points).map(([x, y]) => [((x + 1) * width) / 2, ((1 - y) * height) / 2])
      const clear = (points, t) => {
        for (const [x, y] of points) {
          assert.ok(x >= 0 && x <= width && y >= 0 && y <= height, `${width}x${height} at ${t}s: ${x.toFixed(0)},${y.toFixed(0)} is out of frame`)
          assert.ok(!(x > skip.left && y > skip.top), `${width}x${height} at ${t}s: under Skip`)
        }
      }
      for (const t of [9.2, 9.6, 10]) {
        clear(place(t, letters), t)
        clear(place(t, [[0, 320, 0]]), t)
      }
      for (const t of [10.8, 11.2, 12]) {
        const plate = place(t, rim)
        clear(plate, t)
        const span = (axis) => Math.max(...plate.map((p) => p[axis])) - Math.min(...plate.map((p) => p[axis]))
        if (phone) assert.ok(span(0) <= width * 0.81, `${width}x${height}: plate ${((span(0) / width) * 100).toFixed(0)}% wide`)
        else assert.ok(span(1) <= height * 0.69, `${width}x${height}: plate ${((span(1) / height) * 100).toFixed(0)}% high`)
      }
      assert.ok(size <= (phone ? 0.62 : 0.5) * Math.min(width, height) + 1)
    }
  })
})

for (const channel of channels) {
  describe(channel, () => {
    let browser
    before(async () => (browser = await chromium.launch({ channel, args: JSON.parse(process.env.ARGS ?? '[]') })))
    after(() => browser.close())

    async function visit(path = '/', { fresh = false, ...options } = {}, prepare) {
      const context = await browser.newContext({ viewport: DESKTOP, ...options })
      await context.addInitScript(monitor)
      if (!fresh) await context.addInitScript(NO_OPENING)
      const page = await context.newPage()
      page.errors = []
      page.on('console', (m) => ['error', 'warning'].includes(m.type()) && page.errors.push(m.text()))
      page.on('pageerror', (e) => page.errors.push(e.message))
      await prepare?.(page, context)
      await page.goto(base + path, { waitUntil: 'load' })
      await page.locator('#hero-title').waitFor()
      return page
    }
    const done = (page) => page.context().close()
    const wait = (page, ms) => page.waitForTimeout(ms)
    const show = (page, selector, block = 'start') =>
      page.locator(selector).first().evaluate((el, b) => el.scrollIntoView({ behavior: 'instant', block: b }), block)
    const card = (page, n) => page.locator('.card__button').nth(n)
    const dialog = (page) => page.locator('dialog.player')
    const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 8000 })
    const playerPlaying = (page) => until(page, () => {
      const v = document.querySelector('dialog.player video')
      return v && !v.paused && v.currentTime > 0.1
    })
    const playerGone = (page) => dialog(page).waitFor({ state: 'detached' })

    test('loads with the exact copy and no console errors or warnings', async () => {
      const page = await visit()
      const text = await page.evaluate(() => document.body.textContent.replace(/\s+/g, ' '))
      for (const copy of [
        'REAL PEOPLE. REAL EXPERIENCES.', 'Every Experience Has a Story.', 'Hear It From Them.',
        'Discover genuine experiences, honest feedback, and inspiring stories shared by the people themselves.',
        'Watch Their Stories', 'Explore All Reviews', 'One Story. A Real Experience.', 'A Wall of Real Experiences.',
        'Real Stories. In Their Own Words.', 'Every Story Deserves to Be Heard.', 'Real Stories. Real People. Real Impact.',
        'Every experience is different. Discover the stories, perspectives, and moments that make each journey unique.',
        'Explore More Stories',
      ]) assert.ok(text.includes(copy), copy)
      for (let y = 0; y < (await page.evaluate(() => document.body.scrollHeight)); y += 700) {
        await page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), y)
        await wait(page, 60)
      }
      assert.equal(await page.locator('.quotes, .stats').count(), 0, 'no quotes or numbers without real data')
      assert.equal(await page.getByText('Share Your Experience').count(), 0)
      assert.deepEqual(page.errors, [])
      await done(page)
    })

    test('quotation layout preview is clearly a placeholder', async () => {
      const page = await visit('/?preview=quotes')
      assert.match(await page.locator('.quotes blockquote').textContent(), /^Placeholder quotation 1\. This is not a real quote/)
      await done(page)
    })

    test('no horizontal overflow at any width', async () => {
      for (const width of [320, 375, 390, 430, 768, 1024, 1440, 1920, 2560]) {
        const page = await visit('/?preview=quotes', { viewport: { width, height: 800 }, reducedMotion: 'reduce' })
        // Root clipping would hide an overflow, so look for any box that sticks out and is not inside its own clip.
        const offenders = await page.evaluate(() => {
          const limit = document.documentElement.clientWidth + 1
          const clipped = (el) => {
            for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
              if (getComputedStyle(p).overflowX !== 'visible') return true
            }
            return false
          }
          return [...document.body.querySelectorAll('*')]
            .filter((el) => {
              const r = el.getBoundingClientRect()
              return r.width > 1 && (r.right > limit || r.left < -1) && !clipped(el) && !el.closest('.skip-link')
            })
            .map((el) => `${el.tagName}.${el.className} ${Math.round(el.getBoundingClientRect().right)}`)
            .slice(0, 5)
        })
        assert.deepEqual(offenders, [], `width ${width}`)
        await done(page)
      }
    })

    test('loops wrap without a visible jump', async () => {
      const page = await browser.newPage({ viewport: DESKTOP })
      await page.addInitScript(NO_OPENING)
      await page.clock.install()
      await page.goto(base)
      await page.locator('#hero-title').waitFor()
      async function follow(selector, loops) {
        await show(page, selector, 'center')
        await wait(page, 300)
        await page.clock.runFor(200)
        const sample = () =>
          page.locator(selector).evaluateAll((tracks) =>
            tracks.map((track) => {
              const x = new DOMMatrix(getComputedStyle(track).transform).m41
              const sets = [...track.children]
              return {
                x,
                width: track.parentElement.offsetWidth,
                total: track.scrollWidth,
                set: parseFloat(getComputedStyle(sets[0]).width),
                pitch: sets[1].offsetLeft - sets[0].offsetLeft,
                items: sets.flatMap((s) => [...s.children].map((i) => ({ key: i.querySelector('[data-film]').dataset.film, left: i.offsetLeft + x }))),
              }
            }),
          )
        let previous = await sample()
        const wraps = previous.map(() => 0)
        for (let step = 0; step < loops; step++) {
          await page.clock.runFor(1000)
          const current = await sample()
          current.forEach((row, r) => {
            const before = previous[r]
            assert.ok(Math.abs(row.set - row.pitch) <= 1, 'the loop distance includes the trailing gap')
            assert.ok(row.total - row.set >= Math.max(row.width, 2560), 'enough copies to cover 2560px')
            if (Math.abs(row.x - before.x) > row.set / 2) wraps[r]++
            const travelled = ((row.x - before.x + row.set * 1.5) % row.set) - row.set / 2
            assert.ok(Math.abs(travelled) > 3 && Math.abs(travelled) < 80, `steady drift, got ${travelled}`)
            // offsetLeft is a whole number of pixels, hence the 1.5px allowance.
            for (const item of before.items) {
              const expected = item.left + travelled
              if (expected < 0 || expected > row.width) continue
              assert.ok(row.items.some((i) => i.key === item.key && Math.abs(i.left - expected) <= 1.5), `seam at ${expected}; travelled ${travelled}; nearest ${Math.min(...row.items.filter((i) => i.key === item.key).map((i) => Math.abs(i.left - expected)))}`)
            }
          })
          previous = current
          if (wraps.every((n) => n > 0)) return
        }
        assert.fail(`no wrap observed: ${wraps}`)
      }
      await follow('.wall .loop__track', 260)
      await page.mouse.move(0, 0)
      await follow('.strip .loop__track', 260)
      await page.close()
    })

    test('player opens and closes keeping focus, scroll and layout', async () => {
      const page = await visit()
      await show(page, '.card__button >> nth=2', 'center')
      await wait(page, 500)
      const button = card(page, 2)
      const state = () => page.evaluate(() => [scrollY, Math.round(document.querySelector('.nav__brand').getBoundingClientRect().x), document.querySelector('.grid').getBoundingClientRect().width])
      const start = await state()
      for (const closeWith of ['Escape', 'button']) {
        await button.focus()
        await page.keyboard.press('Enter')
        await playerPlaying(page)
        assert.match(page.url(), /\/review\/placeholder-03$/)
        assert.equal(await dialog(page).getAttribute('aria-labelledby'), 'player-title')
        assert.deepEqual(await state(), start, 'scroll lock must not shift the page')
        await page.mouse.wheel(0, 600)
        for (let i = 0; i < 16; i++) {
          await page.keyboard.press(i < 12 ? 'Tab' : 'Shift+Tab')
          assert.ok(await page.evaluate(() => !!document.activeElement.closest('dialog.player')), 'focus stays inside')
        }
        if (closeWith === 'Escape') await page.keyboard.press('Escape')
        else await page.getByRole('button', { name: 'Close player' }).click()
        await playerGone(page)
        assert.equal(new URL(page.url()).pathname, '/')
        assert.deepEqual(await state(), start)
        assert.equal(await button.evaluate((el) => el === document.activeElement), true, 'focus returns to the opener')
        assert.equal(await page.evaluate(() => window.__audible()), 0)
      }
      assert.deepEqual(page.errors, [])
      await done(page)
    })

    test('player controls: seek, pause, mute, captions, keyboard, fullscreen', async () => {
      const page = await visit()
      await show(page, '#reviews')
      await card(page, 0).click()
      await playerPlaying(page)
      const video = () => page.locator('dialog.player video').evaluate((v) => ({ t: v.currentTime, paused: v.paused, muted: v.muted, track: v.textTracks[0]?.mode, cues: v.textTracks[0]?.cues?.length }))
      const progress = () => page.locator('.seek').evaluate((el) => parseFloat(el.style.getPropertyValue('--progress')))
      await page.getByRole('slider', { name: 'Seek' }).fill('9')
      await until(page, () => document.querySelector('dialog.player video').currentTime >= 9)
      await wait(page, 150)
      assert.ok((await progress()) > 49 && (await progress()) < 60)
      await page.keyboard.press('k')
      const held = [await video(), await progress()]
      await wait(page, 500)
      assert.equal(held[0].paused, true)
      assert.equal((await video()).t, held[0].t)
      assert.equal(await progress(), held[1])
      await page.keyboard.press('ArrowRight')
      await wait(page, 200)
      assert.ok(Math.abs((await video()).t - held[0].t - 5) < 0.3, 'arrow seeks five seconds')
      await page.keyboard.press('ArrowLeft')
      await page.keyboard.press('m')
      assert.equal((await video()).muted, true)
      await page.keyboard.press('m')
      assert.equal((await video()).muted, false)
      await page.locator('dialog.player').focus()
      await page.keyboard.press(' ')
      await playerPlaying(page)
      await page.keyboard.press('c')
      await until(page, () => document.querySelector('dialog.player video').textTracks[0].cues?.length === 3)
      assert.equal((await video()).track, 'showing')
      await page.keyboard.press('c')
      assert.equal((await video()).track, 'disabled')
      await page.keyboard.press('f')
      await until(page, () => !!document.fullscreenElement)
      await page.keyboard.press('f')
      await until(page, () => !document.fullscreenElement)
      assert.deepEqual(page.errors, [])
      await done(page)
    })

    test('never more than one audible video, across every path', async () => {
      const page = await visit()
      await page.evaluate(() => (document.documentElement.style.scrollBehavior = 'auto'))
      const audible = () => page.evaluate(() => window.__audible())
      const reelPlaying = () => until(page, () => !document.querySelector('.reels video').paused)

      await show(page, '.reels__stage', 'center')
      await page.getByRole('button', { name: 'Play reel' }).click()
      await reelPlaying()
      assert.equal(await audible(), 1)
      await page.getByRole('button', { name: 'Next reel' }).click()
      await reelPlaying()
      await page.getByRole('button', { name: 'Previous reel' }).click()
      await reelPlaying()
      assert.equal(await audible(), 1)

      // Open the player on top of a playing reel, from a click that does not scroll the reel away first.
      await page.locator('.featured .film-button').evaluate((el) => el.click())
      await playerPlaying(page)
      assert.equal(await audible(), 1)
      assert.equal(await page.evaluate(() => window.__previews()), 0, 'previews stop while the player is open')
      assert.equal(await page.locator('.reels video').evaluate((v) => v.paused), true)
      for (const name of ['Next film', 'Next film', 'Previous film']) {
        await dialog(page).getByRole('button', { name, exact: true }).click()
        await playerPlaying(page)
        assert.equal(await audible(), 1)
      }
      await page.keyboard.press('Escape')
      await playerGone(page)
      await wait(page, 300)
      assert.equal(await audible(), 0)

      await show(page, '.reels__stage', 'center')
      await page.getByRole('button', { name: 'Play reel' }).click()
      await reelPlaying()
      await page.locator('.card__button').first().evaluate((el) => el.click())
      await playerPlaying(page)
      assert.equal(await audible(), 1)
      await page.goBack()
      await playerGone(page)
      assert.equal(await audible(), 0)

      // Scrolling the reel away pauses it.
      await show(page, '.reels__stage', 'center')
      await page.getByRole('button', { name: 'Play reel' }).click()
      await reelPlaying()
      await show(page, '.footer')
      await until(page, () => document.querySelector('.reels video').paused)
      assert.equal(await page.evaluate(() => window.__maxAudible), 1)
      assert.deepEqual(page.errors, [])
      await done(page)
    })

    test('reel progress, segments, autoplay next on and off, arrow keys', async () => {
      const page = await visit()
      await show(page, '.reels__stage', 'center')
      const current = () => page.locator('.segments [aria-current="true"]').getAttribute('aria-label')
      const fill = (i) => page.locator('.segments i').nth(i).evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a)
      const nearEnd = () => page.locator('.reels video').evaluate((v) => (v.currentTime = v.duration - 0.4))
      const playing = () => until(page, () => { const v = document.querySelector('.reels video'); return !v.paused && v.currentTime > 0.2 })

      await page.getByRole('button', { name: 'Play reel' }).click()
      await playing()
      const first = await fill(0)
      await wait(page, 500)
      assert.ok((await fill(0)) > first, 'progress advances with the video')
      await page.getByRole('button', { name: 'Pause reel' }).click()
      const paused = await fill(0)
      await wait(page, 500)
      assert.equal(await fill(0), paused, 'progress stops when paused')

      await page.getByRole('button', { name: /^Film 3:/ }).click()
      assert.match(await current(), /^Film 3:/)
      assert.equal(await page.locator('.reels video').evaluate((v) => v.getAttribute('src')), null, 'a paused reel loads nothing')
      await page.getByRole('button', { name: 'Play reel' }).click()
      await playing()
      await nearEnd()
      await until(page, () => /^Film 4:/.test(document.querySelector('.segments [aria-current="true"]').ariaLabel))
      await playing()

      await page.getByRole('button', { name: 'Autoplay next film' }).click()
      await nearEnd()
      await until(page, () => document.querySelector('.reels video').ended)
      await wait(page, 600)
      assert.match(await current(), /^Film 4:/)
      assert.equal(await fill(3), 1)

      await page.locator('.reels__stage').focus()
      await page.keyboard.press('ArrowRight')
      assert.match(await current(), /^Film 5:/)
      await page.keyboard.press('ArrowLeft')
      assert.match(await current(), /^Film 4:/)
      await page.getByRole('button', { name: 'Mute reel' }).click()
      assert.equal(await page.locator('.reels video').evaluate((v) => v.muted), true)
      assert.deepEqual(page.errors, [])
      await done(page)
    })

    test('the page still scrolls with the wheel over the reel', async () => {
      const page = await visit()
      await show(page, '.reels__stage', 'center')
      await wait(page, 300)
      const box = await page.locator('.reels__stage').boundingBox()
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      const from = await page.evaluate(() => scrollY)
      await page.mouse.wheel(0, 500)
      await until(page, (y) => scrollY > y + 300, from)
      await done(page)
    })

    test('phone: swipe the reel, scroll past it, tap to open, menu', async () => {
      const page = await visit('/', PHONE)
      const cdp = await page.context().newCDPSession(page)
      // Raw touch events: the browser decides from touch-action whether they scroll or reach the page.
      async function swipe(dx, dy) {
        const box = await page.locator('.reels__stage').boundingBox()
        const x = box.x + box.width * 0.4
        const y = Math.min(Math.max(box.y + box.height * 0.3, 120), 500) + (dy < 0 ? 250 : 0)
        const touch = (type, step) =>
          cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x + (dx * step) / 8, y: y + (dy * step) / 8 }] })
        await touch('touchStart', 0)
        for (let step = 1; step <= 8; step++) await touch('touchMove', step)
        await touch('touchEnd')
        await wait(page, 500)
      }
      const current = () => page.locator('.segments [aria-current="true"]').getAttribute('aria-label')
      await show(page, '.reels__stage')
      await wait(page, 500)
      await swipe(-160, 0)
      assert.match(await current(), /^Film 2:/)
      await swipe(160, 0)
      assert.match(await current(), /^Film 1:/)
      await swipe(160, 0)
      assert.match(await current(), /^Film 1:/, 'the first film is an edge')
      const from = await page.evaluate(() => scrollY)
      await swipe(0, -300)
      assert.ok((await page.evaluate(() => scrollY)) > from + 150, 'vertical swipe scrolls the page')

      await show(page, '#reviews')
      await card(page, 1).tap()
      await playerPlaying(page)
      await page.getByRole('button', { name: 'Close player' }).tap()
      await playerGone(page)

      await page.getByRole('button', { name: 'Open menu' }).tap()
      await page.locator('.menu').getByRole('link', { name: 'Stories', exact: true }).tap()
      assert.equal(await page.locator('.menu').evaluate((d) => d.open), false)
      await until(page, () => Math.abs(document.querySelector('#stories').getBoundingClientRect().top) < 120)
      assert.deepEqual(page.errors, [])
      await done(page)
    })

    test('filters rearrange, count, and set aria-pressed', async () => {
      const page = await visit()
      await show(page, '#reviews')
      for (const category of ['Sample B', 'Sample C', 'All']) {
        const button = page.locator('.filters button', { hasText: category })
        await button.click()
        await wait(page, 900)
        const expected = reviews.filter((r) => category === 'All' || r.categories.includes(category)).length
        assert.equal(await button.getAttribute('aria-pressed'), 'true')
        assert.equal(await page.locator('.filters [aria-pressed="true"]').count(), 1)
        assert.equal(await page.locator('.card:visible').count(), expected)
        assert.equal(await page.locator('.reviews__count').textContent(), `${expected} films`)
        const overlaps = await page.locator('.card:visible .card__body').evaluateAll((els) => {
          const r = els.map((e) => e.getBoundingClientRect())
          return r.some((a, i) => r.slice(i + 1).some((b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1))
        })
        assert.equal(overlaps, false, 'cards do not overlap after rearranging')
      }
      assert.equal(await page.locator('.search').count(), 0, 'search appears only from 20 films')
      assert.deepEqual(page.errors, [])
      await done(page)
    })

    test('carousel: drag moves without opening, click opens, buttons and pause work', async () => {
      const page = await visit()
      await show(page, '.strip', 'center')
      const x = () => page.locator('.strip .loop__track').evaluate((el) => new DOMMatrix(el.style.transform).m41)
      const box = await page.locator('.strip').boundingBox()
      const y = box.y + box.height - 120
      await page.mouse.move(700, y)
      await wait(page, 100)
      const held = await x()
      await wait(page, 400)
      assert.equal(await x(), held, 'hover pauses the drift')
      await page.mouse.down()
      await page.mouse.move(400, y, { steps: 10 })
      await page.mouse.up()
      assert.ok(Math.abs(held - (await x()) - 300) < 2, 'drag follows the pointer')
      await wait(page, 300)
      assert.equal(await dialog(page).count(), 0, 'a drag is not a click')
      await page.mouse.click(400, y)
      await playerPlaying(page)
      await page.keyboard.press('Escape')
      await playerGone(page)

      await page.mouse.move(5, 5)
      await page.evaluate(() => document.activeElement.blur())
      const drifting = await x()
      await wait(page, 500)
      assert.notEqual(await x(), drifting)
      await page.getByRole('button', { name: 'Pause the film strip' }).click()
      const paused = await x()
      await wait(page, 400)
      assert.equal(await x(), paused)
      await page.getByRole('button', { name: 'Next films' }).click()
      await wait(page, 900)
      assert.notEqual(await x(), paused)
      assert.equal(await page.locator('.strip [aria-hidden="true"] button:not([tabindex="-1"])').count(), 0)
      assert.equal(await page.locator('.wall button, .wall a, .wall [tabindex]').count(), 0)
      assert.deepEqual(page.errors, [])
      await done(page)
    })

    test('previews are lazy, limited, and pause off-screen, when hidden and on request', async () => {
      for (const [options, limit] of [[{}, 6], [PHONE, 2]]) {
        const requests = []
        const page = await visit('/', options, (p) => p.on('request', (r) => requests.push(r.url())))
        await wait(page, 2000)
        const previews = new Set(requests.filter((url) => url.includes('/videos/previews/')))
        assert.equal(requests.filter((url) => url.includes('/videos/reviews/')).length, 0, 'no full film before it is opened')
        assert.ok(previews.size >= 1 && previews.size <= limit, `${previews.size} previews requested, limit ${limit}`)
        const playing = await page.evaluate(() => window.__previews())
        assert.ok(playing >= 1 && playing <= limit, `${playing} playing`)

        await page.evaluate(() => {
          Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
          document.dispatchEvent(new Event('visibilitychange'))
        })
        assert.equal(await page.evaluate(() => window.__previews()), 0, 'hidden tab')
        await page.evaluate(() => {
          delete document.hidden
          document.dispatchEvent(new Event('visibilitychange'))
        })
        await until(page, () => window.__previews() > 0)

        await page.getByRole('button', { name: 'Pause the film wall' }).click()
        await wait(page, 300)
        const x = () => page.locator('.wall .loop__track').first().evaluate((el) => el.style.transform)
        const still = await x()
        await wait(page, 400)
        assert.equal(await x(), still)
        assert.equal(await page.evaluate(() => window.__previews()), 0, 'wall paused')
        await page.getByRole('button', { name: 'Play the film wall' }).click()
        await until(page, () => window.__previews() > 0)

        await show(page, '.footer')
        await wait(page, 600)
        assert.equal(await page.evaluate(() => window.__previews()), 0, 'off-screen')
        await done(page)
      }
    })

    test('deep link, Back and Forward, unknown id', async () => {
      const page = await visit('/review/placeholder-05')
      await dialog(page).waitFor()
      assert.equal(await page.locator('#player-title').textContent(), 'Placeholder film 05')
      assert.equal(await page.title(), 'Placeholder film 05 — NFSkills')
      await wait(page, 700)
      assert.equal(await page.locator('dialog.player video').evaluate((v) => v.paused), true, 'no sound without a gesture')
      await page.keyboard.press('Escape')
      await playerGone(page)
      assert.equal(new URL(page.url()).pathname, '/')

      await show(page, '.card__button', 'center')
      await wait(page, 500)
      const from = await page.evaluate(() => scrollY)
      await card(page, 0).click()
      await playerPlaying(page)
      await page.goBack()
      await playerGone(page)
      assert.equal(new URL(page.url()).pathname, '/')
      assert.ok(Math.abs((await page.evaluate(() => scrollY)) - from) < 2)
      await page.goForward()
      await dialog(page).waitFor()
      assert.match(page.url(), /placeholder-01$/)
      assert.deepEqual(page.errors, [])
      await done(page)

      const unknown = await visit('/review/does-not-exist')
      await wait(unknown, 500)
      assert.equal(await dialog(unknown).count(), 0)
      assert.ok(await unknown.locator('#hero-title').isVisible())
      await done(unknown)
    })

    test('a broken film shows an error and Retry recovers', async () => {
      const file = '**/videos/reviews/placeholder-01.mp4'
      const page = await visit('/', {}, (p) => p.route(file, (route) => route.abort()))
      await show(page, '#reviews')
      await card(page, 0).click()
      await page.getByRole('alert').getByText('could not be loaded').waitFor()
      await page.unroute(file)
      await page.getByRole('button', { name: 'Retry' }).click()
      await playerPlaying(page)
      assert.equal(await page.getByRole('alert').count(), 0)
      await done(page)
    })

    test('share copies the link, and falls back to showing it', async () => {
      const page = await visit('/', {}, async (p, context) => {
        await context.grantPermissions(['clipboard-read', 'clipboard-write'])
        await p.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }))
      })
      await show(page, '#reviews')
      await card(page, 0).click()
      await dialog(page).getByRole('button', { name: 'Share Placeholder film 01' }).click()
      await dialog(page).getByText('Link copied').waitFor()
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `${base}/review/placeholder-01`)
      await page.evaluate(() => (navigator.clipboard.writeText = () => Promise.reject(new Error('denied'))))
      await dialog(page).getByRole('button', { name: 'Next film', exact: true }).click()
      await dialog(page).getByRole('button', { name: /^Share/ }).click()
      assert.equal(await dialog(page).getByRole('textbox', { name: 'Link to this film' }).inputValue(), `${base}/review/placeholder-02`)
      await done(page)
    })

    test('reduced motion: still, complete and without autoplay', async () => {
      const page = await visit('/', { reducedMotion: 'reduce' })
      await wait(page, 1200)
      assert.equal(await page.locator('video[data-preview]').count(), 0)
      assert.equal(await page.locator('.hero__pause').count(), 0)
      const transforms = () => page.locator('.loop__track').evaluateAll((els) => els.map((e) => e.style.transform).join())
      const still = await transforms()
      await wait(page, 600)
      assert.equal(await transforms(), still)
      const hidden = await page.evaluate(() =>
        [...document.querySelectorAll('h1, h2, h3, p, a, img, .word > span')].filter((el) => {
          const style = getComputedStyle(el)
          return style.opacity === '0' || (el.matches('.word > span') && style.transform !== 'none')
        }).length,
      )
      assert.equal(hidden, 0)
      await show(page, '#reviews')
      await card(page, 0).click()
      await playerPlaying(page)
      await page.keyboard.press('Escape')
      await playerGone(page)
      assert.deepEqual(page.errors, [])
      await done(page)
    })

    test('no content is left invisible after scrolling the animated page', async () => {
      const page = await visit()
      for (const selector of ['#featured', '#reviews', '#reels', '.carousel', '#stories', '.closing', '.footer']) {
        await show(page, selector)
        await wait(page, 1500)
        const stuck = await page.locator(selector).evaluate((section) =>
          [...section.querySelectorAll('h2, h3, p, a, button, img, .word > span')].filter((el) => {
            const r = el.getBoundingClientRect()
            if (r.bottom < 0 || r.top > innerHeight * 0.85) return false
            const moved = el.matches('.word > span') && getComputedStyle(el).transform !== 'none'
            return getComputedStyle(el).opacity === '0' || moved
          }).map((el) => el.textContent || el.tagName),
        )
        assert.deepEqual(stuck, [], selector)
      }
      await done(page)
    })

    test('phone: reel controls sit in one row below the film', async () => {
      for (const width of [320, 390]) {
        const page = await visit('/', { ...PHONE, viewport: { width, height: 700 } })
        await show(page, '.reels__stage')
        const stage = await page.locator('.reels__stage').boundingBox()
        const buttons = await page.locator('.reels__controls .icon-button').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()))
        assert.ok(buttons.length >= 5)
        for (const button of buttons) {
          assert.ok(button.top >= stage.y + stage.height, `no button over the film at ${width}`)
          assert.ok(button.left >= 0 && button.right <= width, `inside the screen at ${width}`)
          assert.ok(button.width >= 44 && button.height >= 44)
          assert.equal(button.top, buttons[0].top, 'one row')
        }
        await done(page)
      }
    })

    test('the open player hides the page behind it', async () => {
      for (const options of [{}, PHONE]) {
        const page = await visit('/', options)
        await show(page, '#reviews')
        await card(page, 0).click()
        await playerPlaying(page)
        await wait(page, 800)
        const [colour, opacity] = await page.locator('.player__backdrop').evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).opacity])
        const alpha = Number(colour.match(/[\d.]+/g)[3] ?? 1)
        assert.ok(alpha * Number(opacity) >= 0.98, `backdrop ${colour} at opacity ${opacity}`)
        await done(page)
      }
    })

    test('hero text keeps AA contrast on narrow screens, even over pure white films', async () => {
      for (const viewport of [{ width: 320, height: 640 }, { width: 390, height: 844 }, { width: 768, height: 1024 }]) {
        const page = await visit('/', { viewport, reducedMotion: 'reduce' })
        await page.evaluate(() => document.fonts.ready)
        const targets = await page.evaluate(() =>
          ['.nav__brand span', '.label', '.hero__title .word:not(:has(em))', '.hero__title em', '.hero__sub', '.hero__description', '.hero__actions .button--ghost'].map((selector) => {
            const elements = [...document.querySelectorAll(selector)]
            const size = parseFloat(getComputedStyle(elements[0]).fontSize)
            const boxes = elements.flatMap((el) => {
              const range = document.createRange()
              range.selectNodeContents(el)
              return [...range.getClientRects()].map((r) => r.toJSON())
            })
            return { selector, boxes, colour: getComputedStyle(elements[0]).color.match(/\d+/g).slice(0, 3).map(Number), needed: size >= 24 ? 3 : 4.5 }
          }),
        )
        // White films are the worst case. Hide the lettering and read what is left behind it.
        await page.addStyleTag({
          content: `.wall .frame { background: #fff !important } .wall .poster { visibility: hidden }
            .hero__text *, .nav__brand { color: transparent !important; text-shadow: none !important }`,
        })
        await wait(page, 300)
        const image = (await page.screenshot()).toString('base64')
        const results = await page.evaluate(async ([data, list]) => {
          const picture = new Image()
          picture.src = `data:image/png;base64,${data}`
          await picture.decode()
          const canvas = new OffscreenCanvas(picture.width, picture.height)
          const context = canvas.getContext('2d')
          context.drawImage(picture, 0, 0)
          const luminance = (rgb) => {
            const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
            return 0.2126 * r + 0.7152 * g + 0.0722 * b
          }
          return list.map(({ selector, boxes, colour, needed }) => {
            let brightest = 0
            for (const box of boxes) {
              const pixels = context.getImageData(box.x, box.y, Math.max(1, box.width), Math.max(1, box.height)).data
              for (let i = 0; i < pixels.length; i += 4) brightest = Math.max(brightest, luminance([pixels[i], pixels[i + 1], pixels[i + 2]]))
            }
            return { selector, needed, ratio: +((luminance(colour) + 0.05) / (brightest + 0.05)).toFixed(2) }
          })
        }, [image, targets])
        console.log(`contrast ${viewport.width}: ${results.map((r) => `${r.selector.split(' ').pop()} ${r.ratio}`).join(', ')}`)
        assert.deepEqual(results.filter((r) => r.ratio < r.needed), [], `width ${viewport.width}`)
        await done(page)
      }
    })

    test('axe finds no WCAG violations', async () => {
      const scan = async (page, label) => {
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
        assert.deepEqual(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(', ')}`), [], label)
      }
      for (const options of [{}, PHONE]) {
        const page = await visit('/?preview=quotes', { ...options, reducedMotion: 'reduce' })
        await scan(page, 'page')
        await show(page, '#reviews')
        await card(page, 0).click()
        await playerPlaying(page)
        await scan(page, 'player')
        await page.keyboard.press('Escape')
        await playerGone(page)
        if (options.isMobile) {
          await page.getByRole('button', { name: 'Open menu' }).click()
          await scan(page, 'menu')
        }
        await done(page)
      }
    })

    test('built film pages: own metadata, placeholders kept out of search', () => {
      const html = readFileSync(`${root}/dist/review/placeholder-03/index.html`, 'utf8')
      assert.match(html, /<title>Placeholder film 03 — NFSkills<\/title>/)
      assert.match(html, /name="robots" content="noindex"/)
      assert.doesNotMatch(html, /VideoObject/)
      assert.doesNotMatch(readFileSync(`${root}/dist/index.html`, 'utf8'), /noindex/)
    })

    describe('opening', () => {
      const TOTAL = 14.3
      const FRONT = 13.3
      const fresh = (path = '/', options = {}, prepare) => visit(path, { fresh: true, ...options }, prepare)
      const overlay = (page) => page.locator('.opening')
      const ended = (page) => overlay(page).waitFor({ state: 'detached', timeout: 30000 })
      const running = (page) => until(page, () => Number(document.querySelector('.opening')?.dataset.time) > 0.3)
      const skip = async (page) => {
        await page.getByRole('button', { name: 'Skip intro' }).click()
        await ended(page)
      }
      const absent = async (page, label) => {
        await wait(page, 300)
        assert.equal(await overlay(page).count(), 0, label)
      }
      const brandShown = (page) =>
        page.evaluate(() => {
          const image = document.querySelector('.nav__brand img')
          return getComputedStyle(image).visibility === 'visible' && getComputedStyle(image.nextElementSibling).opacity === '1' && !document.documentElement.classList.contains('is-opening')
        })

      /** Opens the page on a paused clock, so the opening can be stopped at an exact moment. */
      async function clocked(options = {}) {
        const context = await browser.newContext({ viewport: DESKTOP, ...options })
        await context.addInitScript(monitor)
        const page = await context.newPage()
        await page.clock.install({ time: 0 })
        await page.clock.pauseAt(1000)
        await page.goto(base)
        await overlay(page).waitFor()
        const time = () => page.evaluate(() => Number(document.querySelector('.opening')?.dataset.time ?? -1))
        for (let i = 0; i < 200 && (await time()) < 0; i++) {
          await page.clock.runFor(20)
          await new Promise((done) => setTimeout(done, 40))
        }
        async function seek(target) {
          let now = await time()
          while (now >= 0 && now < target) {
            await page.clock.runFor(Math.max(16, Math.min(200, Math.round((target - now) * 1000))))
            now = await time()
          }
        }
        return { page, seek, time }
      }

      /** Decodes screenshots in the page and hands their pixels to a function. */
      const pixels = (page, images, fn, arg) =>
        page.evaluate(
          async ([sources, source, extra]) => {
            const decoded = await Promise.all(
              sources.map(async (url) => {
                const picture = new Image()
                picture.src = url
                await picture.decode()
                const canvas = document.createElement('canvas')
                canvas.width = picture.naturalWidth
                canvas.height = picture.naturalHeight
                const context = canvas.getContext('2d', { willReadFrequently: true })
                context.drawImage(picture, 0, 0)
                return context.getImageData(0, 0, canvas.width, canvas.height)
              }),
            )
            return new Function(`return ${source}`)()(decoded, extra)
          },
          [images, fn.toString(), arg],
        )
      const png = (buffer) => `data:image/png;base64,${buffer.toString('base64')}`

      for (const [label, options] of [['desktop', {}], ['phone', PHONE]]) {
        test(`plays right through on ${label} and hands over to the hero`, async () => {
          const page = await fresh('/', options, (p) =>
            p.addInitScript(() => {
              window.__reached = 0
              new MutationObserver(() => (window.__reached = Math.max(window.__reached, Number(document.querySelector('.opening')?.dataset.time ?? 0)))).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-time'] })
            }),
          )
          const button = page.getByRole('button', { name: 'Skip intro' })
          await button.waitFor()
          const box = await button.boundingBox()
          assert.ok(box.height >= 44 && box.x + box.width <= page.viewportSize().width)
          await running(page)
          assert.equal(await page.evaluate(() => window.__previews()), 0, 'no preview plays underneath')
          const from = Date.now()
          await ended(page)
          assert.ok(Date.now() - from < 22000)
          assert.ok((await page.evaluate(() => window.__reached)) >= FRONT, 'it was not cut short')
          assert.equal(await brandShown(page), true)
          await wait(page, 1800)
          assert.equal(await page.locator('.hero__title .word > span').evaluateAll((els) => els.filter((e) => getComputedStyle(e).transform !== 'none').length), 0)
          assert.ok(await page.locator('.hero__badge img').isVisible())
          assert.ok((await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0)
          assert.equal(await page.getByRole('link', { name: 'NFSkills' }).count(), 1)
          assert.equal(await page.locator('canvas').count(), 0)
          assert.deepEqual(page.errors, [])
          await done(page)
        })
      }

      test('plays on the first load and again on every reload, from anywhere on the page', async () => {
        const page = await fresh()
        await running(page)
        await skip(page)
        await page.reload()
        await running(page)
        await skip(page)

        // Scrolled well down, with the address of a section.
        await page.locator('.nav__links a[href="#reviews"]').click()
        await until(page, () => scrollY > 600 && location.hash === '#reviews')
        await page.reload()
        await running(page)
        await wait(page, 800)
        assert.deepEqual(await page.evaluate(() => [scrollY, location.hash]), [0, ''])
        assert.equal(await overlay(page).count(), 1, 'restoring the old position did not end it')
        await skip(page)
        assert.equal(await page.evaluate(() => scrollY), 0)
        assert.deepEqual(page.errors, [])
        await done(page)
      })

      test('on a phone, plays on every reload from far down the page', async () => {
        const page = await fresh('/', PHONE)
        await skip(page)
        for (let run = 0; run < 10; run++) {
          await page.evaluate(() => scrollTo({ top: 3000, behavior: 'instant' }))
          await wait(page, 200)
          await page.reload()
          await running(page)
          await wait(page, 800)
          assert.deepEqual(await page.evaluate(() => [scrollY, document.querySelectorAll('.opening:not(.is-leaving)').length]), [0, 1], `reload ${run + 1}`)
          await skip(page)
        }
        assert.deepEqual(page.errors, [])
        await done(page)
      })

      test('does not play on film links, section links, back and forward, or from within the page', async () => {
        const film = await fresh('/review/placeholder-01')
        await absent(film, 'film link')
        await film.reload()
        await film.locator('#hero-title').waitFor()
        await absent(film, 'film link, reloaded')
        // Closing the player goes to the home page without loading it.
        await film.keyboard.press('Escape')
        await playerGone(film)
        await absent(film, 'player closed')
        await done(film)

        const section = await fresh('/#reviews')
        await absent(section, 'section link')
        await done(section)

        const page = await fresh()
        await running(page)
        await skip(page)
        await page.locator('.nav__links a[href="#reviews"]').click()
        await page.locator('.nav__brand').click()
        await absent(page, 'navigation within the page')
        await page.goto(`${base}/branding/favicon.png`)
        await page.goBack()
        await page.locator('#hero-title').waitFor()
        await absent(page, 'back')
        await done(page)
      })

      test('does not play with reduced motion or without WebGL', async () => {
        for (const [options, prepare] of [
          [{ reducedMotion: 'reduce' }],
          [{}, (p) => p.addInitScript(() => (HTMLCanvasElement.prototype.getContext = () => null))],
        ]) {
          const page = await fresh('/', options, prepare)
          await absent(page, 'excluded')
          await page.reload()
          await page.locator('#hero-title').waitFor()
          await absent(page, 'excluded, reloaded')
          assert.equal(await brandShown(page), true)
          assert.ok(await page.locator('.hero__badge img').isVisible())
          if (options.reducedMotion) assert.equal(await page.getByRole('button', { name: 'Replay opening' }).count(), 0)
          await done(page)
        }
      })

      test('the hero badge stands clear of the words and buttons, and leaves when there is no room', async () => {
        for (const [width, height, badge] of [[1440, 900, 333], [1024, 700, 259], [768, 1024, 104], [390, 844, 104], [360, 640, 0]]) {
          const page = await visit('/', { viewport: { width, height }, reducedMotion: 'reduce' })
          const found = await page.evaluate(() => {
            const box = (selector) => document.querySelector(selector).getBoundingClientRect()
            const image = box('.hero__badge')
            const words = ['.label', '.hero__title .word', '.hero__description', '.hero__actions'].flatMap((s) => [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect()))
            return {
              size: Math.round(image.width),
              overlaps: words.filter((w) => image.width && w.left < image.right && w.right > image.left && w.top < image.bottom && w.bottom > image.top).length,
              top: image.top,
              buttons: box('.hero__actions').bottom,
            }
          })
          assert.ok(Math.abs(found.size - badge) <= 2, `${width}x${height}: ${found.size}px`)
          assert.equal(found.overlaps, 0, `${width}x${height}`)
          if (badge) assert.ok(found.top > 0 && found.buttons <= height, `${width}x${height}: ${JSON.stringify(found)}`)
          await done(page)
        }
      })

      test('the resting frame is the supplied logo, pixel for pixel', async () => {
        const { page, seek } = await clocked()
        await seek(FRONT + 0.02)
        const shot = await page.screenshot()
        const width = await page.evaluate(() => document.querySelector('.opening').clientWidth)
        const { vmin, max } = T.frame.wide.rest
        const size = Math.round(Math.min(900 * vmin, max))
        const rest = { size, x: Math.round((width - size) / 2), y: Math.round((900 - size) / 2) }
        const plain = await browser.newPage({ viewport: { width: size, height: size } })
                await plain.setContent(`<body style="margin:0;background:#080808"><img src="${base}/branding/nfskills-original.png" style="display:block;width:${size}px;height:${size}px"></body>`)
        await plain.locator('img').evaluate((img) => img.decode())
        const reference = await plain.screenshot()
        await plain.close()
        const result = await pixels(
          page,
          [png(shot), png(reference)],
          ([screen, logo], at) => {
            let total = 0
            let count = 0
            let off = 0
            // Everything inside the ring's outer edge.
            for (let y = 0; y < at.size; y++) {
              for (let x = 0; x < at.size; x++) {
                if (Math.hypot(x + 0.5 - at.size / 2, y + 0.5 - at.size / 2) > at.size / 2 - 2) continue
                const a = ((at.y + y) * screen.width + at.x + x) * 4
                const b = (y * logo.width + x) * 4
                let worst = 0
                for (let c = 0; c < 3; c++) {
                  const difference = Math.abs(screen.data[a + c] - logo.data[b + c])
                  total += difference
                  worst = Math.max(worst, difference)
                }
                count++
                if (worst > 16) off++
              }
            }
            return { mean: total / count / 3, off: off / count, count }
          },
          rest,
        )
        console.log(`resting frame vs original: mean difference ${result.mean.toFixed(3)} of 255, ${(result.off * 100).toFixed(3)}% of ${result.count} pixels differ by more than 16`)
        assert.ok(result.mean < 2 && result.off < 0.005)
        await page.context().close()
      })

      for (const [label, options, home] of [
        ['desktop, on the hero badge', {}, '.hero__badge img'],
        ['phone, on the hero badge', PHONE, '.hero__badge img'],
        ['a small phone, on the nav badge', { ...PHONE, viewport: { width: 360, height: 640 } }, '.nav__brand img'],
      ]) {
        test(`lands within 1px: ${label}`, async () => {
          const { page, seek } = await clocked(options)
          await seek(TOTAL - 0.045)
          const target = await page.locator(home).boundingBox()
          const clip = { x: Math.floor(target.x) - 4, y: Math.floor(target.y) - 4, width: Math.ceil(target.width) + 8, height: Math.ceil(target.height) + 8 }
          assert.equal(await overlay(page).count(), 1)
          const last = await page.screenshot({ clip })
          await page.clock.runFor(900)
          await ended(page)
          const settled = await page.screenshot({ clip })
          // The extent of the white disc in each, leaving out the films in the corners.
          const [a, b] = await pixels(page, [png(last), png(settled)], (images) =>
            images.map(({ data, width, height }) => {
              const box = [1e9, 1e9, -1, -1]
              for (let i = 0; i < data.length; i += 4) {
                const x = (i / 4) % width
                const y = Math.floor(i / 4 / width)
                if (Math.hypot(x - width / 2, y - height / 2) > width / 2 - 2) continue
                if (Math.min(data[i], data[i + 1], data[i + 2]) < 225) continue
                box[0] = Math.min(box[0], x)
                box[1] = Math.min(box[1], y)
                box[2] = Math.max(box[2], x)
                box[3] = Math.max(box[3], y)
              }
              return box
            }),
          )
          assert.ok(a[2] - a[0] > 25, 'the badge is in the last frame')
          a.forEach((edge, i) => assert.ok(Math.abs(edge - b[i]) <= 1, `edge ${i}: ${a} vs ${b}`))
          await page.context().close()
        })
      }

      test('a stall as it starts does not lower the quality', async () => {
        const { page, seek } = await clocked()
        const quality = () => page.evaluate(() => document.querySelector('.opening').dataset.quality)
        assert.equal(await quality(), 'high')
        await seek(0.5)
        await page.clock.fastForward(900)
        await seek(T.inside[0])
        assert.equal(await quality(), 'high')
        await page.context().close()
      })

      test('the films move inside the wells', async () => {
        const { page, seek } = await clocked()
        await seek(11.2) // where the camera all but stands still
        const film = (action) => page.evaluate((a) => window.__films().forEach((v) => v.src.includes('atlas') && v[a]()), action)
        const frame = async (pause) => {
          await new Promise((done) => setTimeout(done, pause))
          await page.clock.runFor(16)
          return png(await page.screenshot({ clip: { x: 500, y: 160, width: 460, height: 490 } }))
        }
        assert.equal(await page.evaluate(() => window.__films().filter((v) => v.src.includes('atlas')).length), 1, 'one video for the walls, not nine')
        await film('pause')
        await frame(300) // the picture on screen may still be the one from before the pause
        const still = [await frame(300), await frame(1200)]
        await film('play')
        const playing = [await frame(300), await frame(1200)]
        const changed = (pair) =>
          pixels(page, pair, ([a, b]) => {
            let count = 0
            for (let i = 0; i < a.data.length; i += 4) if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 30) count++
            return count / (a.data.length / 4)
          })
        const [frozen, moving] = [await changed(still), await changed(playing)]
        console.log(`pixels changing in the wells: ${(frozen * 100).toFixed(2)}% with the film paused, ${(moving * 100).toFixed(2)}% playing`)
        assert.ok(moving > 0.02 && moving > frozen * 4)
        await page.context().close()
      })

      const endings = {
        'the Skip button': [{}, (page) => page.getByRole('button', { name: 'Skip intro' }).click()],
        'a key': [{}, (page) => page.keyboard.press('Tab')],
        'a click on the page': [
          {},
          async (page) => {
            const box = await page.locator('.hero__actions > *').first().boundingBox()
            await page.evaluate(() => addEventListener('click', (e) => (window.__clicked = Boolean(e.target.closest('.hero__actions'))), { capture: true, once: true }))
            await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
          },
        ],
        'the wheel': [{}, (page) => page.mouse.wheel(0, 500)],
        // A scroll with no wheel, touch or key, as from dragging the scrollbar, once the page has settled.
        'a scroll': [
          {},
          async (page) => {
            await until(page, () => Number(document.querySelector('.opening')?.dataset.time) > 2)
            await page.evaluate(() => scrollTo({ top: 300, behavior: 'instant' }))
          },
        ],
        'a touch scroll': [
          PHONE,
          async (page) => {
            const cdp = await page.context().newCDPSession(page)
            const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 200, y }] })
            await touch('touchStart', 600)
            for (let y = 560; y >= 280; y -= 40) await touch('touchMove', y)
            await touch('touchEnd')
          },
        ],
      }
      for (const [label, [options, act]] of Object.entries(endings)) {
        test(`ends within 350ms on ${label}, without swallowing it`, async () => {
          const page = await fresh('/', options)
          await running(page)
          await page.evaluate(() => {
            const note = () => (window.__from ??= performance.now())
            for (const type of ['keydown', 'pointerdown', 'wheel', 'touchmove', 'scroll']) addEventListener(type, note, { capture: true, passive: true })
            new MutationObserver(() => !document.querySelector('.opening') && (window.__took ??= performance.now() - window.__from)).observe(document.body, { childList: true, subtree: true })
          })
          await act(page)
          await ended(page)
          const took = await page.evaluate(() => window.__took)
          assert.ok(took <= 350, `took ${Math.round(took)}ms`)
          assert.equal(await brandShown(page), true)
          if (label === 'the wheel' || label === 'a scroll' || label === 'a touch scroll') await until(page, () => scrollY > 100)
          // Tab moved focus on into the page, and the click reached the button underneath.
          if (label === 'a key') assert.equal(await page.evaluate(() => document.activeElement.className), 'skip-link')
          if (label === 'a click on the page') assert.equal(await page.evaluate(() => window.__clicked), true)
          assert.deepEqual(page.errors, [])
          await done(page)
        })
      }

      test('Skip works before the 3D code has arrived, and a slow load gives up', async () => {
        const hold = (p) => p.route(/\/assets\/scene-.*\.js$/, () => {})
        const context = await browser.newContext({ viewport: DESKTOP })
        const page = await context.newPage()
        await hold(page)
        await page.goto(base, { waitUntil: 'domcontentloaded' })
        await page.getByRole('button', { name: 'Skip intro' }).click()
        await overlay(page).waitFor({ state: 'detached', timeout: 1500 })
        const from = Date.now()
        await page.reload({ waitUntil: 'domcontentloaded' })
        await overlay(page).waitFor()
        await overlay(page).waitFor({ state: 'detached', timeout: 6000 })
        assert.ok(Date.now() - from < 5000)
        await context.close()
      })

      test('Replay plays it again', async () => {
        const page = await visit()
        assert.equal(await overlay(page).count(), 0)
        await page.getByRole('button', { name: 'Replay opening' }).click()
        await running(page)
        assert.equal(await brandShown(page), false, 'the nav keeps the badge place empty while it plays')
        await skip(page)
        assert.equal(await brandShown(page), true)
        await page.getByRole('button', { name: 'Replay opening' }).focus()
        await page.keyboard.press('Enter')
        await running(page)
        await page.keyboard.press('Escape')
        await ended(page)
        assert.deepEqual(page.errors, [])
        await done(page)
      })

      test('a hidden tab is not left stuck', async () => {
        const page = await fresh()
        await running(page)
        await page.evaluate(() => {
          Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
          document.dispatchEvent(new Event('visibilitychange'))
        })
        assert.equal(await overlay(page).count(), 0)
        assert.equal(await brandShown(page), true)
        await done(page)
      })

      test('a lost WebGL context goes to the hero', async () => {
        const page = await fresh()
        await running(page)
        await page.evaluate(() => document.querySelector('.opening canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext())
        await overlay(page).waitFor({ state: 'detached', timeout: 2000 })
        assert.equal(await brandShown(page), true)
        await done(page)
      })

      test('survives a missing atlas, and a missing logo', async () => {
        for (const [missing, reaches] of [['**/videos/opening/atlas.*', true], ['**/branding/nfskills-original.png', false]]) {
          const page = await fresh('/', {}, (p) => p.route(missing, (route) => route.abort()))
          if (reaches) await until(page, () => Number(document.querySelector('.opening')?.dataset.time) > 2)
          else {
            await ended(page)
            assert.equal(await brandShown(page), true)
          }
          assert.deepEqual(page.errors.filter((e) => !e.includes('ERR_FAILED')), [])
          await done(page)
        }
      })

      test('fetches its atlas only when it plays, never with Save-Data, and no film that the page would not', async () => {
        async function media(options, prepare) {
          const asked = new Set()
          const page = await visit('/', options, async (p) => {
            p.on('request', (r) => /\/(videos|images)\//.test(r.url()) && asked.add(new URL(r.url()).pathname))
            await prepare?.(p)
          })
          await wait(page, 8000)
          await done(page)
          return [...asked]
        }
        const saveData = (p) => p.addInitScript(() => Object.defineProperty(navigator, 'connection', { get: () => ({ saveData: true }) }))
        const [without, during, saving] = [await media({}), await media({ fresh: true }), await media({ fresh: true }, saveData)]
        const atlas = (url) => url.startsWith('/videos/opening/')
        assert.equal(without.filter(atlas).length, 0)
        assert.ok(during.includes('/videos/opening/atlas-large.mp4') && during.includes('/videos/opening/rush-large.mp4'))
        assert.equal(saving.filter(atlas).length, 0)
        assert.deepEqual(during.filter((url) => !atlas(url) && !without.includes(url)), [])
        assert.equal(during.filter((url) => url.startsWith('/videos/reviews/')).length, 0)
      })
    })
  })
}
