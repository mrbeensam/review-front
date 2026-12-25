import { useCallback, useEffect, useState } from 'react'
import { byId } from '../utils/films.ts'

interface Route {
  id: string | null
  /** True when the player was opened by a click or key press, so it may start with sound. */
  byGesture: boolean
}

const fromPath = () => {
  const match = /^\/review\/([^/]+)\/?$/.exec(location.pathname)
  return match && byId(decodeURIComponent(match[1])) ? decodeURIComponent(match[1]) : null
}

export function useRoute() {
  const [route, setRoute] = useState<Route>(() => ({ id: fromPath(), byGesture: false }))

  useEffect(() => {
    const onPop = () => setRoute({ id: fromPath(), byGesture: false })
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const open = useCallback((id: string) => {
    history.scrollRestoration = 'manual'
    history.pushState({ player: true }, '', `/review/${id}`)
    setRoute({ id, byGesture: true })
  }, [])

  const change = useCallback((id: string) => {
    history.replaceState(history.state, '', `/review/${id}`)
    setRoute({ id, byGesture: true })
  }, [])

  const close = useCallback(() => {
    if (history.state?.player) history.back()
    else history.replaceState(null, '', '/')
    setRoute({ id: null, byGesture: false })
  }, [])

  return { ...route, open, change, close }
}
