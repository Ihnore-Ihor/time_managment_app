// Кістка: рідкісний впізнаваний знак. Один опис для об'ємної риби, SVG, вітрила й пікселів.
import { HEAD2D } from './head2d.ts'

export type P2 = [number, number]
export { HEAD2D }

/** Хребет: голова ліворуч (мінус), хвіст праворуч. t від 0 до 1. */
export const LEN = 2.35
export const spine = (t: number): P2 => [LEN * t, 0.13 * Math.sin(t * Math.PI * 1.2) - 0.05 * t]
export function tangent(t: number): P2 {
  const a = spine(t - 1e-3), b = spine(t + 1e-3), n = Math.hypot(b[0] - a[0], b[1] - a[1])
  return [(b[0] - a[0]) / n, (b[1] - a[1]) / n]
}
const envelope = (t: number) => 0.74 * Math.sin(Math.PI * Math.min(1, (t + 0.12) ** 0.6)) ** 0.85 + 0.05

export interface Rib { index: number; t: number; root: P2; up: P2[]; down: P2[] }
/** Ребра-причини: від 3 до 8, відхилені до хвоста й вигнуті. */
export function ribs(n: number): Rib[] {
  return Array.from({ length: n }, (_, i) => {
    const t = 0.10 + (0.66 * i) / Math.max(1, n - 1), root = spine(t), d = tangent(t)
    const path = (s: 1 | -1, k: number) => {
      const len = envelope(t) * k, pts: P2[] = [], steps = 6
      let p: P2 = [root[0], root[1] + s * 0.045]
      for (let j = 0; j <= steps; j++) {
        pts.push(p)
        const a = ((70 - 34 * (j / steps)) * Math.PI) / 180, c = Math.cos(a), q = s * Math.sin(a)
        p = [p[0] + ((d[0] * c - d[1] * q) * len) / steps, p[1] + ((d[1] * c + d[0] * q) * len) / steps]
      }
      return pts
    }
    return { index: i, t, root, up: path(1, 1), down: path(-1, 0.9) }
  })
}

/** Хвіст: шість пластин віялом. */
export const TAIL = Array.from({ length: 6 }, (_, i) => {
  const k = (i / 5) * 2 - 1
  return { angle: (50 * Math.PI * k) / 180 - 0.16, length: 0.36 + 0.24 * Math.abs(k), width: 0.055 + 0.012 * Math.abs(k) }
})

/** Клин уздовж ламаної: контур для SVG. */
export function wedge(pts: P2[], w0: number, w1: number): P2[] {
  const L: P2[] = [], R: P2[] = []
  pts.forEach(([x, y], i) => {
    const [ax, ay] = pts[Math.max(0, i - 1)], [bx, by] = pts[Math.min(pts.length - 1, i + 1)]
    const n = Math.hypot(bx - ax, by - ay) || 1, w = w0 + ((w1 - w0) * i) / (pts.length - 1)
    L.push([x - ((by - ay) / n) * w, y + ((bx - ax) / n) * w])
    R.unshift([x + ((by - ay) / n) * w, y - ((bx - ax) / n) * w])
  })
  return [...L, ...R]
}

/** Знак програми з design/shared/sign.js (96×48, голова ліворуч). Тут він потрібен для вітрила. */
export const SIGN = {
  skull: 'M2 26 8 17 16 10 25 7 32 10 34 18 33 27 34 34 29 40 22 41 18 37 23 34 24 31 15 31 6 29Z',
  jaw: 'M7 32 15 34 20 34 15 38 19 42 14 41 8 36Z',
  eye: 'M17 16 21 14 25 17 24 21 20 23 16 20Z',
  spine: 'M34 21 44 20 58 20 72 22 80 23 80 26 72 26 58 25.5 44 26 34 27Z',
  ribs: ['M39 21 43 8 48 1 50 2 47 10 45 21Z', 'M50 20.5 54 9 59 4 61 5 58 12 56 20.5Z', 'M61 20.8 65 12 69 9 71 10 68 15 66.5 21Z',
    'M39 26 42 38 47 47 49.5 46 47 37 45 26Z', 'M50 25.8 54 36 59 42.5 61 41.5 58 34 56 25.8Z', 'M61 25.6 65 33 69 37.5 71 36.5 68 31.5 66.5 26Z'],
  tail: 'M78 22.5 84 13 94 5 90 17 87 24 91 33 95 43 84 35 78 26.5Z',
}
export const points = (path: string): P2[] => {
  const v = path.replace(/[MZ]/g, '').trim().split(/\s+/).map(Number)
  return Array.from({ length: v.length / 2 }, (_, i) => [v[i * 2], v[i * 2 + 1]])
}
/** Усі шматки знака багатокутниками; перший має отвір ока. */
export const SIGN_POLYS = [SIGN.skull, SIGN.jaw, SIGN.spine, ...SIGN.ribs, SIGN.tail].map(points)
export const SIGN_EYE = points(SIGN.eye)
