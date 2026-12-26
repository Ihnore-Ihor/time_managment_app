// Плаский вигляд світу в SVG. Працює без WebGL, без руху й без завантаження 3D.
import { memo, type ReactNode } from 'react'
import { shownLoad, type Goal, type SeaData, type Station } from '../types.ts'
import type { Palette } from '../theme.ts'
import { HEAD2D, SIGN_EYE, SIGN_POLYS, TAIL, ribs, spine, wedge, type P2 } from '../bone.ts'
import { ends, planHull, side, slice, type HullPlan, type PlankSlot } from '../hull.ts'
import { CELL, FLAT_MOORING, bonePoint, clumps, frameOf, isBoneUp, isStern, rnd, sternPoint } from './layout.ts'

const n = (x: number) => +x.toFixed(3)
const d = (p: readonly (readonly number[])[]) => 'M' + p.map(([x, y]) => `${n(x)} ${n(-y)}`).join('L') + 'Z'
const Poly = ({ p, f, o, c }: { p: readonly (readonly number[])[]; f: string; o?: number; c?: string }) => <path d={d(p)} fill={f} opacity={o} className={c} />
const Line = ({ p, s, w, o }: { p: P2[]; s: string; w: number; o?: number }) => <polyline points={p.map(([x, y]) => `${n(x)},${n(-y)}`).join(' ')} fill="none" stroke={s} strokeWidth={w} opacity={o} />
const Box = ({ x, y, w, h, f, o }: { x: number; y: number; w: number; h: number; f: string; o?: number }) => <rect x={n(x)} y={n(-y - h)} width={n(Math.max(0, w))} height={n(Math.max(0, h))} fill={f} opacity={o} />
const octagon = (x: number, y: number, r: number): P2[] => Array.from({ length: 8 }, (_, i) => [x + r * Math.cos((i + 0.5) * Math.PI / 4), y + r * Math.sin((i + 0.5) * Math.PI / 4)])
/** Світло без розмиття: кілька восьмикутників один в одному. */
const Glow = ({ x, y, r, c }: { x: number; y: number; r: number; c: string }) => <g>{[1, 0.68, 0.42, 0.22].map((k, i) => <Poly key={k} p={octagon(x, y, r * k)} f={c} o={[0.07, 0.10, 0.16, 0.3][i]} />)}</g>
const Lamp = ({ x, y, m, k = 1 }: { x: number; y: number; m: Palette['mats']; k?: number }) => <g>
  <Poly p={[[x - 0.05 * k, y - 0.09 * k], [x + 0.05 * k, y - 0.09 * k], [x + 0.06 * k, y + 0.07 * k], [x - 0.06 * k, y + 0.07 * k]]} f={m.lamp} />
  <Poly p={[[x - 0.085 * k, y + 0.07 * k], [x + 0.085 * k, y + 0.07 * k], [x + 0.02 * k, y + 0.16 * k], [x - 0.02 * k, y + 0.16 * k]]} f={m.iron} />
  <Box x={x - 0.08 * k} y={y - 0.13 * k} w={0.16 * k} h={0.04 * k} f={m.iron} /></g>

function ridge(seed: number, x0: number, x1: number, base: number, h: number): P2[] {
  const out: P2[] = [[x0, base]], N = 15
  for (let i = 0; i <= N; i++) out.push([x0 + ((x1 - x0) * i) / N, base + h * (0.35 + 0.65 * Math.abs(Math.sin(i * 0.9 + seed)) * (0.6 + 0.4 * rnd(i + seed * 13)))])
  return [...out, [x1, base]]
}

/** Небо, місяць, стіни фіорду. horizon є висотою обрію. */
function Sky({ f, p, horizon }: { f: ReturnType<typeof frameOf>; p: Palette; horizon: number }) {
  const top = f.y, H = Math.max(0.01, top - horizon), x1 = f.x + f.w, mx = f.x + f.w * 0.2, my = horizon + H * 0.8, r = Math.min(0.3, H * 0.09)
  return <g>
    <Box x={f.x} y={horizon} w={f.w} h={H} f={p.skyTop} />
    {[0.75, 0.5, 0.3, 0.14].map((k, i) => <Poly key={k} p={[[f.x, horizon], [x1, horizon], [x1, horizon + H * k * 1.04], [f.x + f.w * 0.6, horizon + H * k * 0.93], [f.x + f.w * 0.28, horizon + H * k * 1.05], [f.x, horizon + H * k * 0.96]]} f={i < 3 ? p.skyLow : p.fog} o={[0.28, 0.4, 0.6, 0.7][i]} />)}
    {p.night > 0 && Array.from({ length: 16 }, (_, i) => { const x = f.x + rnd(i) * f.w, y = horizon + H * (0.45 + 0.52 * rnd(i + 40)), s = 0.012 + 0.012 * rnd(i + 9); return <Poly key={i} p={[[x - s, y], [x, y + s], [x + s, y], [x, y - s]]} f={p.moon} o={0.7} /> })}
    <Poly p={octagon(mx, my, r * 1.7)} f={p.moon} o={0.08} /><Poly p={octagon(mx, my, r)} f={p.moon} /><Poly p={octagon(mx + r * 0.55, my + r * 0.35, r * 0.82)} f={p.skyTop} o={0.92} />
    <Poly p={ridge(1.3, f.x - 1, x1 + 1, horizon, Math.min(2.6, H * 0.55))} f={p.fog} o={0.55} />
    <Poly p={ridge(4.1, f.x - 1, x1 + 1, horizon, Math.min(1.5, H * 0.3))} f={p.mats.rock} o={0.75} />
  </g>
}

/** Товща води сходинками, промені місяця, дно. */
function Depth({ f, p, top = 0 }: { f: ReturnType<typeof frameOf>; p: Palette; top?: number }) {
  const low = f.y - f.h, x1 = f.x + f.w
  return <g>
    <Box x={f.x} y={low} w={f.w} h={top - low} f={p.deep} />
    {[0.7, 1.7, 2.9, 4.4].map((k, i) => <Box key={k} x={f.x} y={top - k} w={f.w} h={k} f={p.shallow} o={[0.5, 0.36, 0.3, 0.22][i]} />)}
    {[-3.6, -1.7, 0.9, 3.1].map((x, i) => <Poly key={x} p={[[x, top], [x + 0.7 + (i % 2) * 0.35, top], [x + 2.6 + (i % 2) * 0.35, top - 5.6], [x + 1.9, top - 5.6]]} f={p.moon} o={0.055} />)}
    <Poly p={[[f.x, -7.1], [-5.2, -7.0], [-4.2, -7.5], [-2.5, -7.55], [-0.8, -7.25], [0.8, -7.5], [2.2, -6.9], [3.6, -7.2], [x1, -6.8], [x1, Math.min(low, -8)], [f.x, Math.min(low, -8)]]} f={p.mats.rockDark} />
    {[-4.4, -3.9, 0.9, 1.4, 2.0].map((x, i) => <Poly key={x} p={wedge([[x, -7.4], [x + 0.08, -6.9 + 0.1 * i], [x - 0.06, -6.5 + 0.1 * i], [x + 0.05, -6.1 + 0.12 * i]], 0.06, 0.008)} f={p.mats.weed} />)}
  </g>
}

const strip = (h: HullPlan, a: number, b: number, v0: number, v1: number): P2[] => {
  const at = (x: number, v: number): P2 => { const q = slice(h.kind, x); return [x, q.cy + (q.gy - q.cy) * v] }, N = 3
  return [...Array.from({ length: N + 1 }, (_, i) => at(a + ((b - a) * i) / N, v0)), ...Array.from({ length: N + 1 }, (_, i) => at(b + ((a - b) * i) / N, v1))]
}

function PlankFlat({ h, s, m }: { h: HullPlan; s: PlankSlot; m: Palette['mats'] }) {
  const st = s.plank.state
  if (st === 'idea') return <g className="sea-idea">{Array.from({ length: 9 }, (_, i) => {
    const x = s.x0 + ((i + 0.5 + (rnd(s.seed * 99 + i) - 0.5) * 0.7) / 9) * (s.x1 - s.x0), v = s.v0 + (s.v1 - s.v0) * (0.15 + 0.7 * rnd(s.seed * 77 + i)), q = slice(h.kind, x), z = 0.05 + 0.03 * rnd(s.seed * 55 + i)
    const g = 0.03, y = q.cy + (q.gy - q.cy) * v
    return <Box key={i} x={Math.round((x - z / 2) / g) * g} y={Math.round((y - z / 2) / g) * g} w={z} h={z} f={m.idea} />
  })}</g>
  if (st === 'plan') { const q = strip(h, s.x0 + 0.05, s.x1 - 0.05, s.v0 + (s.v1 - s.v0) * 0.16, s.v1 - (s.v1 - s.v0) * 0.16); return <path d={d(q)} fill={m.paper} fillOpacity={0.55} stroke={m.paper} strokeWidth={0.014} strokeDasharray="0.06 0.035" /> }
  const dv = (s.v1 - s.v0) / s.strips
  return <g className="sea-plank">{Array.from({ length: s.strips }, (_, k) => {
    const a = s.v0 + dv * k, b = a + dv, light = (Math.sin(s.seed * 9301.7 + (k + 3) * 49.297) * 43758.5453) % 1
    return <g key={k}><Poly p={strip(h, s.x0 + 0.01, s.x1 - 0.01, a + 0.015, b)} f={Math.abs(light) > 0.45 ? m.woodLight : m.wood} /><Poly p={strip(h, s.x0 + 0.01, s.x1 - 0.01, a + 0.015, a + dv * 0.34)} f={m.woodDark} o={0.55} /></g>
  })}</g>
}

/** Знак на вітрилі. */
const Mark = ({ x, y, w, f }: { x: number; y: number; w: number; f: string }) => {
  const at = (q: P2): P2 => [x + (q[0] / 96 - 0.5) * w, y - (q[1] / 96 - 0.25) * w], ring = (p: P2[]) => d(p.map(at))
  return <path fillRule="evenodd" fill={f} d={SIGN_POLYS.map((b, i) => ring(b) + (i ? '' : ring(SIGN_EYE))).join('')} />
}

export function BoatFlat({ goal, p, selected, sail }: { goal: Goal; p: Palette; selected?: string | null; sail?: 'open' | 'furled' | null }) {
  const h = planHull(goal), m = p.mats, [a, z] = ends(h.kind), xs = Array.from({ length: 15 }, (_, i) => a + ((z - a) * i) / 14)
  const under: P2[] = [...xs.map((x): P2 => [x, slice(h.kind, x).keel - 0.06]), ...[...xs].reverse().map((x): P2 => [x, slice(h.kind, x).cy + 0.01])]
  const far: P2[] = [...xs.map((x): P2 => [x, slice(h.kind, x).gy - 0.02]), ...[...xs].reverse().map((x): P2 => [x, slice(h.kind, x).cy])]
  const q = slice(h.kind, z), r = slice(h.kind, a)
  return <g>
    {sail && <g><Poly p={wedge([[0.25, 0], [0.22, 2.75]], 0.05, 0.028)} f={m.woodLight} />
      {sail === 'open' ? <g className="sea-sail"><Poly p={[[-0.95, 2.42], [1.45, 2.42], [1.58, 1.6], [1.5, 0.72], [0.25, 0.62], [-1.0, 0.72], [-0.82, 1.6]]} f={m.cloth} /><Poly p={[[1.45, 2.42], [1.58, 1.6], [1.5, 0.72], [1.15, 0.69], [1.2, 1.6], [1.1, 2.42]]} f={m.rope} o={0.35} /><Mark x={0.3} y={1.55} w={1.75} f={m.cat} /><Box x={-1.0} y={2.4} w={2.5} h={0.06} f={m.wood} /></g>
        : <g><Poly p={wedge([[1.3, 1.15], [0.25, 1.9], [-1.1, 2.68]], 0.025, 0.018)} f={m.wood} /><Poly p={wedge([[1.0, 1.28], [0.35, 1.76], [-0.35, 2.13], [-0.9, 2.45]], 0.09, 0.05)} f={m.cloth} /></g>}</g>}
    <Poly p={far} f={m.woodDark} o={goal.launched ? 1 : 0.35} />
    <Poly p={under} f={m.woodDark} />
    <Poly p={wedge([[z - 0.42, slice(h.kind, z - 0.42).keel - 0.05], [z - 0.02, q.keel - 0.03], [z + 0.09, q.gy + 0.17]], 0.07, 0.045)} f={m.wood} />
    {h.kind === 'chaika' ? <Poly p={wedge([[a + 0.42, slice(h.kind, a + 0.42).keel - 0.05], [a + 0.02, r.keel - 0.03], [a - 0.09, r.gy + 0.17]], 0.07, 0.045)} f={m.wood} /> : <Poly p={[[a - 0.05, r.gy + 0.04], [a + 0.05, r.gy + 0.04], [a + 0.06, r.keel], [a - 0.02, r.cy]]} f={m.wood} />}
    {h.frames.map((x, i) => { const s = slice(h.kind, x), main = h.sections.some((o) => Math.abs(o.x0 - x) < 1e-6) || x === h.x1; return <Poly key={i} p={[[x - (main ? 0.036 : 0.024), s.keel], [x + (main ? 0.036 : 0.024), s.keel], [x + (main ? 0.036 : 0.024), s.gy + (main ? 0.1 : 0.04)], [x - (main ? 0.036 : 0.024), s.gy + (main ? 0.1 : 0.04)]]} f={main ? m.woodLight : m.wood} /> })}
    {h.sections.map((s) => <g key={s.id} data-section={s.id} className="sea-section" opacity={selected && selected !== s.id ? 0.42 : 1}>
      {s.planks.map((k) => <PlankFlat key={k.id + k.plank.state} h={h} s={k} m={m} />)}
      {s.done && <Poly c="sea-plank" p={[...[0, 0.5, 1].map((t): P2 => { const x = s.x0 + (s.x1 - s.x0) * t; return [x, slice(h.kind, x).gy] }), ...[1, 0.5, 0].map((t): P2 => { const x = s.x0 + (s.x1 - s.x0) * t; return [x, slice(h.kind, x).gy + 0.075] })]} f={m[['paint', 'rust', 'clay', 'moss'][[...goal.id].reduce((q, c) => (q * 31 + c.charCodeAt(0)) >>> 0, 7) % 4]]} />}
    </g>)}
  </g>
}

/** Човен на стапелі очима того, хто стоїть за кормою. Далеке малюється першим. */
function SternFlat({ goal, p, f, selected }: { goal: Goal; p: Palette; f: ReturnType<typeof frameOf>; selected?: string | null }) {
  const h = planHull(goal), m = p.mats, k = h.kind, low = f.y - f.h, x1 = f.x + f.w, P = (x: number, y: number, z: number) => sternPoint([x, y, z]), [a] = ends(k), base = -0.86
  const inner = (x0: number, xe: number, v0: number, v1: number, z: 1 | -1): P2[] => [[x0, v0], [(x0 + xe) / 2, v0], [xe, v0], [xe, v1], [(x0 + xe) / 2, v1], [x0, v1]].map(([x, v]) => sternPoint(side(k, x, v, z)))
  const floor = (x0: number, xe: number): P2[] => { const u = slice(k, x0), w = slice(k, xe); return [P(x0, u.cy, -u.cw), P(x0, u.keel, 0), P(x0, u.cy, u.cw), P(xe, w.cy, w.cw), P(xe, w.keel, 0), P(xe, w.cy, -w.cw)] }
  const post = (x: number, z: 1 | -1, w: number, top: number): P2[] => { const [bx, by, bz] = side(k, x, 0, z), [tx, ty, tz] = side(k, x, 1, z), o = z * top * 0.3; return [P(bx, by, bz - w), P(bx, by, bz + w), P(tx, ty + top, tz + o + w), P(tx, ty + top, tz + o - w)] }
  const bow = slice(k, h.x1 + 0.3), tip = ends(k)[1], q = slice(k, a + 0.02), rim = m[['paint', 'rust', 'clay', 'moss'][[...goal.id].reduce((o, c) => (o * 31 + c.charCodeAt(0)) >>> 0, 7) % 4]]
  const L = P(2.45, 1.75, -1.0), lampX = Math.max(f.x + 0.2, L[0])
  return <g>
    <Box x={f.x} y={low} w={f.w} h={f.h} f={p.shallow} />{[0.2, 0.42, 0.62].map((t) => <Box key={t} x={f.x} y={f.y - f.h * (0.5 - t * 0.6)} w={f.w} h={f.h * (0.5 - t * 0.6)} f={p.skyLow} o={0.35} />)}
    {[2.1, 1.75, 1.3].map((y, i) => <Box key={y} x={-1.1 + i * 0.7} y={y} w={1.1 + i * 0.3} h={0.02} f={p.moon} o={0.22} />)}
    <Poly p={[[f.x, low], [f.x, 0.5], [-1.5, 0.32], [-0.9, 0.62], [0.2, 0.5], [1.1, 0.7], [1.7, 0.4], [x1, 0.55], [x1, low]]} f={m.rockDark} />
    <Poly p={[[f.x, low], [f.x, -0.2], [-1.3, -0.5], [-0.7, -0.35], [0.9, -0.55], [1.5, -0.25], [x1, -0.45], [x1, low]]} f={m.rock} o={0.6} />
    {[-3.4, -2.95, -2.5, -2.05, -1.6].map((x) => <Poly key={x} p={[P(x, base - 0.05, -0.95), P(x, base - 0.05, 0.95), P(x + 0.17, base - 0.05, 0.95), P(x + 0.17, base - 0.05, -0.95)]} f={m.wood} />)}
    {[-0.42, 0.42].map((z) => <Poly key={z} p={[P(-3.7, base + 0.06, z - 0.07), P(-3.7, base + 0.06, z + 0.07), P(0, base + 0.06, z + 0.07), P(0, base + 0.06, z - 0.07)]} f={m.woodLight} />)}
    <Glow x={lampX} y={L[1]} r={1.5} c={p.lamp} /><Poly p={[[lampX - 0.36, L[1] - 1.7], [lampX - 0.29, L[1] - 1.7], [lampX - 0.31, L[1] + 0.26], [lampX - 0.36, L[1] + 0.26]]} f={m.woodDark} /><Box x={lampX - 0.36} y={L[1] + 0.2} w={0.44} h={0.05} f={m.woodDark} /><Lamp x={lampX} y={L[1]} m={m} k={1.15} />
    <g className="sea-hull">
      <Poly p={[P(tip - 0.35, bow.keel - 0.1, -0.05), P(tip - 0.35, bow.keel - 0.1, 0.05), P(tip + 0.08, slice(k, tip).gy + 0.2, 0.045), P(tip + 0.08, slice(k, tip).gy + 0.2, -0.045)]} f={m.woodLight} />
      <Poly p={floor(h.x1, tip - 0.05)} f={m.woodDark} />
      {[...h.sections].reverse().map((s) => <g key={s.id} data-section={s.id} className="sea-section" opacity={selected && selected !== s.id ? 0.42 : 1}>
        <Poly p={floor(s.x0, s.x1)} f={m.woodDark} /><Poly p={floor(s.x1 - 0.04, s.x1)} f={m.wood} />
        {([-1, 1] as const).map((z) => <g key={z}>
          {s.planks.map((o) => {
            const st = o.plank.state, dv = (o.v1 - o.v0) / o.strips
            if (st === 'idea') return <g key={o.id + st} className="sea-idea">{Array.from({ length: 5 }, (_, i) => { const x = o.x0 + ((i + 0.5 + (rnd(o.seed * 99 + i) - 0.5) * 0.7) / 5) * (o.x1 - o.x0), c = sternPoint(side(k, x, o.v0 + (o.v1 - o.v0) * (0.15 + 0.7 * rnd(o.seed * 77 + i)), z)), w = 0.06 + 0.03 * rnd(o.seed * 55 + i); return <Box key={i} x={c[0] - w / 2} y={c[1] - w / 2} w={w} h={w} f={m.idea} /> })}</g>
            if (st === 'plan') return <path key={o.id + st} d={d(inner(o.x0 + 0.04, o.x1 - 0.04, o.v0 + dv * 0.1, o.v1 - dv * 0.1, z))} fill={m.paper} fillOpacity={0.6} stroke={m.paper} strokeWidth={0.014} strokeDasharray="0.06 0.035" />
            return <g key={o.id + st} className="sea-plank">{Array.from({ length: o.strips }, (_, i) => <g key={i}><Poly p={inner(o.x0, o.x1, o.v0 + dv * i, o.v0 + dv * (i + 1), z)} f={Math.abs((Math.sin(o.seed * 9301.7 + (i + 3) * 49.297) * 43758.5453) % 1) > 0.45 ? m.woodLight : m.wood} /><Poly p={inner(o.x0, o.x1, o.v0 + dv * i, o.v0 + dv * (i + 0.16), z)} f={m.woodDark} /></g>)}</g>
          })}
          {h.frames.filter((x) => x > s.x0 - 1e-6 && x < s.x1 - 1e-6).map((x) => { const main = Math.abs(x - s.x0) < 1e-6; return <Poly key={x} p={post(x, z, main ? 0.034 : 0.022, main ? 0.12 : 0.05)} f={main ? m.woodLight : m.wood} /> })}
          {s.done && <Poly c="sea-plank" p={[side(k, s.x0, 1, z), side(k, (s.x0 + s.x1) / 2, 1, z), side(k, s.x1, 1, z), side(k, s.x1, 1.05, z, 0.07), side(k, (s.x0 + s.x1) / 2, 1.05, z, 0.07), side(k, s.x0, 1.05, z, 0.07)].map(sternPoint)} f={rim} />}
        </g>)}
      </g>)}
      {k !== 'chaika' && <g><Poly p={[P(a, q.gy, -q.gw), P(a, q.cy, -q.cw), P(a, q.keel, 0), P(a, q.cy, q.cw), P(a, q.gy, q.gw)]} f={m.wood} />{[0.28, 0.55, 0.8].map((v) => { const w = q.cw + (q.gw - q.cw) * v, y = q.cy + (q.gy - q.cy) * v; return <Poly key={v} p={[P(a, y, -w), P(a, y, w), P(a, y - 0.03, w), P(a, y - 0.03, -w)]} f={m.woodDark} /> })}<Poly p={[P(a, q.gy + 0.07, -q.gw - 0.05), P(a, q.gy + 0.07, q.gw + 0.05), P(a, q.gy - 0.04, q.gw + 0.05), P(a, q.gy - 0.04, -q.gw - 0.05)]} f={m.woodLight} /></g>}
    </g>
  </g>
}

function PierFlat({ m, x = 0 }: { m: Palette['mats']; x?: number }) {
  const D = 0.62, X = (v: number) => x + v, roof = D + 0.95
  return <g>
    {[0.05, 1.2, 2.35, 3.5, 4.5].map((v) => <g key={v}><Box x={X(v) - 0.065} y={-4.6} w={0.13} h={4.4} f={m.moss} o={0.7} /><Box x={X(v) - 0.065} y={-0.25} w={0.13} h={D + (v < 1 || v === 2.35 ? 0.5 : 0.2)} f={m.woodDark} /></g>)}
    <Line p={[[X(0.1), D - 0.1], [X(1.15), -0.3]]} s={m.woodDark} w={0.05} /><Line p={[[X(2.4), -0.3], [X(3.45), D - 0.1]]} s={m.woodDark} w={0.05} />
    {[0.52, 0.72].map((v) => <Box key={v} x={X(v)} y={-0.9} w={0.03} h={1.6} f={m.woodLight} />)}{Array.from({ length: 8 }, (_, i) => <Box key={i} x={X(0.52)} y={-0.8 + i * 0.19} w={0.22} h={0.03} f={m.woodLight} />)}
    <Box x={X(2.075)} y={D} w={1.75} h={0.97} f={m.woodDark} />{Array.from({ length: 13 }, (_, i) => <Box key={i} x={X(2.085 + i * 0.134)} y={D} w={0.12} h={0.95} f={i % 3 ? m.wood : m.woodLight} o={i % 3 ? 1 : 0.7} />)}
    <Box x={X(2.36)} y={D + 0.33} w={0.42} h={0.38} f={m.lamp} /><Box x={X(2.555)} y={D + 0.33} w={0.03} h={0.38} f={m.woodDark} /><Box x={X(2.36)} y={D + 0.5} w={0.42} h={0.03} f={m.woodDark} />
    <Box x={X(2.2)} y={D + 0.31} w={0.13} h={0.42} f={m.paint} /><Box x={X(2.81)} y={D + 0.31} w={0.13} h={0.42} f={m.paint} /><Box x={X(3.19)} y={D} w={0.36} h={0.76} f={m.paint} /><Box x={X(3.45)} y={D + 0.36} w={0.04} h={0.04} f={m.iron} />
    <Box x={X(3.45)} y={roof} w={0.1} h={0.95} f={m.iron} />
    {[0, 1, 2, 3].map((i) => <Poly key={i} p={[[X(1.93 + i * 0.03), roof - 0.1 + i * 0.17], ...Array.from({ length: 9 }, (_, k): P2 => [X(2.05 + i * 0.03 + k * 0.215 - i * k * 0.006), roof - (k % 2 ? 0.14 : 0.08) + i * 0.17]), [X(3.97 - i * 0.03), roof - 0.1 + i * 0.17], [X(3.9 - i * 0.03), roof + 0.12 + i * 0.17], [X(2.0 + i * 0.03), roof + 0.12 + i * 0.17]]} f={i % 2 ? m.thatch : m.rope} />)}
    {Array.from({ length: 6 }, (_, i) => <Poly key={i} p={[[X(2.15 + i * 0.145), roof - 0.16], [X(2.18 + i * 0.145), roof - 0.24], [X(2.16 + i * 0.145), roof - 0.31], [X(2.18 + i * 0.145), roof - 0.36], [X(2.12 + i * 0.145), roof - 0.36], [X(2.14 + i * 0.145), roof - 0.31], [X(2.12 + i * 0.145), roof - 0.24]]} f={i % 2 ? m.white : m.rope} />)}
    {[0.78, 1.28, 1.78].map((v) => <Box key={v} x={X(v)} y={D} w={0.035} h={0.86} f={m.woodLight} />)}{[0, 1, 2, 3].map((i) => <Line key={i} p={[[X(0.79), D + 0.8 - i * 0.18], [X(1.03), D + 0.73 - i * 0.18], [X(1.29), D + 0.8 - i * 0.18], [X(1.54), D + 0.73 - i * 0.18], [X(1.8), D + 0.8 - i * 0.18]]} s={m.rope} w={0.012} />)}
    <Box x={X(0.31)} y={D} w={0.06} h={1.38} f={m.woodDark} /><Box x={X(-0.1)} y={D + 1.3} w={0.55} h={0.05} f={m.woodDark} />
    <Box x={X(-0.1)} y={D - 0.02} w={4.75} h={0.06} f={m.woodLight} /><Box x={X(-0.1)} y={D - 0.13} w={4.75} h={0.11} f={m.wood} />
    <Poly p={[[X(0.9), D + 0.04], [X(1.07), D + 0.04], [X(1.05), D + 0.17], [X(1.035), D + 0.24], [X(1.045), D + 0.34], [X(1.02), D + 0.29], [X(0.975), D + 0.29], [X(0.95), D + 0.34], [X(0.955), D + 0.23], [X(0.93), D + 0.17]]} f={m.cat} />
    {[4.05, 4.3].map((v, i) => <g key={v}><Box x={X(v)} y={D + 0.04} w={0.24 - i * 0.03} h={0.36 - i * 0.05} f={m.wood} /><Box x={X(v)} y={D + 0.12} w={0.24 - i * 0.03} h={0.03} f={m.iron} /></g>)}
    <Lamp x={X(-0.06)} y={1.72} m={m} />
  </g>
}

function BoneFlat({ d: s, p, up, selected }: { d: NonNullable<SeaData['stuck']>; p: Palette; up: boolean; selected?: string | null }) {
  const at = (q: P2) => bonePoint(q, up), m = p.mats, R = ribs(Math.min(8, Math.max(3, s.causes.length))), M = (q: P2[]) => q.map(at), end = spine(1)
  return <g>
    {TAIL.map((t, i) => <Poly key={i} p={M([[0, -0.016], [t.length * 0.5, -t.width * 0.6], [t.length * 0.94, -t.width], [t.length * 1.04, t.width * 0.1], [t.length * 0.9, t.width], [0, 0.016]].map(([x, y]): P2 => [end[0] - 0.04 + Math.cos(t.angle) * x - Math.sin(t.angle) * y, end[1] + Math.sin(t.angle) * x + Math.cos(t.angle) * y]))} f={m.bone} />)}
    {R.map((r, i) => {
      const c = s.causes[i], gone = c && s.pulled === c.id, dim = selected && c?.id !== selected ? 0.4 : 1
      return <g key={i} data-cause={c?.id} opacity={gone ? 0 : c ? dim : 0.35} className="sea-rib"><Poly p={M(wedge(r.up, 0.045, 0.006))} f={m.bone} /><Poly p={M(wedge(r.down, 0.045, 0.006))} f={m.bone} /><Poly p={M(wedge(r.up.map(([x, y]): P2 => [x + 0.02, y]), 0.02, 0.003))} f={p.shallow} o={0.35} /></g>
    })}
    {Array.from({ length: 17 }, (_, i) => { const t = (i + 0.5) / 17, c = spine(t), h = 0.058, r = 0.08 * (1 - 0.6 * t); return <g key={i}><Poly p={M([[c[0] - h, c[1] - r], [c[0] - h * 0.4, c[1] - r * 0.62], [c[0] + h * 0.4, c[1] - r * 0.62], [c[0] + h, c[1] - r], [c[0] + h, c[1] + r], [c[0] + h * 0.4, c[1] + r * 0.62], [c[0] - h * 0.4, c[1] + r * 0.62], [c[0] - h, c[1] + r]])} f={m.bone} /></g> })}
    <Poly p={M(HEAD2D.jaw)} f={m.bone} />
    {Array.from({ length: 6 }, (_, i) => <Poly key={i} p={M([[-0.95 + i * 0.075, -0.09], [-0.915 + i * 0.075, -0.09], [-0.93 + i * 0.075, -0.16 - 0.02 * (i % 2)]])} f={m.bone} />)}
    <Poly p={M(HEAD2D.skull)} f={m.bone} />
    <Poly p={M([[-0.99, -0.07], [-0.84, -0.03], [-0.58, -0.045], [-0.4, -0.06], [-0.27, -0.19], [-0.22, -0.33], [-0.35, -0.235], [-0.44, -0.165], [-0.56, -0.13], [-0.7, -0.105], [-0.84, -0.1], [-0.965, -0.125]])} f={p.shallow} o={0.35} />
    <Poly p={M(HEAD2D.gill)} f={m.bone} /><path d={d(M(HEAD2D.gill))} fill="none" stroke={p.shallow} strokeWidth={0.022} opacity={0.6} />
    <Poly p={M(HEAD2D.eye)} f={p.deep} /><Poly p={M(HEAD2D.eye.map(([x, y]): P2 => [-0.47 + (x + 0.47) * 0.6, 0.08 + (y - 0.08) * 0.6]))} f={m.lamp} />
  </g>
}

export interface FlatProps { data: SeaData; station: Station; selected?: string | null; palette: Palette; width: number; height: number
  /** Вільна від підписів частина; типово все полотно. */
  inner?: { x: number; y: number; w: number; h: number } }

export const FlatSea = memo(function FlatSea({ data, station, selected, palette: p, width: FW, height: FH, inner }: FlatProps) {
  const q0 = inner ?? { x: 0, y: 0, w: FW, h: FH }, W = q0.w, H = q0.h, stern = isStern(station, data, W, H), g0 = frameOf(stern ? 'stern' : station, W, H)
  const f = { k: g0.k, x: g0.x - q0.x / g0.k, y: g0.y + q0.y / g0.k, w: FW / g0.k, h: FH / g0.k }, m = p.mats, low = f.y - f.h
  let body: ReactNode = null
  if (stern) body = <SternFlat goal={data.goal!} p={p} f={f} selected={selected} />
  else if (station === 'yard') {
    const on = !!data.goal?.launched
    body = <g>
      <Sky f={f} p={p} horizon={-0.1} />
      <Poly p={[[f.x, low], [f.x, on ? -1.1 : -0.62], [-2.9, -0.66], [-1.2, -0.74], [1.4, -0.85], [2.9, -1.05], [3.6, -1.5], [f.x + f.w, -1.7], [f.x + f.w, low]]} f={m.rockDark} />
      {!on && <g>{[-3.3, -2.7, 3.0].map((x, i) => <g key={x}><Box x={x - 0.04} y={-0.8} w={0.08} h={0.7} f={m.woodDark} />{[0, 1, 2, 3].map((k) => <Poly key={k} p={[[x - 0.55 + k * 0.1, -0.35 + k * 0.38 + i * 0.1], [x + 0.55 - k * 0.1, -0.35 + k * 0.38 + i * 0.1], [x, 0.35 + k * 0.38 + i * 0.1]]} f={k % 2 ? m.moss : m.weed} />)}</g>)}
        <Line p={[[-2.75, -0.7], [-1.95, 3.2]]} s={m.wood} w={0.09} /><Line p={[[-1.35, -0.72], [-2.0, 3.25]]} s={m.wood} w={0.09} /><Line p={[[-1.98, 3.1], [-1.55, 1.9]]} s={m.rope} w={0.016} /><Poly p={[[-2.2, 1.86], [-0.95, 1.9], [-0.95, 1.95], [-2.2, 1.92]]} f={m.woodLight} />
        <Box x={-2.6} y={-0.84} w={5.6} h={0.12} f={m.wood} />{[-1.7, -0.8, 0.1, 1.0, 1.8].map((x) => <Box key={x} x={x - 0.09} y={-0.74} w={0.18} h={0.26} f={m.woodDark} />)}</g>}
      <g className="sea-hull" style={{ transform: on ? 'translate(0px, 0.55px)' : undefined }}>{data.goal && <BoatFlat goal={data.goal} p={p} selected={selected} sail={on ? 'open' : null} />}</g>
      {on && <g><Poly p={[[f.x, low], [f.x, -0.78], [-2.2, -0.74], [-1.1, -0.8], [0.4, -0.73], [1.6, -0.79], [2.8, -0.74], [f.x + f.w, -0.78], [f.x + f.w, low]]} f={p.shallow} />{[0.25, 0.6, 1.0].map((k, i) => <Box key={k} x={-2 + i * 0.5} y={-0.85 - k} w={2.8 - i * 0.7} h={0.03} f={p.moon} o={0.25} />)}</g>}
      <Box x={2.92} y={-1.05} w={0.07} h={2.55} f={m.woodDark} /><Box x={2.45} y={1.42} w={0.55} h={0.05} f={m.woodDark} /><Glow x={2.5} y={1.22} r={1.6} c={p.lamp} /><Lamp x={2.5} y={1.22} m={m} k={1.3} />
    </g>
  } else if (station === 'harbour') {
    const list = (data.harbour ?? []).slice(-FLAT_MOORING.length).reverse().map((g, i) => ({ g, i }))
    body = <g>
      <Sky f={f} p={p} horizon={2.5} /><Box x={f.x} y={low} w={f.w} h={2.5 - low} f={p.shallow} />
      {[2.1, 1.6, 0.9, 0.1, -0.9].map((y, i) => <Box key={y} x={f.x} y={low} w={f.w} h={y - low} f={p.deep} o={0.13 + i * 0.02} />)}
      <g transform={`translate(${n(f.x + f.w * 0.16)} -2.45) scale(.55)`}><Poly p={[[-1.6, 0], [-1.1, 0.42], [0.3, 0.6], [1.2, 0.3], [1.7, 0]]} f={m.rock} />{[0, 1, 2, 3, 4].map((k) => <Poly key={k} p={[[-0.2 + k * 0.02, 0.5 + k * 0.42], [0.5 - k * 0.02, 0.5 + k * 0.42], [0.48 - k * 0.02, 0.92 + k * 0.42], [-0.18 + k * 0.02, 0.92 + k * 0.42]]} f={k % 2 ? m.rust : m.white} />)}<Glow x={0.15} y={2.78} r={1.1} c={p.lamp} /><Box x={0.0} y={2.62} w={0.3} h={0.32} f={m.lamp} /><Poly p={[[-0.12, 2.94], [0.42, 2.94], [0.15, 3.25]]} f={m.rust} /></g>
      {[...list].sort((a, b) => FLAT_MOORING[b.i][1] - FLAT_MOORING[a.i][1]).map(({ g, i }) => { const [x, y, k] = FLAT_MOORING[i]; return <g key={g.id} data-boat={g.id} transform={`translate(${x} ${-y}) scale(${k})`} opacity={selected && selected !== g.id ? 0.45 : 1}><BoatFlat goal={g} p={p} sail="furled" /><Poly p={[[-2.6, -0.1], [-1.4, -0.16], [0, -0.1], [1.5, -0.17], [2.7, -0.1], [2.4, -0.62], [-2.3, -0.62]]} f={p.shallow} o={0.96} /><Box x={-2.4} y={-0.13} w={4.7} h={0.035} f={p.moon} o={0.35} /></g> })}
    </g>
  } else if (station === 'bone') {
    body = <g><Box x={f.x} y={low} w={f.w} h={f.h} f={p.deep} />{[0.25, 0.5, 0.75].map((k) => <Box key={k} x={f.x} y={f.y - f.h * k} w={f.w} h={f.h * k} f={p.shallow} o={0.2} />)}
      <Poly p={[[f.x + f.w * 0.1, f.y], [f.x + f.w * 0.3, f.y], [f.x + f.w * 0.62, low], [f.x + f.w * 0.42, low]]} f={p.moon} o={0.05} />
      {isBoneUp(W, H) ? <Glow x={-0.55} y={1.05} r={1.5} c={p.lamp} /> : <Glow x={-1.0} y={0.85} r={1.5} c={p.lamp} />}
      {data.stuck && <BoneFlat d={data.stuck} p={p} up={isBoneUp(W, H)} selected={selected} />}
      {isBoneUp(W, H) ? <Lamp x={-0.72} y={1.2} m={m} /> : <Lamp x={-1.05} y={0.85} m={m} />}</g>
  } else {
    const load = shownLoad(data), y = 0.2 - 0.285 * load, crates = Math.min(9, Math.ceil(load * 9))
    body = <g>
      <Sky f={f} p={p} horizon={0.02} /><Depth f={f} p={p} />
      {station === 'pier' && <Glow x={0.54} y={1.72} r={2.3} c={p.lamp} />}
      <PierFlat m={m} x={0.6} />
      <g transform={`translate(-2 ${n(-y)}) scale(.8)`}>
        <BoatFlat goal={WORK} p={p} sail="furled" />
        {Array.from({ length: crates }, (_, i) => <g key={i}><Box x={-0.95 + (i % 4) * 0.34} y={0.28 + Math.floor(i / 4) * 0.2} w={0.31} h={0.19} f={i % 2 ? m.woodLight : m.wood} /><Box x={-0.95 + (i % 4) * 0.34} y={0.36 + Math.floor(i / 4) * 0.2} w={0.31} h={0.025} f={m.woodDark} /></g>)}
        <circle cx={0} cy={-0.106} r={0.075} fill="none" stroke={m.white} strokeWidth={0.024} /><Box x={-0.16} y={0.094} w={0.32} h={0.024} f={m.white} />
        <Line p={[[1.6, 0.5], [2.2, 1.25], [2.78, 1.58]]} s={m.wood} w={0.05} /><Lamp x={2.76} y={1.25} m={m} k={1.2} />
      </g>
      <Box x={f.x} y={low} w={f.w} h={-low} f={p.shallow} o={0.34} /><Box x={f.x} y={-0.02} w={f.w} h={0.035} f={p.moon} o={0.55} />
      {clumps(data.thoughts ?? [], 28).map((c) => <g key={c.id} data-thought={c.id} opacity={(selected && selected !== c.id ? 0.35 : 1) * c.fade}>{c.cells.map(([x, k]) => <Box key={x + ',' + k} x={c.x + x * CELL} y={c.y + k * CELL} w={CELL * 0.93} h={CELL * 0.93} f={m.idea} />)}</g>)}
    </g>
  }
  return <svg className="sea-flat" width={FW} height={FH} viewBox={`${n(f.x)} ${n(-f.y)} ${n(f.w)} ${n(f.h)}`} aria-hidden="true" focusable="false">{body}</svg>
})

const WORK: Goal = { id: 'work', name: '', kind: 'shalanda', launched: true, sections: [0, 1, 2].map((i) => ({ id: `w${i}`, name: '', planks: [0, 1, 2].map((k) => ({ id: `w${i}${k}`, state: 'done' as const })) })) }
