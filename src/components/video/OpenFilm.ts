import { createContext, useContext } from 'react'

/** Opens the player, expanding from the film frame inside (or equal to) the clicked element. */
export const OpenFilmContext = createContext<(id: string, from: HTMLElement) => void>(() => {})
export const useOpenFilm = () => useContext(OpenFilmContext)
