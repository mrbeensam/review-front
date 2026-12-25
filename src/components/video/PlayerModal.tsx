import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from 'react'
import { ChevronLeft, ChevronRight, Captions, CaptionsOff, Maximize, Pause, Play, Volume2, VolumeX, X } from 'lucide-react'
import type { Review } from '../../data/reviews.ts'
import { gsap } from '../../animations/gsap.ts'
import { motion } from '../../animations/tokens.ts'
import { aspect, films } from '../../utils/films.ts'
import { timecode } from '../../utils/format.ts'
import { prefersReducedMotion } from '../../utils/media.ts'
import { IconButton } from '../ui/IconButton.tsx'
import { Poster } from './Film.tsx'
import { ShareButton } from './ShareButton.tsx'
import { setModalOpen } from './playback.ts'
import { toggleFullscreen, useFilmPlayer } from './useFilmPlayer.ts'

export interface Origin {
  element: HTMLElement
  frame: HTMLElement | null
}

interface Props {
  film: Review
  closing: boolean
  byGesture: boolean
  origin: RefObject<Origin | null>
  onClose: () => void
  onChange: (id: string) => void
  onExited: () => void
}

const embedUrl = (source: Extract<Review['source'], { type: 'embed' }>, autoplay: boolean) =>
  source.provider === 'youtube'
    ? `https://www.youtube-nocookie.com/embed/${source.id}?rel=0&playsinline=1&autoplay=${autoplay ? 1 : 0}`
    : `https://player.vimeo.com/video/${source.id}?dnt=1&autoplay=${autoplay ? 1 : 0}`

/** Where the film was opened from, if that box is still on screen. */
function originRect(origin: Origin | null, id: string) {
  const sameFilm = origin?.frame?.isConnected && origin.frame.dataset.film === id
  const frame = sameFilm ? origin.frame : document.querySelector<HTMLElement>(`#reviews [data-film="${id}"]`)
  const rect = frame?.getBoundingClientRect()
  if (!rect?.width || rect.bottom < 0 || rect.top > innerHeight || rect.right < 0 || rect.left > innerWidth) return null
  return rect
}

function offsetTo(rect: DOMRect, stage: HTMLElement) {
  const to = stage.getBoundingClientRect()
  return { x: rect.left - to.left, y: rect.top - to.top, scaleX: rect.width / to.width, scaleY: rect.height / to.height }
}

export default function PlayerModal({ film, closing, byGesture, origin, onClose, onChange, onExited }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const screen = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const seek = useRef<HTMLInputElement>(null)
  const clock = useRef<HTMLSpanElement>(null)
  const [captionsOn, setCaptionsOn] = useState(false)
  const file = film.source.type === 'file' ? film.source : null
  const player = useFilmPlayer(video, !!file)
  const { load } = player
  const index = films.indexOf(film)
  const duration = player.duration || film.duration

  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    document.documentElement.classList.add('is-locked')
    setModalOpen(true)
    node.focus()
    if (!prefersReducedMotion()) {
      const rect = originRect(origin.current, film.id)
      const timing = { duration: motion.reveal, ease: 'power3.inOut' }
      gsap.fromTo(node.querySelectorAll('[data-fade]'), { opacity: 0 }, { opacity: 1, ...timing })
      if (rect) {
        gsap.fromTo(stage.current, { ...offsetTo(rect, stage.current!), transformOrigin: '0 0' }, {
          x: 0, y: 0, scaleX: 1, scaleY: 1, clearProps: 'transform', ...timing,
        })
      } else gsap.fromTo(stage.current, { opacity: 0 }, { opacity: 1, ...timing })
    }
    return () => {
      node.close()
      document.documentElement.classList.remove('is-locked')
      setModalOpen(false)
    }
    // Opening runs once; later film changes happen inside the open player.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useLayoutEffect(() => {
    if (file) load(file.src, byGesture)
    setCaptionsOn(false)
    // byGesture only matters at the moment the film changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [film.id, load])

  useEffect(() => {
    if (!closing) return
    const node = dialog.current!
    const element = stage.current!
    video.current?.pause()
    if (document.fullscreenElement) void document.exitFullscreen()
    const finish = () => {
      const opener = origin.current?.element
      node.close()
      document.documentElement.classList.remove('is-locked')
      opener?.focus({ preventScroll: true })
      onExited()
    }
    if (prefersReducedMotion()) return finish()
    const rect = originRect(origin.current, film.id)
    const timing = { duration: motion.standard + 0.1, ease: 'power3.inOut' }
    const fades = node.querySelectorAll('[data-fade]')
    const timeline = gsap.timeline({ onComplete: finish })
    timeline.to(fades, { opacity: 0, ...timing }, 0)
    timeline.to(element, rect ? { ...offsetTo(rect, element), transformOrigin: '0 0', ...timing } : { opacity: 0, ...timing }, 0)
    return () => {
      timeline.kill()
      gsap.set([element, ...fades], { clearProps: 'transform,opacity' })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing])

  // Seek bar and clock follow the video's real time.
  useEffect(() => {
    const media = video.current
    let frame = 0
    const paint = () => {
      if (!media || !seek.current || !clock.current) return
      const time = media.currentTime
      seek.current.value = String(time)
      seek.current.style.setProperty('--progress', `${(time / (media.duration || film.duration)) * 100}%`)
      seek.current.setAttribute('aria-valuetext', `${timecode(time)} of ${timecode(media.duration || film.duration)}`)
      clock.current.textContent = timecode(time)
    }
    const loop = () => {
      paint()
      frame = requestAnimationFrame(loop)
    }
    paint()
    if (player.playing) loop()
    const events = ['timeupdate', 'seeked', 'emptied', 'loadedmetadata']
    events.forEach((name) => media?.addEventListener(name, paint))
    return () => {
      cancelAnimationFrame(frame)
      events.forEach((name) => media?.removeEventListener(name, paint))
    }
  }, [player.playing, film])

  useEffect(() => {
    const track = video.current?.textTracks
    for (let i = 0; i < (track?.length ?? 0); i++) track![i].mode = captionsOn && i === 0 ? 'showing' : 'disabled'
  }, [captionsOn, film])

  const seekTo = (time: number) => {
    const media = video.current
    if (media?.getAttribute('src')) media.currentTime = Math.min(Math.max(time, 0), media.duration || film.duration)
  }
  const go = (step: number) => films[index + step] && onChange(films[index + step].id)

  function onKeyDown(event: KeyboardEvent) {
    const target = event.target as HTMLElement
    if (event.key === 'Tab') {
      const items = [...dialog.current!.querySelectorAll<HTMLElement>('button, input, summary, iframe, a[href]')].filter(
        (item) => item.getClientRects().length,
      )
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && (target === first || target === dialog.current)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && target === last) {
        event.preventDefault()
        first.focus()
      }
      return
    }
    if (event.ctrlKey || event.metaKey || event.altKey || !file) return
    const media = video.current!
    const key = event.key.toLowerCase()
    if (key === ' ' && target.closest('button, summary, a')) return
    const actions: Record<string, () => void> = {
      ' ': player.toggle,
      k: player.toggle,
      m: player.toggleMute,
      f: () => toggleFullscreen(screen.current, media),
      c: () => film.captions && setCaptionsOn((on) => !on),
      arrowleft: () => seekTo(media.currentTime - 5),
      arrowright: () => seekTo(media.currentTime + 5),
      arrowup: () => (media.volume = Math.min(1, media.volume + 0.1)),
      arrowdown: () => (media.volume = Math.max(0, media.volume - 0.1)),
    }
    if (actions[key]) {
      event.preventDefault()
      actions[key]()
    }
  }

  return (
    <dialog
      ref={dialog}
      className="player"
      aria-labelledby="player-title"
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClose={() => !dialog.current?.open && !closing && onClose()}
    >
      <div className="player__backdrop" data-fade />
      <div className="player__layout">
        <div className="player__top" data-fade>
          <IconButton label="Close player" onClick={onClose}>
            <X aria-hidden />
          </IconButton>
        </div>
        <div className="player__screen" ref={screen} style={{ '--ar': aspect[film.orientation] } as CSSProperties}>
          <div className="player__stage" ref={stage}>
            <Poster film={film} eager />
            {file ? (
              <>
                <video ref={video} playsInline preload="auto" onClick={player.toggle} aria-label={film.title}>
                  {film.captions?.map((caption) => (
                    <track key={caption.src} kind="captions" src={caption.src} srcLang={caption.srclang} label={caption.label} />
                  ))}
                </video>
                {player.error ? (
                  <div className="stage-message" role="alert">
                    <p>This film could not be loaded.</p>
                    <button type="button" className="button button--ghost" onClick={player.retry}>
                      Retry
                    </button>
                  </div>
                ) : player.buffering ? (
                  <div className="stage-message stage-message--quiet" role="status">
                    <span className="loading">Loading</span>
                  </div>
                ) : (
                  !player.playing && (
                    <button type="button" className="big-play" onClick={player.toggle} aria-label="Play film">
                      <Play aria-hidden />
                    </button>
                  )
                )}
              </>
            ) : (
              <iframe
                key={film.id}
                src={embedUrl(film.source as Extract<Review['source'], { type: 'embed' }>, byGesture)}
                title={film.title}
                allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
                allowFullScreen
              />
            )}
          </div>
          <div className="player__controls" data-fade>
            {file && (
              <div className="player__timeline">
                <span className="time" ref={clock}>0:00</span>
                <input
                  ref={seek}
                  className="seek"
                  type="range"
                  min={0}
                  max={duration}
                  step={0.1}
                  defaultValue={0}
                  aria-label="Seek"
                  onChange={(event) => seekTo(Number(event.target.value))}
                />
                <span className="time">{timecode(duration)}</span>
              </div>
            )}
            <div className="player__buttons">
              <IconButton label="Previous film" onClick={() => go(-1)} aria-disabled={index === 0}>
                <ChevronLeft aria-hidden />
              </IconButton>
              {file && (
                <IconButton label={player.playing ? 'Pause' : 'Play'} onClick={player.toggle}>
                  {player.playing ? <Pause aria-hidden /> : <Play aria-hidden />}
                </IconButton>
              )}
              <IconButton label="Next film" onClick={() => go(1)} aria-disabled={index === films.length - 1}>
                <ChevronRight aria-hidden />
              </IconButton>
              <span className="player__spacer" />
              {file && (
                <IconButton label={player.muted ? 'Unmute' : 'Mute'} onClick={player.toggleMute}>
                  {player.muted ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
                </IconButton>
              )}
              {file && film.captions && (
                <IconButton label="Captions" aria-pressed={captionsOn} onClick={() => setCaptionsOn(!captionsOn)}>
                  {captionsOn ? <Captions aria-hidden /> : <CaptionsOff aria-hidden />}
                </IconButton>
              )}
              <ShareButton film={film} />
              {file && (
                <IconButton label="Fullscreen" onClick={() => toggleFullscreen(screen.current, video.current)}>
                  <Maximize aria-hidden />
                </IconButton>
              )}
            </div>
          </div>
        </div>
        <aside className="player__info" data-fade>
          <h2 id="player-title">{film.title}</h2>
          {(film.reviewerName || film.designation) && (
            <p className="byline">
              {film.reviewerPhoto && <img src={film.reviewerPhoto} alt="" width={48} height={48} />}
              <span>
                {film.reviewerName && <strong>{film.reviewerName}</strong>}
                {film.designation && <span>{film.designation}</span>}
              </span>
            </p>
          )}
          {film.quotation && <blockquote>{film.quotation}</blockquote>}
          {film.description && <p>{film.description}</p>}
          {film.categories.length > 0 && <p className="meta">{film.categories.join(' · ')}</p>}
          {film.transcript && (
            <details>
              <summary>Transcript</summary>
              <p>{film.transcript}</p>
            </details>
          )}
        </aside>
      </div>
    </dialog>
  )
}
