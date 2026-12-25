import { useCallback, useLayoutEffect, useState, type RefObject } from 'react'
import { registerPrimary } from './playback.ts'

interface PlayerState {
  playing: boolean
  muted: boolean
  buffering: boolean
  error: boolean
  duration: number
}

const initial: PlayerState = { playing: false, muted: false, buffering: false, error: false, duration: 0 }

/** State and actions for one primary <video>. The file is only requested once load() is called. */
export function useFilmPlayer(ref: RefObject<HTMLVideoElement | null>, mounted: boolean) {
  const [state, setState] = useState(initial)

  useLayoutEffect(() => {
    const video = ref.current
    if (!video) return
    const set = (patch: Partial<PlayerState>) => setState((s) => ({ ...s, ...patch }))
    const events: Record<string, () => void> = {
      play: () => set({ playing: true }),
      pause: () => set({ playing: false, buffering: false }),
      playing: () => set({ buffering: false, error: false }),
      waiting: () => set({ buffering: true }),
      canplay: () => set({ buffering: false }),
      volumechange: () => set({ muted: video.muted }),
      loadedmetadata: () => set({ duration: video.duration }),
      error: () => video.getAttribute('src') && set({ error: true, buffering: false, playing: false }),
    }
    Object.entries(events).forEach(([name, handler]) => video.addEventListener(name, handler))
    const unregister = registerPrimary(video)
    return () => {
      Object.entries(events).forEach(([name, handler]) => video.removeEventListener(name, handler))
      unregister()
    }
  }, [ref, mounted])

  const play = useCallback(() => {
    // Refused autoplay leaves the player paused with its play button showing.
    ref.current?.play().catch(() => setState((s) => ({ ...s, buffering: false })))
  }, [ref])

  const load = useCallback(
    (src: string | null, autoplay: boolean) => {
      const video = ref.current
      if (!video) return
      video.pause()
      setState((s) => ({ ...initial, muted: s.muted }))
      if (src === null) {
        video.removeAttribute('src')
        video.load()
        return
      }
      video.src = src
      if (autoplay) {
        setState((s) => ({ ...s, buffering: true }))
        play()
      }
    },
    [ref, play],
  )

  const toggle = useCallback(() => {
    if (ref.current?.paused) play()
    else ref.current?.pause()
  }, [ref, play])

  const retry = useCallback(() => {
    const src = ref.current?.getAttribute('src')
    if (!src) return
    load(src, false)
    ref.current?.load()
    play()
  }, [ref, load, play])

  const toggleMute = useCallback(() => {
    if (ref.current) ref.current.muted = !ref.current.muted
  }, [ref])

  return { ...state, load, toggle, retry, toggleMute }
}

export function toggleFullscreen(container: HTMLElement | null, video: HTMLVideoElement | null) {
  if (document.fullscreenElement) void document.exitFullscreen()
  else if (container?.requestFullscreen) container.requestFullscreen().catch(() => {})
  else (video as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null)?.webkitEnterFullscreen?.()
}
