// Місця світу: куди дивиться камера. Спільне для 3D і тестів, без three.js.
import type { Station } from './types.ts'

export interface View {
  /** Точка, на яку дивимось. */
  at: [number, number, number]
  /** Кут довкола вертикалі та підйом, градуси. */
  turn: number
  tilt: number
  /** Скільки світу має влізти: ширина й висота в площині точки. */
  w: number
  h: number
  /** Передній край води: розріз біля камери або край поля, коли дивимось згори. */
  edge: number
  /** Чи видно воду в розрізі. */
  slice: boolean
  /** Вода тягнеться від краю до -z (1) чи до +z (-1). */
  dir: 1 | -1
}

export const FOV = 28
export const YARD = { x: 10.2, y: 0, z: -1.2 }
export const BONE = { x: -15, y: -5.2, z: 0 }

const SEA = { edge: 2.2, slice: true, dir: 1 } as const
const FJORD = { edge: -7, slice: false, dir: -1 } as const
const BAY = { edge: 9, slice: false, dir: 1 } as const
const TALL: Record<Station, View> = {
  // Верф: вид із корми, ніс угору, відсіки лежать смугами
  yard: { at: [10.2, 0.95, -0.75], turn: 180, tilt: 35, w: 2.65, h: 4.9, ...FJORD },
  harbour: { at: [-8.4, 0.9, -2.8], turn: 12, tilt: 25, w: 5.9, h: 8.6, ...BAY },
  pier: { at: [0.15, 0.75, 0], turn: 0, tilt: 5, w: 5.4, h: 6.6, ...SEA },
  deep: { at: [-1.6, -3.75, 0], turn: 0, tilt: 0, w: 4.2, h: 8.0, ...SEA },
  bone: { at: [BONE.x, BONE.y, 0], turn: 0, tilt: 0, w: 2.35, h: 4.1, ...SEA },
}
const WIDE: Record<Station, View> = {
  yard: { at: [10.2, 1.0, -0.6], turn: 146, tilt: 27, w: 5.2, h: 4.0, ...FJORD },
  harbour: { at: [-8.9, 1.0, -2.2], turn: 8, tilt: 12, w: 9.5, h: 5.2, ...BAY },
  pier: { at: [0.8, 0.75, 0], turn: 0, tilt: 4, w: 8.6, h: 4.9, ...SEA },
  deep: { at: [-1.6, -3.3, 0], turn: 0, tilt: 0, w: 9.0, h: 6.0, ...SEA },
  bone: { at: [BONE.x, BONE.y, 0], turn: 0, tilt: 0, w: 4.4, h: 2.5, ...SEA },
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t
/** Вертикальний і широкий кадри плавно переходять один в один між 0,8 та 1,3. */
export function viewOf(s: Station, aspect: number): View {
  const t = Math.min(1, Math.max(0, (aspect - 0.8) / 0.5)), a = TALL[s], b = WIDE[s]
  return { at: [0, 1, 2].map((i) => mix(a.at[i], b.at[i], t)) as View['at'], turn: mix(a.turn, b.turn, t), tilt: mix(a.tilt, b.tilt, t), w: mix(a.w, b.w, t), h: mix(a.h, b.h, t), edge: a.edge, slice: a.slice, dir: a.dir }
}
export const isTall = (aspect: number) => aspect < 1

/** Поля в пікселях, які зайняті підписами чи панелями. */
export interface Inset { top: number; right: number; bottom: number; left: number }
export const NO_INSET: Inset = { top: 0, right: 0, bottom: 0, left: 0 }

/** Відстань, з якої прямокутник w×h улазить у кадр повністю. */
export function distance(v: Pick<View, 'w' | 'h'>, aspect: number) {
  const k = 2 * Math.tan((FOV * Math.PI) / 360)
  return Math.max(v.h / k, v.w / (k * aspect))
}

export interface Shape<T> { hit: T; pts: [number, number][] }
/** Найближчий предмет до дотику: відстань до ламаної на екрані. reach є межею в пікселях. */
export function nearest<T>(shapes: Shape<T>[], x: number, y: number, reach: number): T | null {
  let best: T | null = null, d = reach
  for (const s of shapes) {
    const n = s.pts.length
    for (let i = 0; i < Math.max(1, n - 1); i++) {
      const [ax, ay] = s.pts[i], [bx, by] = s.pts[Math.min(n - 1, i + 1)]
      const vx = bx - ax, vy = by - ay, l = vx * vx + vy * vy
      const t = l ? Math.min(1, Math.max(0, ((x - ax) * vx + (y - ay) * vy) / l)) : 0
      const q = Math.hypot(x - ax - vx * t, y - ay - vy * t)
      if (q < d) { d = q; best = s.hit }
    }
  }
  return best
}
