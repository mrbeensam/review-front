import { useEffect, useRef, useState } from 'react'
import { gsap } from '../animations/gsap.ts'
import { openingTokens as T } from '../animations/tokens.ts'
import type { Rest } from '../animations/opening/scene.ts'
import { createGovernor, type Quality } from '../animations/opening/governor.ts'
import { phoneFrame } from '../animations/opening/camera.ts'
import { site } from '../data/site.ts'
import { openingFolder, shown } from '../utils/films.ts'

/** Words from the hero, one at a time: text, height on screen (%), size (vw), when, and which way. */
const fragments = [
  ['Every Experience', 16, 8.5, 0.4, 1.8, -1],
  ['Hear It From Them.', 68, 7, 1.85, 3.15, 1],
  ['Real people.', 40, 9, 3.2, 4.4, -1],
] as const

const clamp = (v: number) => Math.min(1, Math.max(0, v))
const landing = gsap.parseEase('power3.inOut')

declare global {
  interface Window {
    /** Lets measurements hold the opening at one quality. */
    __quality?: Quality
  }
}

const compact = () => window.matchMedia('(max-width: 767px), (pointer: coarse)').matches

const nextFrame = () => new Promise<number>((done) => requestAnimationFrame(done))

/** Waits, briefly, until the page has finished what it was busy with and frames come evenly. */
async function settle() {
  let last = await nextFrame()
  for (let smooth = 0, waited = 0; smooth < 3 && waited < 400; ) {
    const now = await nextFrame()
    smooth = now - last < 25 ? smooth + 1 : 0
    waited += now - last
    last = now
  }
}

/** A muted video that plays as soon as it can, and lets go of the network when done with. */
function footage(src: string, loop: boolean) {
  const video = document.createElement('video')
  video.muted = true
  video.loop = loop
  video.playsInline = true
  video.preload = 'auto'
  video.src = src
  const playing = new Promise<boolean>((done) => {
    video.addEventListener('playing', () => done(true), { once: true })
    video.addEventListener('error', () => done(false), { once: true })
  })
  const release = () => {
    if (!video.getAttribute('src')) return
    video.pause()
    video.removeAttribute('src')
    video.load()
  }
  return { video, playing, release }
}

const load = (src: string) => {
  const image = new Image()
  image.src = src
  return image.decode().then(() => image)
}

/** Nine posters drawn as the atlas is laid out, for when the atlas itself is not to be fetched. */
async function posterAtlas() {
  const posters = await Promise.all(Array.from({ length: 9 }, (_, i) => load(shown.opening[i % shown.opening.length].thumbnail).catch(() => null)))
  const canvas = document.createElement('canvas')
  canvas.width = 960
  canvas.height = 540
  const context = canvas.getContext('2d')!
  posters.forEach((poster, i) => {
    if (!poster) return
    const scale = Math.max(320 / poster.naturalWidth, 180 / poster.naturalHeight)
    const [w, h] = [320 / scale, 180 / scale]
    context.drawImage(poster, (poster.naturalWidth - w) / 2, (poster.naturalHeight - h) / 2, w, h, (i % 3) * 320, Math.floor(i / 3) * 180, 320, 180)
  })
  return canvas
}

export default function Opening({ onReveal, onDone }: { onReveal: () => void; onDone: () => void }) {
  const overlay = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const badge = useRef<HTMLImageElement>(null)
  const skip = useRef<() => void>(() => {})
  const [leaving, setLeaving] = useState(false)
  const callbacks = useRef({ onReveal, onDone })
  callbacks.current = { onReveal, onDone }

  useEffect(() => {
    const root = document.documentElement
    const node = overlay.current!
    const logoImage = badge.current!
    const startedAt = window.scrollY
    const timers: number[] = []
    const cleanups: (() => void)[] = []
    let timeline: gsap.core.Timeline | null = null
    let over = false
    let gone = false

    root.classList.add('is-opening')
    const leave = () => root.classList.remove('is-opening', 'is-ready', 'is-landing', 'is-to-nav')

    const end = () => {
      if (gone) return
      gone = true
      leave()
      callbacks.current.onReveal()
      callbacks.current.onDone()
    }
    // Ends early: the page is handed over at once and the overlay fades away.
    const finish = () => {
      if (over) return
      over = true
      timeline?.kill()
      leave()
      callbacks.current.onReveal()
      setLeaving(true)
      timers.push(window.setTimeout(end, T.exit * 1000))
    }
    skip.current = finish
    // Out of the tab order before the key does its work, so Tab carries on into the page.
    const onKey = () => {
      node.inert = true
      finish()
    }
    // A browser may still put an old position back while the page settles; that is not the visitor
    // asking to leave, so it is undone. Their wheel, finger or key ends the opening by itself.
    let settled = false
    const onScroll = () => {
      // Once the visitor has ended it, where they scroll is theirs.
      if (over || Math.abs(window.scrollY - startedAt) <= 2) return
      if (settled) finish()
      else window.scrollTo({ top: startedAt, behavior: 'instant' })
    }
    timers.push(window.setTimeout(() => (settled = true), 1500))
    const onHidden = () => document.hidden && end()
    const dismissals = ['pointerdown', 'wheel', 'touchmove'] as const
    const passive = { capture: true, passive: true }
    dismissals.forEach((type) => window.addEventListener(type, finish, passive))
    window.addEventListener('keydown', onKey, passive)
    window.addEventListener('scroll', onScroll, passive)
    document.addEventListener('visibilitychange', onHidden)

    async function prepare() {
      const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
      // With Data Saver on, or no footage for these films, their posters stand in.
      const folder = saveData ? null : openingFolder
      // The 3D engine, the artwork and a first still of the films; all fetched only when it plays.
      const [{ createScene }, logo, still] = await Promise.all([
        import('../animations/opening/scene.ts'),
        load(site.logo.original),
        folder ? load(`${folder}atlas.jpg`).catch(posterAtlas) : posterAtlas(),
      ])
      if (over) return
      // A canvas of its own each time: a disposed one cannot be given a new context.
      const surface = document.createElement('canvas')
      surface.setAttribute('aria-hidden', 'true')
      canvas.current!.append(surface)
      const scene = createScene(surface, logo, still)
      const offLost = scene.onLost(finish)
      cleanups.push(() => {
        offLost()
        scene.dispose()
        surface.remove()
      })

      const size = compact() || ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) < 4 ? 'small' : 'large'
      const atlas = folder ? footage(`${folder}atlas-${size}.mp4`, true) : null
      const rushing = folder ? footage(`${folder}rush-${size}.mp4`, false) : null
      cleanups.push(() => {
        atlas?.release()
        rushing?.release()
      })

      const words = [...node.querySelectorAll<HTMLElement>('.opening__word')]
      let rest: Rest
      let quality: Quality = window.__quality ?? (compact() ? 'medium' : 'high')
      const resize = () => {
        const { clientWidth: w, clientHeight: h } = node
        const { vmin, max } = T.frame[phoneFrame(w) ? 'phone' : 'wide'].rest
        const size = Math.round(Math.min(Math.min(w, h) * vmin, max))
        // Whole pixels, so that at full size the artwork is drawn one to one.
        rest = { x: Math.round((w - size) / 2), y: Math.round((h - size) / 2), size }
        logoImage.style.width = logoImage.style.height = `${size}px`
        scene.resize(w, h, window.devicePixelRatio || 1, quality, rest)
      }

      /** The badge lands in the hero where there is room for it there, and in the nav otherwise. */
      const home = () => {
        const hero = document.querySelector('.hero__badge')?.getBoundingClientRect()
        const inHero = Boolean(hero?.width)
        root.classList.toggle('is-to-nav', !inHero)
        return inHero ? hero! : document.querySelector('.nav__brand img')!.getBoundingClientRect()
      }

      const clock = { t: 0 }
      let landed = false
      function draw() {
        const { t } = clock
        node.dataset.time = t.toFixed(3)
        const handover = clamp((t - T.front) / (T.end - T.front))
        // The footage keeps to the opening's clock.
        if (rushing && t < T.rush + 0.5 && rushing.video.readyState > 1) {
          // Eased back into step where possible: a seek holds the picture for a moment.
          const drift = rushing.video.currentTime - t
          if (Math.abs(drift) > 0.5) rushing.video.currentTime = t
          else rushing.video.playbackRate = 1 - Math.max(-0.06, Math.min(0.06, drift * 0.3))
        }
        if (!handover) scene.render(t)
        // Only paused here: letting go of a video stalls a frame, so that waits until the end.
        if (t > T.rush + 0.5) rushing?.video.pause()
        // From here the artwork is carried by the page itself.
        canvas.current!.style.opacity = handover ? '0' : '1'
        stage.current!.style.opacity = String(1 - clamp(handover * 1.25))
        words.forEach((word, i) => {
          const [, , , from, to, way] = fragments[i]
          const p = clamp((t - from) / (to - from))
          word.style.opacity = p > 0 && p < 1 ? String(0.28 * Math.sin(Math.PI * p)) : '0'
          // Moved, never resized: the blurred lettering is drawn once and slid.
          word.style.transform = `translate(calc(-50% + ${(way * (p - 0.5) * 9).toFixed(2)}vw), 0)`
        })
        logoImage.style.opacity = String(clamp((t - T.flat) / (T.front - T.flat - 0.05)))
        // The wall is first painted while the badge rests, where the work it costs cannot be seen.
        if (t >= T.flat) root.classList.add('is-ready')
        if (handover && !landed) {
          landed = true
          home()
          root.classList.add('is-landing')
          callbacks.current.onReveal()
        }
        const to = handover ? home() : null
        const e = landing(handover)
        const scale = to ? (to.width / rest.size) ** e : 1
        const along = to && to.width !== rest.size ? (1 - scale) / (1 - to.width / rest.size) : e
        const x = rest.x + (to ? (to.left - rest.x) * along : 0)
        const y = rest.y + (to ? (to.top - rest.y) * along : 0)
        logoImage.style.transform = `translate(${x}px, ${y}px) scale(${scale})`
      }

      // Lasting slowness lowers the quality, and lasting ease restores it, both while the picture moves fast.
      const governor = createGovernor(quality)
      let last = 0
      const watch = () => {
        const now = performance.now()
        const change = last && !window.__quality && !over ? governor.frame(now - last, clock.t) : null
        last = now
        if (change === 'give-up') finish()
        else if (change) {
          quality = change
          node.dataset.quality = quality
          resize()
        }
      }

      resize()
      scene.compile()
      node.dataset.quality = quality

      // Both films are started first, so that their pictures are there to be uploaded below.
      const started = async (clip: ReturnType<typeof footage>) => {
        clip.video.play().catch(() => {})
        return Promise.race([clip.playing, new Promise<boolean>((done) => timers.push(window.setTimeout(done, 700, false)))])
      }
      const [, rushReady] = await Promise.all([atlas ? started(atlas) : false, rushing ? started(rushing) : false])
      if (over) return
      if (atlas) void atlas.playing.then((ok) => ok && !over && scene.setAtlas(atlas.video))
      if (rushing) {
        if (rushReady) {
          scene.setRush(rushing.video)
          rushing.video.pause()
          rushing.video.currentTime = 0
        } else rushing.release()
      }

      // One frame of each stretch is drawn unseen: every shader, buffer and picture is then in place.
      canvas.current!.style.opacity = '0'
      for (const t of [T.inside[1], T.steep[0], T.hold[0], 0]) {
        scene.render(t)
        await nextFrame()
        if (over) return
      }
      await settle()
      if (over) return
      if (rushReady) rushing?.video.play().catch(() => {})

      const onResize = () => {
        resize()
        draw()
      }
      window.addEventListener('resize', onResize)
      cleanups.push(() => window.removeEventListener('resize', onResize))
      timeline = gsap.timeline({ onComplete: end }).to(clock, {
        t: T.end,
        duration: T.end,
        ease: 'none',
        onUpdate: () => {
          draw()
          watch()
        },
      })
      timeline.timeScale(T.speed)
      clearTimeout(slow)
      draw()
      timers.push(window.setTimeout(finish, (T.end / T.speed + 4) * 1000))
    }

    // Anything that takes too long, or fails, simply leaves the finished hero.
    const slow = window.setTimeout(finish, T.maxWait * 1000)
    timers.push(slow)
    void prepare().catch(finish)

    return () => {
      over = true
      timeline?.kill()
      timers.forEach(clearTimeout)
      cleanups.forEach((clean) => clean())
      dismissals.forEach((type) => window.removeEventListener(type, finish, true))
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('scroll', onScroll, true)
      document.removeEventListener('visibilitychange', onHidden)
      leave()
    }
  }, [])

  return (
    <div ref={overlay} className={`opening ${leaving ? 'is-leaving' : ''}`}>
      <div ref={stage} className="opening__stage">
        <div ref={canvas} />
        {fragments.map(([text, top, size]) => (
          <span className="opening__word" key={text} style={{ top: `${top}%`, fontSize: `${size}vw` }} aria-hidden>
            {text}
          </span>
        ))}
      </div>
      <img ref={badge} className="opening__logo" src={site.logo.original} alt="" />
      <button type="button" className="button button--ghost opening__skip" onClick={() => skip.current()}>
        Skip intro
      </button>
    </div>
  )
}
