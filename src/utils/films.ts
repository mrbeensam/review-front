import { placeById, type Place, type Places } from '../data/places.ts'
import { reviews, type Orientation, type Review } from '../data/reviews.ts'

/** What the server writes into the page. Without a server, the bundled list is used. */
export interface SiteData {
  films: Review[]
  places: Partial<Places>
  /** Folder of the opening's footage; null when there is none that may be shown. */
  opening?: string | null
}

const isFile = (film: Review) => film.source.type === 'file'

/** The films each place shows. An empty list, or one with nothing to show, means the automatic choice. */
export function resolvePlaces(all: Review[], chosen: Partial<Places> = {}): Record<Place, Review[]> {
  const index = new Map(all.map((film) => [film.id, film]))
  const own = (place: Place) => (chosen[place] ?? []).flatMap((id) => index.get(id) ?? []).slice(0, placeById(place)!.max)
  const or = (list: Review[], automatic: () => Review[]) => (list.length ? list : automatic())

  const featured = own('featured')[0] ?? all.find((film) => film.featured) ?? all[0]
  return {
    opening: or(own('opening'), () => all.slice(0, 9)),
    hero: or(own('hero'), () => all),
    featured: featured ? [featured] : [],
    reels: or(own('reels').filter(isFile), () => {
      const files = all.filter(isFile)
      const portraits = files.filter((film) => film.orientation === 'portrait')
      return portraits.length >= 3 ? portraits : files
    }),
    carousel: or(own('carousel'), () => all),
    stories: or(own('stories'), () => {
      const others = all.filter((film) => film !== featured)
      // Spread the picks across the collection.
      return (others.length ? others : all).filter((_, i, list) => i % Math.max(1, Math.floor(list.length / 4)) === 0).slice(0, 4)
    }),
    closing: or(own('closing'), () => all.slice(-9)),
  }
}

function read(): SiteData {
  const written = typeof document === 'undefined' ? null : document.getElementById('site-data')?.textContent
  return written ? (JSON.parse(written) as SiteData) : { films: [...reviews].sort((a, b) => a.order - b.order), places: {} }
}

const data = read()
// A film chosen as featured also takes the large card on the wall.
const picked = data.places.featured?.find((id) => data.films.some((film) => film.id === id))

export const films: Review[] = picked ? data.films.map((film) => ({ ...film, featured: film.id === picked })) : data.films
export const shown = resolvePlaces(films, data.places)
export const byId = (id: string | null) => films.find((film) => film.id === id)
export const featuredFilm: Review | undefined = shown.featured[0]
export const categories = [...new Set(films.flatMap((film) => film.categories))].sort()
export const openingFolder = data.opening === undefined ? '/videos/opening/' : data.opening

export const aspect: Record<Orientation, number> = { portrait: 9 / 16, landscape: 16 / 9, square: 1 }
