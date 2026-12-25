import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { Captions, CaptionsOff, ChevronLeft, ChevronRight, ListVideo, Maximize, Pause, Play, Volume2, VolumeX } from 'lucide-react'
import { Heading } from '../components/ui/Heading.tsx'
import { IconButton } from '../components/ui/IconButton.tsx'
import { Poster } from '../components/video/Film.tsx'
import { ShareButton } from '../components/video/ShareButton.tsx'
import { toggleFullscreen, useFilmPlayer } from '../components/video/useFilmPlayer.ts'
import { films } from '../utils/films.ts'
import { timecode } from '../utils/format.ts'

const files = films.filter((film) => film.source.type === 'file')
const portraits = files.filter((film) => film.orientation === 'portrait')
const reels = portraits.length >= 3 ? portraits : files
const srcOf = (index: number) => (reels[index].source as { src: string }).src

export function Reels() {
  const [index, setIndex] = useState(0)
  const [autoNext, setAutoNext] = useState(true)
  const [captionsOn, setCaptionsOn] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const segments = useRef<HTMLDivElement>(null)
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null)
  const player = useFilmPlayer(video, reels.length > 0)
  const film = reels[index]

  function select(next: number, play?: boolean) {
    const media = video.current!
    if (next < 0 || next >= reels.length || next === index) return
    const carryOn = play ?? (!media.paused && !!media.getAttribute('src'))
    setIndex(next)
    player.load(carryOn ? srcOf(next) : null, carryOn)
  }

  function toggle() {
    if (video.current!.getAttribute('src')) player.toggle()
    else player.load(srcOf(index), true)
  }

  useEffect(() => {
    const media = video.current
    if (!media) return
    const ended = () => autoNext && select(index + 1, true)
    media.addEventListener('ended', ended)
    return () => media.removeEventListener('ended', ended)
  })

  // Segments are filled from the video's real time.
  useEffect(() => {
    const media = video.current
    let frame = 0
    const paint = () => {
      const progress = media?.duration ? media.currentTime / media.duration : 0
      segments.current?.querySelectorAll<HTMLElement>('i').forEach((bar, i) => {
        bar.style.transform = `scaleX(${i < index ? 1 : i === index ? progress : 0})`
      })
    }
    const loop = () => {
      paint()
      frame = requestAnimationFrame(loop)
    }
    paint()
    if (player.playing) loop()
    const events = ['timeupdate', 'seeked', 'emptied']
    events.forEach((name) => media?.addEventListener(name, paint))
    return () => {
      cancelAnimationFrame(frame)
      events.forEach((name) => media?.removeEventListener(name, paint))
    }
  }, [index, player.playing])

  useEffect(() => {
    if (!stage.current) return
    const seen = new IntersectionObserver(([entry]) => entry.intersectionRatio < 0.25 && !document.fullscreenElement && video.current?.pause(), {
      threshold: [0, 0.25],
    })
    seen.observe(stage.current)
    return () => seen.disconnect()
  }, [])

  useEffect(() => {
    const track = video.current?.textTracks
    for (let i = 0; i < (track?.length ?? 0); i++) track![i].mode = captionsOn && i === 0 ? 'showing' : 'disabled'
  }, [captionsOn, index])

  if (!film) return null

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      select(index + (event.key === 'ArrowLeft' ? -1 : 1))
    } else if (event.target === stage.current && (event.key === ' ' || event.key.toLowerCase() === 'k')) {
      event.preventDefault()
      toggle()
    }
  }

  function onPointerDown(event: PointerEvent) {
    if ((event.target as HTMLElement).closest('button')) return
    swipe.current = { x: event.clientX, y: event.clientY, id: event.pointerId }
  }

  function onPointerUp(event: PointerEvent) {
    const start = swipe.current
    swipe.current = null
    if (!start || start.id !== event.pointerId) return
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) select(index + (dx < 0 ? 1 : -1))
    else if (Math.abs(dx) < 8 && Math.abs(dy) < 8) toggle()
  }

  const neighbour = (step: number) =>
    reels[index + step] && (
      <div className={`reels__peek reels__peek--${step < 0 ? 'prev' : 'next'}`} aria-hidden onClick={() => select(index + step)}>
        <Poster film={reels[index + step]} />
      </div>
    )

  return (
    <section id="reels" className="section reels" aria-labelledby="reels-title">
      <Heading id="reels-title" text="Real Stories. In Their Own Words." italic="Own Words." />
      <div className="reels__layout">
        <div className="reels__info">
          <p className="numerals" aria-live="polite">
            <span className="visually-hidden">Film </span>
            {String(index + 1).padStart(2, '0')}
            <small> / {String(reels.length).padStart(2, '0')}</small>
          </p>
          <h3 className="card-title">{film.title}</h3>
          {film.reviewerName && <p>{film.reviewerName}</p>}
          {film.designation && <p className="quiet">{film.designation}</p>}
          {film.description && <p className="quiet">{film.description}</p>}
          <p className="time quiet">{timecode(film.duration)}</p>
          <div className="reels__arrows">
            <IconButton label="Previous reel" onClick={() => select(index - 1)} aria-disabled={index === 0}>
              <ChevronLeft aria-hidden />
            </IconButton>
            <IconButton label="Next reel" onClick={() => select(index + 1)} aria-disabled={index === reels.length - 1}>
              <ChevronRight aria-hidden />
            </IconButton>
          </div>
        </div>

        <div className="reels__centre">
          {neighbour(-1)}
          {neighbour(1)}
          <div
            className="reels__stage"
            ref={stage}
            tabIndex={0}
            role="group"
            aria-label={`Reel player: ${film.title}. Left and right arrows change film.`}
            onKeyDown={onKeyDown}
            onPointerDown={onPointerDown}
            onPointerUp={onPointerUp}
            onPointerCancel={() => (swipe.current = null)}
            style={{ '--fit': film.orientation === 'portrait' ? 'cover' : 'contain' } as CSSProperties}
          >
            <Poster film={film} />
            <video ref={video} playsInline preload="auto" aria-label={film.title}>
              {film.captions?.map((caption) => (
                <track key={caption.src} kind="captions" src={caption.src} srcLang={caption.srclang} label={caption.label} />
              ))}
            </video>
            <div className="segments" ref={segments} role="group" aria-label="Choose a film">
              {reels.map((item, i) => (
                <button type="button" key={item.id} onClick={() => select(i)} aria-label={`Film ${i + 1}: ${item.title}`} aria-current={i === index}>
                  <span>
                    <i />
                  </span>
                </button>
              ))}
            </div>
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
                <button type="button" className="big-play" onClick={toggle} aria-label="Play reel">
                  <Play aria-hidden />
                </button>
              )
            )}
          </div>
        </div>

        <div className="reels__controls">
          <IconButton label={player.playing ? 'Pause reel' : 'Play'} onClick={toggle}>
            {player.playing ? <Pause aria-hidden /> : <Play aria-hidden />}
          </IconButton>
          <IconButton label={player.muted ? 'Unmute reel' : 'Mute reel'} onClick={player.toggleMute}>
            {player.muted ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
          </IconButton>
          {film.captions && (
            <IconButton label="Reel captions" aria-pressed={captionsOn} onClick={() => setCaptionsOn(!captionsOn)}>
              {captionsOn ? <Captions aria-hidden /> : <CaptionsOff aria-hidden />}
            </IconButton>
          )}
          <IconButton label="Autoplay next film" aria-pressed={autoNext} onClick={() => setAutoNext(!autoNext)}>
            <ListVideo aria-hidden />
          </IconButton>
          <IconButton label="Fullscreen reel" onClick={() => toggleFullscreen(stage.current, video.current)}>
            <Maximize aria-hidden />
          </IconButton>
          <ShareButton film={film} />
        </div>
      </div>
    </section>
  )
}
