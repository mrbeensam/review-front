// Every field that arrives from outside passes through here.
import { placeById, places, type Place } from '../src/data/places.ts'
import { HttpError } from './errors.ts'

const bad = (message: string) => new HttpError(400, message)
// Control characters other than tab and newline have no place in any field.
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/g

export function text(value: unknown, name: string, max: number, multiline = false) {
  if (typeof value !== 'string') throw bad(`${name} must be text.`)
  let clean = value.replace(/\r\n?/g, '\n').replace(CONTROL, '').trim()
  if (!multiline) clean = clean.replace(/\s+/g, ' ')
  if (clean.length > max) throw bad(`${name} can be at most ${max} characters.`)
  return clean
}

export function email(value: unknown) {
  const clean = text(value, 'Email', 254)
  if (!/^[^\s@]+@[^\s@]+$/.test(clean)) throw bad('Enter an email address.')
  return clean
}

export function newPassword(value: unknown) {
  if (typeof value !== 'string' || value.length < 12) throw bad('The password needs at least 12 characters.')
  if (value.length > 200) throw bad('The password can be at most 200 characters.')
  return value
}

/** A password being checked: any length that could have been set. */
export const password = (value: unknown) => (typeof value === 'string' ? value.slice(0, 201) : '')

export function categories(value: unknown) {
  if (!Array.isArray(value)) throw bad('Categories must be a list.')
  const clean = [...new Set(value.map((item) => text(item, 'A category', 40)).filter(Boolean))]
  if (clean.length > 8) throw bad('A film can have at most 8 categories.')
  return clean
}

export function date(value: unknown) {
  const clean = text(value, 'Date', 10)
  if (clean && (!/^\d{4}-\d{2}-\d{2}$/.test(clean) || new Date(`${clean}T00:00:00Z`).toJSON()?.slice(0, 10) !== clean)) {
    throw bad('Enter a real date.')
  }
  return clean
}

export function place(value: unknown): Place {
  const found = typeof value === 'string' ? placeById(value) : undefined
  if (!found) throw bad('There is no such place.')
  return found.id
}

export function placeList(value: unknown): Place[] {
  if (!Array.isArray(value) || value.length > places.length) throw bad('Places must be a list.')
  return [...new Set(value.map(place))]
}

export function idList(value: unknown, known: (id: string) => boolean, max: number) {
  if (!Array.isArray(value) || !value.every((id) => typeof id === 'string' && known(id))) throw bad('That list names a film that does not exist.')
  if (new Set(value).size !== value.length) throw bad('A film can be in a place only once.')
  if (value.length > max) throw bad(`This place takes at most ${max}.`)
  return value as string[]
}

export function whole(value: unknown, name: string, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw bad(`${name} is out of range.`)
  return value
}

export function seconds(value: unknown, max: number) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max + 1) throw bad('That moment is not in the film.')
  return value
}
