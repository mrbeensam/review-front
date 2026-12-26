import { films } from '../utils/films.ts'

/**
 * Whether this load of the page shows the opening. Decided once, as the script starts: it plays on
 * every arrival and every reload of the home page, and nothing that happens within the page asks again.
 */
declare global {
  interface Window {
    /** Set by the end-to-end tests that are about the page rather than the opening. */
    __noOpening?: boolean
  }
}

function decide() {
  if (!films.length || window.__noOpening || window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden) return false
  if (location.pathname.startsWith('/review/')) return false
  const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
  const type = entry?.type
  // Going back or forward returns to where the visitor was; a link to a section goes to that section.
  if (type === 'back_forward' || (location.hash && type !== 'reload')) return false
  const context = document.createElement('canvas').getContext('webgl2')
  context?.getExtension('WEBGL_lose_context')?.loseContext()
  return !!context
}

function startAtTheTop() {
  history.scrollRestoration = 'manual'
  if (location.hash) history.replaceState(history.state, '', location.pathname + location.search)
  window.scrollTo({ top: 0, behavior: 'instant' })
}

/**
 * A reload must not put the old position back. The browser only honours that if it was asked for
 * before the page was left, so every departure asks, and notes the position for going back to it.
 */
function looksAfterScrolling() {
  window.addEventListener('pagehide', () => {
    history.replaceState({ ...history.state, scrollY: window.scrollY }, '')
    history.scrollRestoration = 'manual'
  })
  const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
  const left = (history.state as { scrollY?: number } | null)?.scrollY
  window.addEventListener(
    'load',
    () =>
      setTimeout(() => {
        // Reloading or going back without the opening: return to where the visitor was.
        if (!playOnLoad && left && entry?.type !== 'navigate') window.scrollTo({ top: left, behavior: 'instant' })
        history.scrollRestoration = 'auto'
      }),
    { once: true },
  )
}

export const playOnLoad = decide()
if (playOnLoad) startAtTheTop()
looksAfterScrolling()
