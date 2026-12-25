import { matches, prefersReducedMotion } from '../../utils/media.ts'

/**
 * The one place that decides what may play.
 * Primary players (the film player, the reel) are exclusive; previews are muted, pooled and lazy.
 */
interface Preview {
  host: HTMLElement
  src: string
  group: string
  auto: boolean
  hover: boolean
  ratio: number
  video: HTMLVideoElement | null
}

const previews = new Map<HTMLElement, Preview>()
const primaries = new Set<HTMLVideoElement>()
const pausedGroups = new Set<string>()
let modalOpen = false
let covered = false
let frame = 0
let observer: IntersectionObserver | null = null

function limit() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  if (prefersReducedMotion() || connection?.saveData) return 0
  return matches('(max-width: 767px), (pointer: coarse)') ? 2 : 6
}

function release(preview: Preview) {
  const { video } = preview
  if (!video) return
  preview.video = null
  video.pause()
  video.removeAttribute('src')
  video.load()
  video.remove()
}

function start(preview: Preview) {
  if (!preview.video) {
    const video = document.createElement('video')
    video.muted = true
    video.defaultMuted = true
    video.loop = true
    video.playsInline = true
    video.setAttribute('muted', '')
    video.setAttribute('playsinline', '')
    video.setAttribute('aria-hidden', 'true')
    video.tabIndex = -1
    video.dataset.preview = ''
    video.addEventListener('playing', () => video.classList.add('is-live'))
    video.src = preview.src
    preview.host.append(video)
    preview.video = video
  }
  // A refused or broken preview leaves the poster in place.
  if (preview.video.paused) preview.video.play().catch(() => {})
}

function run() {
  frame = 0
  const suspended = modalOpen || covered || document.hidden || [...primaries].some((video) => !video.paused)
  const max = suspended ? 0 : limit()
  const rank = (p: Preview) => (p.hover ? 4 : 0) + (p.video && !p.video.paused ? 2 : 0) + p.ratio
  const wanted = [...previews.values()]
    .filter((p) => p.ratio > 0.2 && (p.hover || (p.auto && !pausedGroups.has(p.group))))
    .sort((a, b) => rank(b) - rank(a))
  const chosen = new Set<Preview>()
  const sources = new Set<string>()
  for (const preview of wanted) {
    if (chosen.size >= max) break
    if (sources.has(preview.src) && !preview.hover) continue
    sources.add(preview.src)
    chosen.add(preview)
  }
  for (const preview of previews.values()) {
    if (chosen.has(preview)) continue
    preview.video?.pause()
    if (preview.ratio === 0) release(preview)
  }
  chosen.forEach(start)
}

export function schedule() {
  frame ||= requestAnimationFrame(run)
}

function ensureObserver() {
  if (observer) return observer
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const preview = previews.get(entry.target as HTMLElement)
        if (preview) preview.ratio = entry.isIntersecting ? Math.max(entry.intersectionRatio, 0.01) : 0
      }
      schedule()
    },
    { threshold: [0, 0.21, 0.5, 0.9] },
  )
  document.addEventListener('visibilitychange', () => {
    // Pause at once: animation frames do not run in a hidden tab.
    if (document.hidden) previews.forEach((p) => p.video?.pause())
    else schedule()
  })
  return observer
}

export function registerPreview(host: HTMLElement, options: { src: string; group: string; auto: boolean }) {
  const preview: Preview = { host, ...options, hover: false, ratio: 0, video: null }
  previews.set(host, preview)
  ensureObserver().observe(host)
  return {
    setHover(hover: boolean) {
      preview.hover = hover
      schedule()
    },
    dispose() {
      observer?.unobserve(host)
      release(preview)
      previews.delete(host)
      schedule()
    },
  }
}

export function setGroupPaused(group: string, paused: boolean) {
  if (paused) pausedGroups.add(group)
  else pausedGroups.delete(group)
  schedule()
}

export function registerPrimary(video: HTMLVideoElement) {
  primaries.add(video)
  const onPlay = () => {
    if (modalOpen && !video.closest('dialog')) return video.pause()
    primaries.forEach((other) => other !== video && other.pause())
    previews.forEach((p) => p.video?.pause())
    schedule()
  }
  video.addEventListener('play', onPlay)
  video.addEventListener('pause', schedule)
  video.addEventListener('emptied', schedule)
  return () => {
    video.removeEventListener('play', onPlay)
    video.removeEventListener('pause', schedule)
    video.removeEventListener('emptied', schedule)
    video.pause()
    primaries.delete(video)
    schedule()
  }
}

export function setModalOpen(open: boolean) {
  modalOpen = open
  if (open) {
    primaries.forEach((video) => !video.closest('dialog') && video.pause())
    previews.forEach((p) => p.video?.pause())
  }
  schedule()
}

/** While something covers the whole page, no preview plays behind it. */
export function setCovered(value: boolean) {
  covered = value
  if (value) previews.forEach((p) => p.video?.pause())
  schedule()
}

export const isModalOpen = () => modalOpen
