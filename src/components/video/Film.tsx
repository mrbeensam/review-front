import { useEffect, useRef, type CSSProperties } from 'react'
import type { Review } from '../../data/reviews.ts'
import { aspect } from '../../utils/films.ts'
import { finePointer } from '../../utils/media.ts'
import { registerPreview } from './playback.ts'

export function Poster({ film, eager = false, alt = '' }: { film: Review; eager?: boolean; alt?: string }) {
  const height = 720
  return (
    <img
      className="poster"
      src={film.thumbnail}
      alt={alt}
      width={Math.round(height * aspect[film.orientation])}
      height={height}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      draggable={false}
    />
  )
}

/** A muted loop over the poster. It plays by itself (auto) or while the surrounding [data-hover] element is hovered or focused. */
export function Preview({ film, group, auto = false }: { film: Review; group: string; auto?: boolean }) {
  const host = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const element = host.current
    if (!element || !film.preview) return
    const handle = registerPreview(element, { src: film.preview, group, auto })
    const target = element.closest<HTMLElement>('[data-hover]')
    const enter = () => finePointer() && handle.setHover(true)
    const leave = () => handle.setHover(false)
    target?.addEventListener('pointerenter', enter)
    target?.addEventListener('pointerleave', leave)
    target?.addEventListener('focusin', enter)
    target?.addEventListener('focusout', leave)
    return () => {
      target?.removeEventListener('pointerenter', enter)
      target?.removeEventListener('pointerleave', leave)
      target?.removeEventListener('focusin', enter)
      target?.removeEventListener('focusout', leave)
      handle.dispose()
    }
  }, [film.preview, group, auto])

  return <span className="preview" ref={host} />
}

/** The picture of a film at its true aspect ratio; the player expands from and returns to this box. */
export function Frame({
  film,
  group,
  auto,
  eager,
}: {
  film: Review
  group: string
  auto?: boolean
  eager?: boolean
}) {
  return (
    <span className="frame" data-film={film.id} style={{ aspectRatio: aspect[film.orientation], '--ratio': aspect[film.orientation] } as CSSProperties}>
      <span className="frame__inner">
        <Poster film={film} eager={eager} />
        <Preview film={film} group={group} auto={auto} />
      </span>
    </span>
  )
}
