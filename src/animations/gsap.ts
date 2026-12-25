import { gsap } from 'gsap'
import { useGSAP } from '@gsap/react'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { Flip } from 'gsap/Flip'

gsap.registerPlugin(useGSAP, ScrollTrigger, Flip)

export const EASE = 'power3.out'
export const NO_REDUCE = '(prefers-reduced-motion: no-preference)'
export { gsap, useGSAP, ScrollTrigger, Flip }
