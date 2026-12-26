import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

export const MOTION = {
  easeOut: 'power3.out',
  easeCrisp: 'power4.out',
  easeExpo: 'expo.out',
  easeFloat: 'sine.inOut',
} as const

export { gsap, ScrollTrigger }
