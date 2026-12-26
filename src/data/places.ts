/** The places on the page that the administrator fills, in page order. */
export const places = [
  { id: 'opening', name: 'Logo opening', max: 9, about: 'Nine films play inside the logo when the page opens. With fewer than nine, they repeat.' },
  { id: 'hero', name: 'Hero background', max: Infinity, about: 'The drifting rows of films behind the headline.' },
  { id: 'featured', name: 'Featured review', max: 1, about: 'The one large film below the headline.' },
  { id: 'reels', name: 'Reels', max: Infinity, about: 'The tall player that visitors step through one film at a time.' },
  { id: 'carousel', name: 'Moving strip', max: Infinity, about: 'The band of films that drifts across the page.' },
  { id: 'stories', name: 'Stories', max: 4, about: 'The films told one after another as the visitor scrolls.' },
  { id: 'closing', name: 'Closing arch', max: 9, about: 'The posters that gather around the last headline.' },
] as const

export type Place = (typeof places)[number]['id']
export type Places = Record<Place, string[]>

export const placeById = (id: string) => places.find((place) => place.id === id)
