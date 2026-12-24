// Плаский двійник: ті самі дані й місця, вид збоку. Тут лише геометрія, без React.
import type { Hit, SeaData, Station, Thought } from '../types.ts'
import { LEN, ribs, type P2 } from '../bone.ts'
import { ends, planHull, side, slice } from '../hull.ts'
import type { Shape } from '../stations.ts'

export interface Frame { x: number; y: number; w: number; h: number; k: number }
const BOX: Record<Station | 'stern', { tall: [number, number, number, number]; wide: [number, number, number, number] }> = {
  // середина x, y, скільки світу має влізти
  yard: { tall: [0.12, 0.75, 5.5, 5.2], wide: [0.1, 0.85, 7.5, 4.4] },
  stern: { tall: [0, 0.15, 2.7, 4.9], wide: [0, 0.15, 2.7, 4.9] },
  harbour: { tall: [0, 1.0, 6.2, 7.4], wide: [0, 1.0, 10.5, 5.6] },
  pier: { tall: [0.15, 0.75, 5.4, 6.6], wide: [0.8, 0.75, 8.6, 4.9] },
  deep: { tall: [-1.6, -3.75, 4.2, 8.0], wide: [-1.6, -3.3, 9.0, 6.0] },
  bone: { tall: [0, 0, 2.3, 4.0], wide: [0, 0, 4.3, 2.4] },
}
/** Вікно у світ: ліва межа, верх, розмір і пікселів на одиницю. */
export function frameOf(s: Station | 'stern', W: number, H: number): Frame {
  const [cx, cy, w, h] = W / H < 1 ? BOX[s].tall : BOX[s].wide
  const k = Math.min(W / w, H / h)
  return { x: cx - W / k / 2, y: cy + H / k / 2, w: W / k, h: H / k, k }
}
/** На високому екрані човен на стапелі видно з корми, як у 3D: відсіки лежать смугами. */
export const isStern = (s: Station, d: SeaData, W: number, H: number) => s === 'yard' && !!d.goal && !d.goal.launched && W / H < 1
const TILT = (35 * Math.PI) / 180, FAR = 9.8, C = Math.cos(TILT), S = Math.sin(TILT)
/** Точка корпусу (уздовж, угору, до борту) очима того, хто стоїть за кормою. */
export function sternPoint([x, y, z]: readonly [number, number, number]): P2 {
  const a = x - 0.1, b = y - 0.35, q = FAR / (FAR + a * C - b * S)
  return [z * q, (a * S + b * C) * q]
}
export const isBoneUp = (W: number, H: number) => W / H < 1
/** Кістка в координатах кадру: голова ліворуч, на високому екрані вгору. */
export const bonePoint = (p: P2, up: boolean): P2 => { const x = p[0] - LEN / 2 + 0.2, y = p[1]; return up ? [y, -x] : [x, y] }

export const FLAT_MOORING: [number, number, number][] = [[1.7, 0, 0.8], [-1.9, 0.55, 0.72], [1.0, 1.15, 0.62], [-2.6, 1.6, 0.54], [2.6, 1.85, 0.5], [-0.6, 2.05, 0.45], [4.4, 1.0, 0.62], [-4.6, 1.0, 0.62], [4.7, 2.1, 0.46]]

const rnd = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
export { rnd }
export interface Clump { id: string; x: number; y: number; fade: number; cells: P2[] }
export const CELL = 0.115
export function clumps(list: Thought[], max: number): Clump[] {
  const out: Clump[] = []
  list.slice(0, max).forEach((t, i) => {
    const age = Math.min(1, Math.max(0, t.age)), y = -0.9 - age * 5.9 + (rnd(i) - 0.5) * 0.3
    let x = 0, far = -1
    for (let k = 0; k < 14; k++) { const q = -3.35 + rnd(i * 17 + k * 3.7) * 3.5, d = Math.min(9, ...out.map((o) => Math.hypot(o.x - q, (o.y - y) * 0.9))); if (d > far) { far = d; x = q } }
    const n = [4, 6, 9][(t.weight ?? 1) - 1], set = new Set(['0,0']); let c = [0, 0]
    for (let k = 0; set.size < n && k < 60; k++) { const a = rnd(i * 31 + k) > 0.5 ? 1 : 0, q = [...c]; q[a] += rnd(i * 57 + k) > 0.5 ? 1 : -1; if (Math.abs(q[a]) <= 2) { c = q; set.add(c.join()) } }
    out.push({ id: t.id, x, y, fade: 1 - age * 0.45, cells: [...set].map((s) => s.split(',').map(Number) as P2) })
  })
  return out
}

export interface Anchor { id: string; x: number; y: number }
/** Предмети й місця підписів у пікселях. */
export function flatShapes(s: Station, d: SeaData, W: number, H: number): { shapes: Shape<Hit>[]; anchors: Anchor[] } {
  const stern = isStern(s, d, W, H), f = frameOf(stern ? 'stern' : s, W, H), px = (x: number, y: number): [number, number] => [(x - f.x) * f.k, (f.y - y) * f.k]
  const shapes: Shape<Hit>[] = [], anchors: Anchor[] = []
  if (s === 'yard' && d.goal && !d.goal.launched) {
    const p = planHull(d.goal)
    for (const q of p.sections) { const x = (q.x0 + q.x1) / 2
      if (stern) {
        const at = (v: number, z: 1 | -1) => { const [a, b] = sternPoint(side(p.kind, x, v, z)); return px(a, b) }, a = at(0.8, 1)
        shapes.push({ hit: { kind: 'section', id: q.id }, pts: [at(1, 1), at(0, 1), at(0, -1), at(1, -1)] }); anchors.push({ id: q.id, x: a[0], y: a[1] })
        continue
      }
      const h = slice(p.kind, x); shapes.push({ hit: { kind: 'section', id: q.id }, pts: [px(x, h.gy), px(x, h.keel)] }); const a = px(x, h.gy + 0.3); anchors.push({ id: q.id, x: a[0], y: a[1] }) }
  }
  if (s === 'bone' && d.stuck) {
    const up = isBoneUp(W, H)
    ribs(Math.min(8, Math.max(3, d.stuck.causes.length))).forEach((r, i) => {
      const c = d.stuck!.causes[i]
      if (!c) return
      const at = (p: P2) => { const q = bonePoint(p, up); return px(q[0], q[1]) }
      shapes.push({ hit: { kind: 'cause', id: c.id }, pts: [...[...r.up].reverse(), ...r.down].map(at) })
      const a = at(r.up[6]); anchors.push({ id: c.id, x: a[0], y: a[1] })
    })
  }
  if (s === 'harbour') (d.harbour ?? []).slice(-FLAT_MOORING.length).reverse().forEach((g, i) => {
    const [x, y, k] = FLAT_MOORING[i], [a, b] = ends(g.kind ?? 'shalanda')
    shapes.push({ hit: { kind: 'boat', id: g.id }, pts: [px(x + a * k * 0.8, y + 0.15), px(x + b * k * 0.8, y + 0.15)] })
    const q = px(x + 0.22 * k, y + 2.72 * k); anchors.push({ id: g.id, x: q[0], y: q[1] })
  })
  if (s === 'deep') for (const c of clumps(d.thoughts ?? [], 28)) shapes.push({ hit: { kind: 'thought', id: c.id }, pts: [px(c.x, c.y)] })
  return { shapes, anchors }
}
