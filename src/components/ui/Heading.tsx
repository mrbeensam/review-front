import { useRef } from 'react'
import { gsap, useGSAP, NO_REDUCE, EASE } from '../../animations/gsap.ts'
import { motion } from '../../animations/tokens.ts'

/** A headline revealed word by word, once. `italic` marks the one italic word or phrase. */
export function Heading({
  text,
  italic,
  as: Tag = 'h2',
  id,
  className = 'heading',
  immediate = false,
  hold = false,
}: {
  text: string
  italic?: string
  as?: 'h1' | 'h2'
  id?: string
  className?: string
  immediate?: boolean
  /** Wait, fully visible, while something covers the heading. */
  hold?: boolean
}) {
  const ref = useRef<HTMLHeadingElement>(null)
  const start = italic ? text.indexOf(italic) : -1

  useGSAP(
    () => {
      if (hold) return
      gsap.matchMedia().add(NO_REDUCE, () => {
        gsap.from(ref.current!.querySelectorAll('.word > span'), {
          yPercent: 115,
          duration: motion.cinematic,
          ease: EASE,
          stagger: 0.06,
          clearProps: 'transform',
          scrollTrigger: immediate ? undefined : { trigger: ref.current, start: 'top 92%', once: true },
        })
      })
    },
    { scope: ref, dependencies: [hold] },
  )

  let position = 0
  return (
    <Tag ref={ref} id={id} className={className}>
      {text.split(' ').map((word, index) => {
        const at = position
        position += word.length + 1
        const slanted = start >= 0 && at >= start && at < start + italic!.length
        return (
          <span key={index}>
            {index > 0 && ' '}
            <span className="word">
              <span>{slanted ? <em>{word}</em> : word}</span>
            </span>
          </span>
        )
      })}
    </Tag>
  )
}
