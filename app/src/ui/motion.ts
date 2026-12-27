/** Рух: криві зі скіла animate, одна пружина з малим перельотом. Саме по собі рухається лише тло: alive.ts. */
export const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)'
export const EASE_IO = 'cubic-bezier(0.77, 0, 0.175, 1)'
export const EASE_DRAWER = 'cubic-bezier(0.32, 0.72, 0, 1)'
export const SPRING = (() => {
  const z = 0.75, w = 2 * Math.PI, out: number[] = []
  for (let i = 0; i <= 28; i++) {
    const t = (i / 28) * 1.25, wd = w * Math.sqrt(1 - z * z)
    out.push(+(1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t))).toFixed(4))
  }
  out[28] = 1
  return `linear(${out.join(',')})`
})()

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

export function rng(seed: string): () => number {
  let s = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)
  s = Math.imul(s ^ (s >>> 15), 2246822519) >>> 0 // схожі імена мають давати несхожі числа
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296
}

const media = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null
/** Спокійний рух: як у системі або з налаштувань програми. */
export const calm = () => {
  const own = document.documentElement.dataset.motion
  return own === 'calm' || (own !== 'full' && !!media?.matches)
}

const MOVES = ['transform', 'translate', 'scale', 'rotate'] as const
/** WAAPI, який за спокійного руху лишає тільки прозорість. */
export function anim(el: Element | null | undefined, frames: Keyframe[], o: KeyframeAnimationOptions = {}): Promise<void> {
  if (!el) return Promise.resolve()
  const quiet = calm()
  const list = quiet ? frames.map(f => { const g = { ...f }; for (const k of MOVES) delete g[k]; return g }).filter(f => Object.keys(f).some(k => k !== 'offset')) : frames
  if (!list.length) return Promise.resolve()
  const a = el.animate(list, { duration: 220, easing: EASE, ...o, ...(quiet ? { duration: 150, delay: 0 } : {}) })
  return a.finished.then(() => {}, () => {})
}
