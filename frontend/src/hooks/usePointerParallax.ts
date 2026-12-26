import { useEffect } from 'react'
import type { RefObject } from 'react'

/**
 * Controlled desktop-only pointer parallax across elements carrying `data-depth="<px>"`.
 * Uses requestAnimationFrame interpolation and direct CSS transform writes (zero React re-renders).
 */
export function usePointerParallax(containerRef: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return
    const isFinePointer = window.matchMedia?.('(pointer: fine)').matches
    if (!isFinePointer) return
    const el = containerRef.current
    if (!el) return

    let targetX = 0
    let targetY = 0
    let curX = 0
    let curY = 0
    let rafId = 0

    const apply = () => {
      curX += (targetX - curX) * 0.09
      curY += (targetY - curY) * 0.09
      const layers = el.querySelectorAll<HTMLElement>('[data-depth]')
      layers.forEach((node) => {
        const depth = Number(node.dataset.depth || 0)
        const tx = (curX * depth).toFixed(2)
        const ty = (curY * depth).toFixed(2)
        node.style.transform = `translate3d(${tx}px, ${ty}px, 0)`
      })
      if (Math.abs(targetX - curX) > 0.002 || Math.abs(targetY - curY) > 0.002) {
        rafId = window.requestAnimationFrame(apply)
      } else {
        rafId = 0
      }
    }

    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(apply)
    }

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      const rect = el.getBoundingClientRect()
      targetX = ((e.clientX - rect.left) / rect.width - 0.5) * 2
      targetY = ((e.clientY - rect.top) / rect.height - 0.5) * 2
      schedule()
    }

    const onLeave = () => {
      targetX = 0
      targetY = 0
      schedule()
    }

    el.addEventListener('pointermove', onMove, { passive: true })
    el.addEventListener('pointerleave', onLeave, { passive: true })
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerleave', onLeave)
    }
  }, [containerRef, enabled])
}
