import { films } from '../utils/films.ts'

const real = films.filter((film) => !film.placeholder)
const minutes = Math.round(real.reduce((sum, film) => sum + film.duration, 0) / 60)
const topics = new Set(real.flatMap((film) => film.categories)).size

const stats = [
  { value: real.length, label: 'Films' },
  { value: minutes, label: 'Minutes of stories' },
  { value: topics, label: 'Categories' },
].filter((stat) => stat.value > 0)

export function Stats() {
  if (!real.length) return null
  return (
    <section className="section stats" aria-label="In numbers">
      <dl>
        {stats.map((stat) => (
          <div key={stat.label}>
            <dt>{stat.label}</dt>
            <dd>{stat.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
