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

/**
 * Значок на сітці 24×24, вісь y донизу. Голова з оком, хребет, три пари товстих ребер, хвіст.
 * Око є отвором: у програмі за ним може світитись ліхтар.
 */
export const MARK = {
  size: 24,
  bone: [
    [[0.6, 12.6], [2.6, 9.4], [5.2, 7.2], [7.6, 7.4], [9, 9.6], [9.2, 12], [8.6, 14.8], [6.8, 16.6], [4.6, 15.6], [2.2, 14.2]],
    [[8.8, 10.9], [19.4, 11.3], [19.4, 12.7], [8.8, 13.1]],
    [[10.2, 11.4], [12.3, 11.4], [14.6, 4.9], [13.2, 5.4]], [[10.2, 12.6], [12.3, 12.6], [14.6, 19.1], [13.2, 18.6]],
    [[13.4, 11.4], [15.3, 11.4], [17.3, 6.4], [16.1, 6.8]], [[13.4, 12.6], [15.3, 12.6], [17.3, 17.6], [16.1, 17.2]],
    [[16.4, 11.4], [18, 11.4], [19.6, 8.4], [18.7, 8.6]], [[16.4, 12.6], [18, 12.6], [19.6, 15.6], [18.7, 15.4]],
    [[18.8, 12], [23.4, 6.6], [22.4, 12], [23.4, 17.4]],
  ] as P2[][],
  eye: [[3.9, 10.9], [5.2, 9.6], [6.5, 10.9], [5.2, 12.2]] as P2[],
}

/** Піксельний знак 24×15: # кістка, + тінь, o око. */
export const SPRITE = [
  '.............#..........',
  '....###.....##...#......',
  '..######....#...##..#..#',
  '.########..##...#..##.##',
  '.###oo###..#...##..#..#+',
  '####oo###.##...#..##.##.',
  '#########.#.##.#.##.###.',
  '#########################'.slice(0, 24),
  '+++++####+#++#++#+#++##+',
  '.....####.#..#..#.#..##.',
  '..#######.##.##.##.#..##',
  '..+#####+..#..#..#.##..#',
  '...+++++...##.##.#..#..#',
  '............#..#........',
  '............+#..........',
]
