import { useRef, type CSSProperties } from 'react'
import { gsap, useGSAP, NO_REDUCE } from '../animations/gsap.ts'
import { Heading } from '../components/ui/Heading.tsx'
import { Poster } from '../components/video/Film.tsx'
import { shown } from '../utils/films.ts'

const arch = shown.closing

export function Closing() {
  return arch.length ? <Arch /> : null
}

function Arch() {
  const section = useRef<HTMLElement>(null)

  useGSAP(
    () => {
      gsap.matchMedia().add(NO_REDUCE, () => {
        const middle = (arch.length - 1) / 2
        gsap.from('.closing__tile img', {
          x: (i: number) => (i - middle) * 36,
          y: (i: number) => 90 + Math.abs(i - middle) * 30,
          rotation: (i: number) => (i - middle) * 5,
          opacity: 0.2,
          ease: 'none',
          scrollTrigger: { trigger: section.current, start: 'top 85%', end: 'top 15%', scrub: 0.6 },
        })
      })
    },
    { scope: section },
  )

  return (
    <section className="section closing" ref={section} aria-labelledby="closing-title">
      <div className="closing__arch">
        <div className="closing__tiles" aria-hidden>
          {arch.map((film, i) => {
            const angle = Math.PI * (1 - (arch.length > 1 ? i / (arch.length - 1) : 0.5))
            return (
              <div
                className="closing__tile"
                key={film.id}
                style={{ '--x': Math.cos(angle).toFixed(3), '--y': (1 - Math.sin(angle)).toFixed(3) } as CSSProperties}
              >
                <Poster film={film} />
              </div>
            )
          })}
        </div>
        <div className="closing__text">
          <Heading id="closing-title" text="Real Stories. Real People. Real Impact." italic="Real Impact." />
          <p>Every experience is different. Discover the stories, perspectives, and moments that make each journey unique.</p>
          <a className="button button--primary" href="#reviews">
            Explore More Stories
          </a>
        </div>
      </div>
    </section>
  )
}
