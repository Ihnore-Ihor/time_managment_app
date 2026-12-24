/** Перетягування одним пальцем або мишею. Довгий дотик чи зсув починає рух, короткий лишається дотиком. */
import { useEffect, useRef, type RefObject } from 'react'

export interface DragHandlers {
  start?: (p: { x: number; y: number }) => boolean | void
  move?: (p: { x: number; y: number; vx: number }) => void
  end?: (p: { x: number; y: number; cancel: boolean }) => void
}

export function useDraggable(ref: RefObject<HTMLElement | null>, handlers: DragHandlers | null): void {
  const h = useRef(handlers)
  h.current = handlers
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let p: { id: number; x: number; y: number; on: boolean; touch: boolean; timer?: ReturnType<typeof setTimeout> } | null = null
    const begin = () => {
      if (!p || p.on) return
      if (!h.current || h.current.start?.({ x: p.x, y: p.y }) === false) { p = null; return }
      p.on = true
      try { el.setPointerCapture(p.id) } catch { /* палець уже піднято */ }
    }
    const down = (e: PointerEvent) => {
      if (e.button || p || !h.current || (e.target as Element).closest('input,textarea,[data-nodrag]')) return
      p = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, touch: e.pointerType === 'touch' }
      if (p.touch) p.timer = setTimeout(begin, 230)
    }
    const move = (e: PointerEvent) => {
      if (!p || e.pointerId !== p.id) return
      if (!p.on) {
        if (Math.hypot(e.clientX - p.x, e.clientY - p.y) <= 8) return
        if (p.touch) { clearTimeout(p.timer); p = null; return } // це гортання
        begin()
        if (!p) return
      }
      h.current?.move?.({ x: e.clientX, y: e.clientY, vx: e.movementX })
    }
    const finish = (e: PointerEvent) => {
      if (!p || e.pointerId !== p.id) return
      clearTimeout(p.timer)
      const was = p
      p = null
      if (!was.on) return
      // Відпускання після руху не має рахуватись натисканням.
      const eat = (c: Event) => { c.stopPropagation(); c.preventDefault() }
      window.addEventListener('click', eat, { capture: true, once: true })
      setTimeout(() => window.removeEventListener('click', eat, true), 50)
      h.current?.end?.({ x: e.clientX, y: e.clientY, cancel: e.type === 'pointercancel' })
    }
    const touchmove = (e: TouchEvent) => { if (p?.on) e.preventDefault() }
    const menu = (e: Event) => { if (p?.touch) e.preventDefault() }
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !p?.on) return
      e.stopPropagation()
      const was = p
      p = null
      h.current?.end?.({ x: was.x, y: was.y, cancel: true })
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', finish)
    el.addEventListener('pointercancel', finish)
    el.addEventListener('touchmove', touchmove, { passive: false })
    el.addEventListener('contextmenu', menu)
    window.addEventListener('keydown', esc, true)
    return () => {
      clearTimeout(p?.timer)
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', finish)
      el.removeEventListener('pointercancel', finish)
      el.removeEventListener('touchmove', touchmove)
      el.removeEventListener('contextmenu', menu)
      window.removeEventListener('keydown', esc, true)
    }
  }, [ref])
}
