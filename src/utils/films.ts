import { reviews, type Orientation, type Review } from '../data/reviews.ts'

export const films: Review[] = [...reviews].sort((a, b) => a.order - b.order)
export const byId = (id: string | null) => films.find((film) => film.id === id)
export const featuredFilm = films.find((film) => film.featured) ?? films[0]
export const categories = [...new Set(films.flatMap((film) => film.categories))].sort()

export const aspect: Record<Orientation, number> = { portrait: 9 / 16, landscape: 16 / 9, square: 1 }
