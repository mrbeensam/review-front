import { useCallback, useEffect, useRef, useState, type ComponentType, type ComponentProps } from 'react'
import { Footer } from './components/layout/Footer.tsx'
import { Nav } from './components/layout/Nav.tsx'
import { OpenFilmContext } from './components/video/OpenFilm.ts'
import { setCovered as setPreviewsCovered } from './components/video/playback.ts'
import type PlayerModal from './components/video/PlayerModal.tsx'
import type { Origin } from './components/video/PlayerModal.tsx'
import { useRoute } from './hooks/useRoute.ts'
import { ScrollTrigger } from './animations/gsap.ts'
import { site } from './data/site.ts'
import { Carousel } from './sections/Carousel.tsx'
import { Closing } from './sections/Closing.tsx'
import { Featured } from './sections/Featured.tsx'
import Opening from './sections/Opening.tsx'
import { playOnLoad } from './sections/openingGate.ts'
import { Hero } from './sections/Hero.tsx'
import { Quotes } from './sections/Quotes.tsx'
import { Reels } from './sections/Reels.tsx'
import { Stats } from './sections/Stats.tsx'
import { Story } from './sections/Story.tsx'
import { Wall } from './sections/Wall.tsx'
import { byId } from './utils/films.ts'

const loadPlayer = () => import('./components/video/PlayerModal.tsx')

export function App() {
  const { id, byGesture, open, change, close } = useRoute()
  const [Player, setPlayer] = useState<ComponentType<ComponentProps<typeof PlayerModal>> | null>(null)
  const [shownId, setShownId] = useState(id)
  if (id && id !== shownId) setShownId(id)
  const origin = useRef<Origin | null>(null)
  const shown = byId(shownId)
  // Each play of the opening has its own number; 0 means it is not on screen.
  const [opening, setOpening] = useState(playOnLoad ? 1 : 0)
  const [covered, setCovered] = useState(() => opening > 0)
  const plays = useRef(opening)
  useEffect(() => setPreviewsCovered(opening > 0), [opening])

  const ensurePlayer = useCallback(() => loadPlayer().then((module) => setPlayer(() => module.default)), [])

  // Fetch the player code once the page is idle, so the first click can start sound at once.
  useEffect(() => {
    if (id) return void ensurePlayer()
    const timer = setTimeout(ensurePlayer, 1500)
    return () => clearTimeout(timer)
  }, [id, ensurePlayer])

  useEffect(() => {
    void document.fonts.ready.then(() => ScrollTrigger.refresh())
  }, [])

  useEffect(() => {
    const film = byId(id)
    document.title = film ? `${film.title} — ${site.brandName}` : site.brandName
  }, [id])

  const openFilm = useCallback(
    (filmId: string, element: HTMLElement) => {
      const frame = element.matches('[data-film]') ? element : element.querySelector<HTMLElement>('[data-film]')
      origin.current = { element, frame }
      open(filmId)
    },
    [open],
  )

  return (
    <OpenFilmContext.Provider value={openFilm}>
      {opening > 0 && <Opening key={opening} onReveal={() => setCovered(false)} onDone={() => setOpening(0)} />}
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Nav />
      <main id="main" tabIndex={-1}>
        <Hero
          covered={covered}
          onReplay={() => {
            setCovered(true)
            setOpening((plays.current += 1))
          }}
        />
        <Featured />
        <Wall />
        <Reels />
        <Carousel />
        <Story />
        <Quotes />
        <Stats />
        <Closing />
      </main>
      <Footer />
      {Player && shown && (
        <Player
          film={shown}
          closing={!id}
          byGesture={byGesture}
          origin={origin}
          onClose={close}
          onChange={change}
          onExited={() => {
            origin.current = null
            setShownId(null)
          }}
        />
      )}
    </OpenFilmContext.Provider>
  )
}
