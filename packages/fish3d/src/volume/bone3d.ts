// Об'ємна кістка для екрана «кістка в горлі»: голова є справою, ребра є причинами.
import * as THREE from 'three'
import type { Stuck } from '../types.ts'
import type { Palette } from '../theme.ts'
import { LEN, TAIL, ribs, spine, tangent, type P2, type Rib } from '../bone.ts'
import { MARKS } from './models.ts'
import { Builder, model, type V3 } from './geo.ts'
import type { Shade } from './shade.ts'
import { easeInOut, easeOut } from './boat.ts'

const V = 17
const v3 = (p: P2, z = 0): V3 => [p[0], p[1], z]

export class Bone {
  readonly group = new THREE.Group()
  readonly fish = new THREE.Group()
  layout: Rib[]
  private mats: THREE.ShaderMaterial[] = []
  private ribs: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; pull: number; dim: number }[] = []
  private jaw: THREE.Mesh
  private swim = { value: new THREE.Vector4(0, 0, 2.2, 0) }
  private gape = 0
  private wave = 0
  selected = -1

  constructor(private shade: Shade, pal: Palette, public stuck: Stuck) {
    const solid = this.mat()
    const n = Math.min(8, Math.max(3, stuck.causes.length))
    this.layout = ribs(n)
    const b = new Builder()
    for (let i = 0; i < V; i++) this.vertebra(b, (i + 0.5) / V)
    // хвіст і промені спинного плавця: знак тварини, а не дані
    const end = spine(1)
    for (const t of TAIL) {
      const c = Math.cos(t.angle), s = Math.sin(t.angle), at = (r: number, w: number, z: number): V3 => [end[0] - 0.04 + c * r - s * w, end[1] + s * r + c * w, z]
      const w = t.width, L = t.length
      const o: [number, number][] = [[0, -0.016], [L * 0.5, -w * 0.6], [L * 0.94, -w], [L * 1.04, w * 0.1], [L * 0.9, w], [L * 0.45, w * 0.55], [0, 0.016]]
      for (let i = 1; i < o.length - 1; i++) { const q = [o[0], o[i], o[i + 1]] as const; b.tri(at(...q[0], 0.018), at(...q[1], 0.03), at(...q[2], 0.03), 'bone', 0.95); b.tri(at(...q[2], -0.03), at(...q[1], -0.03), at(...q[0], -0.018), 'bone', 0.95) }
      for (let i = 0; i < o.length; i++) { const p = o[i], r = o[(i + 1) % o.length]; b.quad(at(...p, -0.024), at(...r, -0.024), at(...r, 0.024), at(...p, 0.024), 'bone', 0.7) }
    }
    for (let i = 0; i < 7; i++) {
      const t = 0.80 + i * 0.026, p = spine(t)
      for (const s of [1, -1]) b.tube([[p[0], p[1] + s * 0.03, 0], [p[0] + 0.10, p[1] + s * (0.20 - i * 0.017), 0]], [0.014, 0.004], 4, 'bone', () => 0.85)
    }
    this.fish.add(new THREE.Mesh(b.build(pal), solid), new THREE.Mesh(model('skull', pal), solid))
    this.jaw = new THREE.Mesh(model('jaw', pal), solid)
    this.jaw.position.set(...(MARKS.skull.jaw as unknown as V3))
    this.fish.add(this.jaw)
    this.layout.forEach((r, i) => {
      const m = this.mat(), g = new Builder(), real = i < stuck.causes.length
      const w = real ? 1 : 0.5
      const R = [0.05, 0.044, 0.04, 0.034, 0.027, 0.018, 0.005].map((x) => x * w)
      g.tube(r.up.map((p) => v3(p)), R, 5, 'bone', (u) => Math.min(1, 0.45 + u * 1.7), 0.8)
      // грудні ребра парні й охоплюють порожнину тіла, хвостові одинарні
      const cage = r.t < 0.58 ? [1, -1] : [0]
      for (const s of cage) g.tube(r.down.map((p, k) => v3(p, s * 0.27 * Math.sin((k / 6) * Math.PI * 0.86) * (1 - r.t * 0.6))), R.map((x) => x * (s ? 0.88 : 1)), 5, 'bone', (u) => Math.min(1, 0.4 + u * 1.6), 0.8)
      const mesh = new THREE.Mesh(g.build(pal), m)
      this.ribs.push({ mesh, mat: m, pull: stuck.pulled === stuck.causes[i]?.id && real ? 1 : 0, dim: 1 })
      this.fish.add(mesh)
    })
    this.fish.position.x = -LEN / 2 + 0.2
    this.group.add(this.fish)
    this.pose()
  }

  private mat() { const m = this.shade.solid({ swim: this.swim }); this.mats.push(m); return m }

  private vertebra(b: Builder, t: number) {
    const c = spine(t), d = tangent(t), h = (LEN / V) * 0.44, r = 0.082 * (1 - 0.6 * t)
    const at = (k: number): V3 => [c[0] + d[0] * h * k, c[1] + d[1] * h * k, 0]
    b.tube([at(-1), at(-0.72), at(-0.3), at(0.3), at(0.72), at(1)], [r * 0.9, r * 1.05, r * 0.62, r * 0.62, r * 1.05, r * 0.9], 6, 'bone', (u) => (Math.abs(u - 0.5) > 0.25 ? 1 : 0.55))
    b.tube([[c[0], c[1] + r * 0.5, 0], [c[0] + 0.045, c[1] + r * 1.7, 0]], [0.018, 0.005], 4, 'bone', () => 0.8)
  }

  index(id: string | null | undefined) { return this.stuck.causes.findIndex((c) => c.id === id) }

  set(stuck: Stuck, selected: string | null, still: boolean) {
    const before = this.stuck.pulled
    this.stuck = stuck
    this.selected = this.index(selected)
    this.ribs.forEach((r, i) => {
      const gone = stuck.causes[i] !== undefined && stuck.pulled === stuck.causes[i].id
      if (still) { r.pull = gone ? 1 : 0; r.dim = this.dimOf(i) } else if (!gone) r.pull = 0
    })
    if (!still && stuck.pulled && stuck.pulled !== before) { this.gape = 1; this.wave = 1 }
    this.pose()
    return true
  }
  private dimOf(i: number) { return this.selected < 0 || this.selected === i ? 1 : 0.42 }

  private pose() {
    this.ribs.forEach((r, i) => {
      const e = easeInOut(r.pull), L = this.layout[i]
      r.mesh.position.set(0.25 * e, e * 2.6, e * 1.1)
      r.mesh.rotation.z = -0.5 * e
      r.mesh.visible = r.pull < 1
      r.mat.uniforms.uMul.value.set(r.dim, r.dim, r.dim, this.selected === i ? 0.10 : 0)
      void L
    })
    this.jaw.rotation.z = 0.04 + 0.34 * Math.sin(Math.min(1, this.gape) * Math.PI) + (this.stuck.pulled ? 0 : 0.16)
  }

  update(dt: number): boolean {
    let busy = false
    this.ribs.forEach((r, i) => {
      const gone = this.stuck.causes[i] !== undefined && this.stuck.pulled === this.stuck.causes[i].id
      if (gone && r.pull < 1) { r.pull = Math.min(1, r.pull + dt / 0.8); busy = true }
      const d = this.dimOf(i)
      if (Math.abs(r.dim - d) > 0.004) { r.dim += (d - r.dim) * (1 - Math.exp(-dt * 12)); busy = true } else r.dim = d
    })
    if (this.gape > 0) { this.gape = Math.max(0, this.gape - dt / 0.9); busy = true }
    if (this.wave > 0) { // полегшення: одна хвиля від голови до хвоста
      this.wave = Math.max(0, this.wave - dt / 1.7); busy = true
      this.swim.value.y += dt * 9
      this.swim.value.x = 0.24 * Math.sin(Math.PI * easeOut(1 - this.wave))
    }
    if (busy) this.pose()
    return busy
  }

  dispose() {
    this.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose())
    this.mats.forEach((m) => m.dispose())
    this.group.removeFromParent()
  }
}
