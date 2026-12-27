/**
 * Море живе, лише доки на нього дивляться. Вікно сховали, воно втратило фокус або дві хвилини ніхто нічого
 * не чіпав: рух стихає, і далі 0 кадрів. Вимкнути зовсім можна в налаштуваннях, так само його гасить «Спокійний рух».
 */
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { calm, clamp } from './motion.ts'
import { useTheme } from './theme.ts'

const IDLE = 120_000
const subs = new Set<() => void>()
let last = 0, away = false, awake = true, wait = 0

function check(): void {
  clearTimeout(wait)
  const rest = last + IDLE - performance.now(), now = !document.hidden && !away && rest > 0
  if (now) wait = window.setTimeout(check, rest + 50)
  if (now !== awake) { awake = now; subs.forEach(f => f()) }
}
/** Миша, що лише проминає вікно, з яким не працюють, моря не будить: дотик і клавіша будять завжди. */
const touch = (e?: Event) => { if (away && (e?.type === 'pointermove' || e?.type === 'wheel') && !document.hasFocus()) return; last = performance.now(); if (!awake) { away = false; check() } }
if (typeof document === 'object') {
  for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const) addEventListener(e, touch, { passive: true, capture: true })
  addEventListener('blur', () => { away = true; check() }); addEventListener('focus', () => { away = false; touch(); check() })
  document.addEventListener('visibilitychange', () => { if (!document.hidden) last = performance.now(); check() })
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => subs.forEach(f => f()))
  touch(); check()
}

/** Чи має море рухатись просто зараз: null, коли його спинено налаштуванням чи спокійним рухом. */
export function useAlive(): boolean | null {
  const look = useTheme(), now = useSyncExternalStore(f => { subs.add(f); return () => void subs.delete(f) }, () => (calm() ? null : awake))
  return look.sea === 'still' ? null : now
}

/**
 * Годинник моря для піксельної води. Рух наростає за 2,4 с і стихає за 2 с: увагу краде не сам рух, а його раптовий
 * початок (research/motion.md). Таймер між кадрами, бо вісім кадрів на секунду для клітинок по три пікселі досить.
 */
export function useSeaClock(alive: boolean | null, fps: number, draw: () => void): { t: number } {
  const clock = useRef({ t: 0, k: 0 }), paint = useRef(draw)
  paint.current = draw
  useEffect(() => {
    const c = clock.current
    let nap = 0, raf = 0, was = 0
    const frame = (now: number) => {
      const dt = was ? Math.min(0.3, (now - was) / 1000) : 0
      was = now; c.k = clamp(c.k + (alive ? dt / 2.4 : -dt / 2)); c.t += dt * c.k * c.k * (3 - 2 * c.k)
      paint.current()
      if (alive || c.k > 0) next()
    }
    const next = () => { nap = window.setTimeout(() => { raf = requestAnimationFrame(frame) }, 1000 / fps - 8) }
    if (alive === null) c.k = 0
    else if (alive || c.k > 0) next()
    return () => { clearTimeout(nap); cancelAnimationFrame(raf) }
  }, [alive, fps])
  return clock.current
}
