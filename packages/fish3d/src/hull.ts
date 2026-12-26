// Обводи човнів і розкладка дошок. Чистий модуль: ним користуються і 3D, і плаский вигляд.
// Осі човна: x уздовж (ніс у плюс), y угору, z до борту.
import type { Goal, HullKind, Plank } from './types.ts'
import { hullFor } from './types.ts'

/** Поперечні перерізи: x, низ кіля, скула (пів ширини, висота), борт (пів ширини, висота). */
type Row = [number, number, number, number, number, number]
const RAW: Record<HullKind, Row[]> = {
  // Шаланда: плоскодонна, широка, спокійна
  shalanda: [[-2.0, -0.28, 0.38, -0.18, 0.48, 0.43], [-1.3, -0.41, 0.53, -0.27, 0.65, 0.36], [-0.44, -0.47, 0.59, -0.32, 0.72, 0.32], [0.44, -0.47, 0.56, -0.31, 0.71, 0.345],
    [1.19, -0.41, 0.41, -0.22, 0.59, 0.43], [1.75, -0.28, 0.22, -0.06, 0.39, 0.56], [2.15, -0.05, 0.06, 0.16, 0.16, 0.71], [2.38, 0.28, 0.015, 0.45, 0.025, 0.85]],
  // Чайка: довга, вузька, обидва кінці гострі й підняті; для цілі зі строком
  chaika: [[-2.75, 0.30, 0.012, 0.42, 0.02, 0.86], [-2.3, -0.12, 0.10, 0.06, 0.20, 0.62], [-1.5, -0.36, 0.33, -0.20, 0.46, 0.38], [-0.5, -0.42, 0.43, -0.27, 0.56, 0.28], [0.5, -0.42, 0.42, -0.27, 0.56, 0.29],
    [1.55, -0.35, 0.29, -0.17, 0.44, 0.42], [2.35, -0.10, 0.09, 0.10, 0.19, 0.70], [2.9, 0.42, 0.012, 0.56, 0.02, 1.08]],
  // Баркас: короткий, високий, широкий; для цілі на багато напрямків
  barkas: [[-1.85, -0.38, 0.46, -0.22, 0.60, 0.62], [-1.2, -0.52, 0.62, -0.32, 0.80, 0.53], [-0.4, -0.57, 0.68, -0.36, 0.87, 0.48], [0.4, -0.57, 0.65, -0.35, 0.86, 0.50],
    [1.05, -0.51, 0.48, -0.25, 0.71, 0.59], [1.55, -0.38, 0.27, -0.08, 0.48, 0.73], [1.92, -0.14, 0.08, 0.16, 0.20, 0.90], [2.12, 0.22, 0.015, 0.48, 0.025, 1.04]],
}

/** Розхил бортів: з корми обидва мають бути видні зсередини. */
const widen = (r: Row): Row => [r[0] * 1.12, r[1] * 1.15, r[2] * 1.2, r[3] * 1.15, r[4] * 1.5, r[5] * 1.42]
export const HULLS = Object.fromEntries(Object.entries(RAW).map(([k, v]) => [k, v.map(widen)])) as Record<HullKind, Row[]>

export interface Slice { keel: number; cw: number; cy: number; gw: number; gy: number }
export function slice(kind: HullKind, x: number): Slice {
  const H = HULLS[kind]
  let i = 1
  while (i < H.length - 1 && x > H[i][0]) i++
  const a = H[i - 1], b = H[i], t = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])))
  const m = (k: number) => a[k] + (b[k] - a[k]) * t
  return { keel: m(1), cw: m(2), cy: m(3), gw: m(4), gy: m(5) }
}
export const ends = (kind: HullKind) => [HULLS[kind][0][0], HULLS[kind][HULLS[kind].length - 1][0]] as const

/** Точка борту: v від 0 (скула) до 1 (планшир), out назовні. */
export function side(kind: HullKind, x: number, v: number, s: 1 | -1, out = 0): [number, number, number] {
  const q = slice(kind, x)
  return [x, q.cy + (q.gy - q.cy) * v - out * 0.25, s * (q.cw + (q.gw - q.cw) * v + out)]
}

export const MAX_ROWS = 6
export interface PlankSlot { id: string; plank: Plank; section: number; x0: number; x1: number; v0: number; v1: number; strips: number; seed: number }
export interface SectionSlot { id: string; name: string; index: number; x0: number; x1: number; done: boolean; planks: PlankSlot[] }
export interface HullPlan { kind: HullKind; x0: number; x1: number; sections: SectionSlot[]; frames: number[] }

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) / 4294967296 }

/** Розкладає справи цілі по бортах. Порядок дошок збігається з порядком справ, тому нічого не стрибає. */
export function planHull(goal: Goal, deadline = false): HullPlan {
  const kind = hullFor(goal, deadline), [a, b] = ends(kind)
  const x0 = a + (kind === 'chaika' ? 0.46 : 0.06), x1 = b - 0.46
  const n = Math.max(1, goal.sections.length), w = (x1 - x0) / n
  const sections = goal.sections.map((s, i): SectionSlot => {
    const sx0 = x0 + w * i, sx1 = sx0 + w, m = s.planks.length
    const cols = Math.max(1, Math.ceil(m / MAX_ROWS))
    const planks: PlankSlot[] = []
    for (let c = 0; c < cols; c++) {
      const list = s.planks.filter((_, k) => k % cols === c)
      const sum = list.reduce((q, p) => q + 1 + ((p.weight ?? 1) - 1) * 0.45, 0) || 1
      let v = 0
      for (const p of list) {
        const h = (1 + ((p.weight ?? 1) - 1) * 0.45) / sum
        planks.push({ id: p.id, plank: p, section: i, x0: sx0 + (w / cols) * c, x1: sx0 + (w / cols) * (c + 1), v0: v, v1: v + h, strips: Math.max(1, Math.round(h * 5)), seed: hash(p.id) })
        v += h
      }
    }
    return { id: s.id, name: s.name, index: i, x0: sx0, x1: sx1, done: m > 0 && s.planks.every((p) => p.state === 'done'), planks }
  })
  const frames: number[] = []
  const per = n <= 4 ? 3 : 2
  for (let i = 0; i < n; i++) for (let k = 0; k < per; k++) frames.push(x0 + w * (i + k / per))
  frames.push(x1)
  return { kind, x0, x1, sections, frames }
}
