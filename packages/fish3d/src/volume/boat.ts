// Човен-ціль. Кіль і шпангоути є одразу, решту дають справи: розсип кубиків (думка),
// бліда смужка (план), справжня дошка (зроблено).
import * as THREE from 'three'
import type { Goal, PlankState } from '../types.ts'
import type { Palette } from '../theme.ts'
import { planHull, side, slice, ends, type HullPlan, type PlankSlot } from '../hull.ts'
import { SIGN_EYE, SIGN_POLYS } from '../bone.ts'
import { Builder, type V3 } from './geo.ts'
import type { Shade } from './shade.ts'

const CUBES = 9 // на один борт
const rnd = (seed: number, i: number) => { const x = Math.sin(seed * 9301.7 + i * 49.297) * 43758.5453; return x - Math.floor(x) }
export const easeOut = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3
export const easeInOut = (t: number) => { t = Math.min(1, Math.max(0, t)); return t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2 }

/** Смуга обшивки між двома висотами борту, з обох боків човна. */
function strake(b: Builder, p: HullPlan, x0: number, x1: number, v0: number, v1: number, out: number, thick: number, mat: (s: number) => string) {
  const N = 4
  for (const s of [1, -1] as const) {
    const m = mat(s), P = (x: number, v: number, o: number) => side(p.kind, x, v, s, o)
    const q = (a: V3, c: V3, d: V3, e: V3, ao: number | [number, number, number, number]) => (s > 0 ? b.quad(a, c, d, e, m, ao) : b.quad(e, d, c, a, m, typeof ao === 'number' ? ao : [ao[3], ao[2], ao[1], ao[0]]))
    for (let i = 0; i < N; i++) {
      const a = x0 + ((x1 - x0) * i) / N, c = x0 + ((x1 - x0) * (i + 1)) / N
      q(P(a, v0, out + thick), P(c, v0, out + thick), P(c, v1, out + thick * 0.55), P(a, v1, out + thick * 0.55), [0.74, 0.74, 1, 1])
      q(P(a, v1, out), P(c, v1, out), P(c, v0, out), P(a, v0, out), 0.86)
      q(P(a, v1, out + thick * 0.55), P(c, v1, out + thick * 0.55), P(c, v1, out), P(a, v1, out), 1)
      q(P(a, v0, out), P(c, v0, out), P(c, v0, out + thick), P(a, v0, out + thick), 0.5)
    }
    q(P(x0, v0, out), P(x0, v0, out + thick), P(x0, v1, out + thick * 0.55), P(x0, v1, out), 0.8)
    q(P(x1, v1, out), P(x1, v1, out + thick * 0.55), P(x1, v0, out + thick), P(x1, v0, out), 0.8)
  }
}

export function plankGeometry(b: Builder, p: HullPlan, s: PlankSlot, state: 'plan' | 'done') {
  const gx = 0.012, dv = (s.v1 - s.v0) / s.strips
  if (state === 'plan') return strake(b, p, s.x0 + 0.05, s.x1 - 0.05, s.v0 + (s.v1 - s.v0) * 0.14, s.v1 - (s.v1 - s.v0) * 0.14, 0.03, 0.004, () => 'paper')
  for (let k = 0; k < s.strips; k++) {
    const m = rnd(s.seed, k + 3) > 0.45 ? 'woodLight' : 'wood'
    strake(b, p, s.x0 + gx, s.x1 - gx, s.v0 + dv * k + 0.012, s.v0 + dv * (k + 1) - 0.004, 0.022, 0.042, () => m)
  }
}

/** Те, що є в човні від першої хвилини: кіль, днище, штевні, шпангоути. */
export function skeleton(b: Builder, p: HullPlan) {
  const [a, z] = ends(p.kind), N = 14
  for (let i = 0; i < N; i++) {
    const x0 = a + ((z - a) * i) / N, x1 = a + ((z - a) * (i + 1)) / N, q = slice(p.kind, x0), r = slice(p.kind, x1)
    for (const s of [1, -1]) { // днище
      const A: V3 = [x0, q.keel, 0], B: V3 = [x1, r.keel, 0], C: V3 = [x1, r.cy, s * r.cw], D: V3 = [x0, q.cy, s * q.cw]
      if (s > 0) { b.quad(A, D, C, B, 'woodDark', 0.7); b.quad(B, C, D, A, 'woodDark', [0.6, 0.6, 0.6, 0.6]) } else { b.quad(A, B, C, D, 'woodDark', 0.7); b.quad(D, C, B, A, 'woodDark', 0.6) }
    }
    b.beam([x0, q.keel - 0.03, 0], [x1, r.keel - 0.03, 0], 0.075, 0.11, 'woodDark', [0, 1, 0], 0.85)
  }
  const stem = (x: number, dir: number) => {
    const q = slice(p.kind, x), up = slice(p.kind, x - dir * 0.42)
    b.beam([x - dir * 0.42, up.keel - 0.05, 0], [x + dir * 0.02, q.keel, 0], 0.085, 0.12, 'wood', [0, 1, 0], 0.9)
    b.beam([x + dir * 0.01, q.keel - 0.05, 0], [x + dir * 0.09, q.gy + 0.17, 0], 0.08, 0.12, 'wood', [dir, 0, 0], 0.95)
  }
  stem(z, 1)
  if (p.kind === 'chaika') stem(a, -1)
  else { // транець
    const q = slice(p.kind, a)
    b.quad([a, q.gy, -q.gw], [a, q.cy, -q.cw], [a, q.cy, q.cw], [a, q.gy, q.gw], 'wood', 0.9)
    b.quad([a + 0.05, q.gy, q.gw], [a + 0.05, q.cy, q.cw], [a + 0.05, q.cy, -q.cw], [a + 0.05, q.gy, -q.gw], 'wood', 0.7)
    b.quad([a, q.cy, -q.cw], [a, q.keel, 0], [a, q.keel, 0], [a, q.cy, q.cw], 'woodDark', 0.7)
    b.beam([a - 0.01, q.gy, -q.gw], [a - 0.01, q.gy, q.gw], 0.08, 0.07, 'wood')
  }
  for (const x of p.frames) {
    const main = p.sections.some((s) => Math.abs(s.x0 - x) < 1e-6) || x === p.x1, q = slice(p.kind, x), w = main ? 0.072 : 0.05
    for (const s of [1, -1]) {
      const c: V3 = [x, q.cy, s * q.cw], g: V3 = [x, q.gy + (main ? 0.10 : 0.045), s * q.gw]
      b.beam([x, q.keel + 0.04, 0], c, w, w, 'wood', [1, 0, 0], 0.72)
      b.beam(c, g, w, w * 1.15, main ? 'woodLight' : 'wood', [1, 0, 0], 0.95)
    }
  }
}

/** Настил над водою: без нього в човні, що пливе, видно море. */
function deck(b: Builder, p: HullPlan) {
  const y = 0.1, N = 24, a = p.x0 - 0.02, w = (x: number) => { const q = slice(p.kind, x), v = (y - q.cy) / (q.gy - q.cy); return Math.max(0.01, v < 0 ? q.cw * 0.9 : q.cw + (q.gw - q.cw) * v) }
  for (let i = 0; i < N; i++) {
    const x0 = a + ((p.x1 + 0.3 - a) * i) / N, x1 = a + ((p.x1 + 0.3 - a) * (i + 1)) / N, d = 0.004 * (i % 3)
    b.quad([x0, y + d, w(x0)], [x1, y + d, w(x1)], [x1, y + d, -w(x1)], [x0, y + d, -w(x0)], i % 3 ? 'wood' : 'woodDark', 0.78 + 0.1 * rnd(0.3, i))
  }
}

/** Фарба планширу: у кожної цілі своя, стала для її id. */
const trim = (g: Goal) => { let h = 7; for (const c of g.id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return ['paint', 'rust', 'clay', 'moss'][h % 4] }

/** Планшир відсіку: з'являється, коли в ньому не лишилось незробленого. */
function cap(b: Builder, p: HullPlan, i: number, mat: string) {
  const s = p.sections[i], N = 4
  for (const q of [1, -1] as const) for (let k = 0; k < N; k++) {
    const A = side(p.kind, s.x0 + ((s.x1 - s.x0) * k) / N, 1, q, 0.015), B = side(p.kind, s.x0 + ((s.x1 - s.x0) * (k + 1)) / N, 1, q, 0.015)
    b.beam([A[0], A[1] + 0.03, A[2]], [B[0], B[1] + 0.03, B[2]], 0.13, 0.05, mat)
  }
  const mid = (s.x0 + s.x1) / 2, m = slice(p.kind, mid)
  b.beam([mid, m.gy - 0.12, -m.gw + 0.02], [mid, m.gy - 0.12, m.gw - 0.02], 0.16, 0.035, 'woodLight')
}

interface Live { slot: PlankSlot; state: PlankState; mesh: THREE.Mesh | null; t: number; from: PlankState | null; delay: number }

export class GoalBoat {
  readonly group = new THREE.Group()
  readonly hull = new THREE.Group()
  readonly rig = new THREE.Group()
  plan: HullPlan
  private live = new Map<string, Live>()
  private caps: THREE.Mesh[] = []
  private capT: number[] = []
  private ideas: THREE.InstancedMesh | null = null
  private chips: { p: THREE.Vector3; v: THREE.Vector3; r: number; t: number }[] = []
  private chipMesh: THREE.InstancedMesh
  private sail: THREE.Group | null = null
  private floor: THREE.Mesh | null = null
  private solid: THREE.ShaderMaterial
  private double: THREE.ShaderMaterial
  private ghost: THREE.ShaderMaterial
  private paper: THREE.ShaderMaterial
  private key = ''
  kick = 0
  onBeat: (b: 'plank' | 'section', id: string) => void = () => {}

  constructor(shade: Shade, private pal: Palette, public goal: Goal) {
    this.solid = shade.solid()
    this.double = shade.solid({ double: true })
    this.ghost = shade.solid({ move: 'idea' }) // думка ще плаває, папір і дерево стоять
    this.ghost.uniforms.uMul.value.set(1, 1, 1, 0.22) // думка трохи світиться сама
    this.paper = shade.solid()
    this.paper.uniforms.uMul.value.set(1.05, 1.05, 1.05, 0.13) // план має читатись і в тіні
    this.chipMesh = new THREE.InstancedMesh(this.cube('woodLight'), this.solid, 18)
    this.chipMesh.count = 0; this.chipMesh.frustumCulled = false
    this.group.add(this.hull)
    this.hull.add(this.rig, this.chipMesh)
    this.rig.visible = false
    this.plan = planHull(goal)
    this.rebuild()
  }

  private cube(mat: string) {
    const b = new Builder()
    b.beam([-0.5, 0, 0], [0.5, 0, 0], 1, 1, mat)
    return b.build(this.pal)
  }
  private mesh(b: Builder, m = this.solid) {
    const o = new THREE.Mesh(b.build(this.pal), m)
    this.hull.add(o)
    return o
  }
  private drop(o: THREE.Mesh | THREE.InstancedMesh | null) {
    if (!o) return
    o.removeFromParent(); o.geometry.dispose()
    if (o instanceof THREE.InstancedMesh) o.dispose()
  }
  private base: THREE.Mesh | null = null

  private rebuild() {
    this.drop(this.base); this.caps.forEach((c) => this.drop(c)); this.live.forEach((l) => this.drop(l.mesh)); this.drop(this.ideas)
    this.live.clear(); this.caps = []; this.capT = []
    this.key = this.plan.kind + this.goal.sections.map((s) => s.id + ':' + s.planks.map((p) => p.id + (p.weight ?? 1)).join()).join('|')
    const b = new Builder()
    skeleton(b, this.plan)
    this.base = this.mesh(b)
    for (const s of this.plan.sections) {
      for (const slot of s.planks) { const l: Live = { slot, state: slot.plank.state, mesh: null, t: 1, from: null, delay: 0 }; this.live.set(slot.id, l); this.skin(l) }
      const c = new Builder(); cap(c, this.plan, s.index, trim(this.goal))
      const m = this.mesh(c); m.visible = s.done; this.caps.push(m); this.capT.push(1)
    }
    this.ideas = new THREE.InstancedMesh(this.cube('idea'), this.ghost, Math.max(1, this.live.size * CUBES * 2))
    this.ideas.frustumCulled = false
    this.hull.add(this.ideas)
    this.scatter()
  }

  private skin(l: Live) {
    this.drop(l.mesh); l.mesh = null
    if (l.state === 'idea') return
    const b = new Builder(); plankGeometry(b, this.plan, l.slot, l.state)
    l.mesh = this.mesh(b, l.state === 'plan' ? this.paper : this.solid)
  }

  /** Кубики думок: стоять на місці майбутньої дошки, розсипані по сітці. */
  private scatter() {
    const o = this.ideas!, m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3()
    let n = 0
    const g = 0.075, snap = (x: number) => Math.round(x / g) * g
    for (const l of this.live.values()) {
      const k = l.state === 'idea' ? (l.from === null ? 1 : easeOut(l.t)) : l.from === 'idea' ? 1 - easeOut(l.t) : 0
      if (k <= 0) continue
      const s = l.slot
      for (const d of [1, -1] as const) for (let i = 0; i < CUBES; i++) {
        const u = (i + 0.5 + (rnd(s.seed, i) - 0.5) * 0.8) / CUBES, v = 0.3 + rnd(s.seed, i + 40) * 0.4, spread = 0.02 + rnd(s.seed, i + 80) ** 2 * 0.09
        const at = side(this.plan.kind, s.x0 + (s.x1 - s.x0) * u, s.v0 + (s.v1 - s.v0) * v, d, spread)
        const z = 0.045 + rnd(s.seed, i + 120) * 0.045
        m.compose(p.set(snap(at[0]), snap(at[1]) + (rnd(s.seed, i + 7) - 0.4) * 0.05, snap(at[2])), q, sc.setScalar(z * k))
        o.setMatrixAt(n++, m)
      }
    }
    o.count = n
    o.instanceMatrix.needsUpdate = true
  }

  /** Нові дані. Зміна стану дошки грає рух; still ставить усе на місце одразу. */
  set(goal: Goal, still = false) {
    this.goal = goal
    const plan = planHull(goal)
    const key = plan.kind + goal.sections.map((s) => s.id + ':' + s.planks.map((p) => p.id + (p.weight ?? 1)).join()).join('|')
    this.plan = plan
    if (key !== this.key) { this.rebuild(); return true }
    let n = 0, changed = false
    for (const s of plan.sections) for (const slot of s.planks) {
      const l = this.live.get(slot.id)!
      l.slot = slot
      if (l.state === slot.plank.state) continue
      changed = true
      l.from = still ? null : l.state
      l.state = slot.plank.state
      l.t = still ? 1 : 0
      l.delay = still ? 0 : n++ * 0.13
      this.skin(l)
      if (l.mesh && !still) l.mesh.visible = false
    }
    for (const s of plan.sections) if (still || !s.done) this.caps[s.index].visible = s.done
    if (changed) this.scatter()
    return changed
  }

  update(dt: number): boolean {
    let busy = false, cubes = false
    for (const l of this.live.values()) {
      if (l.from === null) continue
      busy = true
      if (l.delay > 0) { l.delay -= dt; continue }
      const was = l.t, land = l.state === 'done' && l.from !== 'done'
      l.t += dt / (land ? 0.34 : 0.24)
      if (l.from === 'idea' || l.state === 'idea') cubes = true
      const m = l.mesh
      if (m) {
        m.visible = true
        if (land) { // дошка спускається з крана, лягає, човен здригається
          const e = easeOut(l.t)
          m.position.set(0.25 * (1 - e), 1.25 * (1 - e), 0)
          m.rotation.z = 0.16 * (1 - e)
          if (was < 0.8 && l.t >= 0.8) { this.kick = 1; this.spray(l.slot); this.onBeat('plank', l.slot.id) }
        } else { const e = easeOut(l.t); m.position.y = 0.06 * (1 - e); m.scale.set(1, 0.92 + 0.08 * e, 1) }
      }
      if (l.t >= 1) {
        l.from = null; l.t = 1; m?.position.set(0, 0, 0); m?.rotation.set(0, 0, 0); m?.scale.setScalar(1)
        const s = this.plan.sections[l.slot.section]
        if (land && s.done && !this.caps[s.index].visible) { this.caps[s.index].visible = true; this.capT[s.index] = 0; this.onBeat('section', s.id) }
      }
    }
    if (cubes) this.scatter()
    this.capT.forEach((t, i) => {
      if (t >= 1) return
      busy = true
      this.capT[i] = Math.min(1, t + dt / 0.42)
      const e = this.capT[i], o = 1 + 1.7 * (e - 1) ** 3 + 0.7 * (e - 1) ** 2 // один перелет
      this.caps[i].position.y = 0.5 * (1 - o)
      if (e >= 1) this.kick = 1
    })
    if (this.chips.length) {
      busy = true
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler()
      this.chips = this.chips.filter((c) => (c.t += dt) < 0.75)
      this.chips.forEach((c, i) => {
        c.v.y -= 5.2 * dt; c.p.addScaledVector(c.v, dt)
        const s = 0.036 * (1 - c.t / 0.75)
        m.compose(c.p, q.setFromEuler(e.set(c.t * 9 + c.r, c.t * 7, c.r)), new THREE.Vector3(s * 1.8, s * 0.5, s))
        this.chipMesh.setMatrixAt(i, m)
      })
      this.chipMesh.count = this.chips.length
      this.chipMesh.instanceMatrix.needsUpdate = true
    }
    if (this.kick > 0.004) {
      busy = true
      this.kick *= Math.exp(-dt * 7)
      this.kickT += dt
      this.hull.rotation.x = Math.sin(this.kickT * 34) * 0.022 * this.kick
      this.hull.position.y = -Math.abs(Math.sin(this.kickT * 26)) * 0.02 * this.kick
    } else if (this.kick) { this.kick = 0; this.kickT = 0; this.hull.rotation.x = 0; this.hull.position.y = 0 }
    return busy
  }
  private kickT = 0

  private spray(s: PlankSlot) {
    for (let i = 0; i < 9; i++) {
      const d = i % 2 ? 1 : -1, at = side(this.plan.kind, s.x0 + (s.x1 - s.x0) * rnd(s.seed, i), (s.v0 + s.v1) / 2, d as 1 | -1, 0.07)
      this.chips.push({ p: new THREE.Vector3(...at), v: new THREE.Vector3((rnd(s.seed, i + 9) - 0.5) * 1.2, 0.8 + rnd(s.seed, i + 5), d * (0.5 + rnd(s.seed, i + 2))), r: i, t: 0 })
    }
    this.chips = this.chips.slice(-18)
  }

  /** Щогла з вітрилом; на вітрилі кістка. open від 0 (згорнуте) до 1. */
  setRig(on: boolean, open = 1, mark = true) {
    this.rig.visible = on
    if (this.floor) this.floor.visible = on
    if (!on) return
    if (!this.sail) {
      const b = new Builder(), H = 2.75, x = 0.25, y0 = slice(this.plan.kind, x).keel
      b.tube([[0, y0, 0], [0, H * 0.6, 0], [0.02, H, 0]], [0.055, 0.045, 0.028], 6, 'woodLight')
      b.tube([[0.07, H - 0.3, -1.12], [0.09, H - 0.26, 0], [0.07, H - 0.3, 1.12]], [0.022, 0.034, 0.022], 5, 'wood')
      const mast = new THREE.Mesh(b.build(this.pal), this.solid)
      this.sail = new THREE.Group(); this.sail.position.set(0.1, H - 0.32, 0)
      const w = (v: number) => 1.02 + 0.12 * v, L = 1.72, belly = (u: number, v: number) => 0.30 * Math.sin(Math.PI * (0.12 + v * 0.80)) * Math.cos(u * 1.25)
      const P = (u: number, v: number, o = 0): V3 => [belly(u, v) + o, -L * v - 0.05 * Math.abs(u) * v, -u * w(v)]
      const s = new Builder(), NX = 8, NY = 7
      for (let i = 0; i < NX; i++) for (let k = 0; k < NY; k++) {
        const u0 = (i / NX) * 2 - 1, u1 = ((i + 1) / NX) * 2 - 1, v0 = k / NY, v1 = (k + 1) / NY
        s.quad(P(u0, v0), P(u0, v1), P(u1, v1), P(u1, v0), 'cloth', i % 2 ? 1 : 0.93)
      }
      const cloth = new THREE.Mesh(s.build(this.pal), this.double)
      this.sail.add(cloth)
      if (mark) { // знак покладено на вітрило дрібними трикутниками, щоб ішов за вигином
        const e = new Builder(), map = (p: readonly [number, number] | number[], o: number): V3 => P(((p[0] - 48) / 48) * 0.84, 0.5 + ((p[1] - 24) / 24) * 0.27, o)
        for (const o of [0.02, -0.02]) for (const [i, poly] of SIGN_POLYS.entries()) {
          const v2 = (p: typeof poly) => p.map((q) => new THREE.Vector2(q[0], q[1]))
          const shape = THREE.ShapeUtils.triangulateShape(v2(poly), i ? [] : [v2(SIGN_EYE)])
          const all = i ? poly : [...poly, ...SIGN_EYE]
          for (const t of shape) split(t.map((i) => all[i]) as [number, number][], 2, (a) => e.tri(map(a[0], o), map(a[1], o), map(a[2], o), 'cat'))
        }
        this.sail.add(new THREE.Mesh(e.build(this.pal), this.double))
      }
      this.rig.add(mast, this.sail)
      const f = new Builder(); deck(f, this.plan)
      this.floor = new THREE.Mesh(f.build(this.pal), this.solid); this.hull.add(this.floor)
      this.rig.position.x = x
      this.rig.rotation.y = 0.32
    }
    this.sail.scale.set(0.35 + 0.65 * open, Math.max(0.07, open), 1)
  }

  dispose() {
    this.group.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); if (o instanceof THREE.InstancedMesh) o.dispose() })
    for (const m of [this.solid, this.double, this.ghost, this.paper]) m.dispose()
    this.group.removeFromParent()
  }
}

function split(t: [number, number][], n: number, out: (t: [number, number][]) => void) {
  if (!n) return out(t)
  const m = (a: number[], b: number[]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const [a, b, c] = t, ab = m(a, b), bc = m(b, c), ca = m(c, a)
  split([a, ab, ca], n - 1, out); split([ab, b, bc], n - 1, out); split([ca, bc, c], n - 1, out); split([ab, bc, ca], n - 1, out)
}

/** Готовий човен одним шматком: для гавані, де їх багато. */
export function finishedHull(goal: Goal, pal: Palette) {
  const p = planHull(goal), b = new Builder()
  skeleton(b, p); deck(b, p)
  for (const s of p.sections) { for (const q of s.planks) plankGeometry(b, p, q, 'done'); cap(b, p, s.index, trim(goal)) }
  return b.build(pal)
}
