// Одне море на всю програму: корабельня, причал, гавань, глибина й місце кістки.
// Клас не знає про React: йому дають дані, він каже, чи треба ще один кадр.
import * as THREE from 'three'
import { shownLoad, type Beat, type Goal, type Hit, type Look, type SeaData, type Station } from '../types.ts'
import type { Palette } from '../theme.ts'
import { BONE, FOV, NO_INSET, YARD, distance, isTall, nearest, viewOf, type Inset, type Shape, type View } from '../stations.ts'
import { HULLS, ends, side, slice } from '../hull.ts'
import { SEA, flame, hullOf, pulse, ride, type Hull } from '../tide.ts'
import { MARKS } from './models.ts'
import { Builder, model, type V3 } from './geo.ts'
import { Shade } from './shade.ts'
import { GoalBoat, easeInOut, easeOut, finishedHull } from './boat.ts'
import { Bone } from './bone3d.ts'

const rnd = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
const CALM = 3 // стільки секунд море ворушиться після дотику, далі завмирає, якщо йому не велено жити
const LAUNCH = 3.9
const MOORING: [number, number, number, number][] = [ // x, z, поворот, масштаб
  [-7.2, 0.4, 0.16, 0.74], [-10.9, -0.9, -0.12, 0.74], [-7.6, -3.2, 0.08, 0.74], [-11.6, -4.6, 0.2, 0.74], [-8.0, -6.9, -0.1, 0.74], [-14.6, -2.8, 0.1, 0.74], [-12.2, -8.4, 0.05, 0.74], [-15.8, -6.6, -0.2, 0.74], [-8.6, -10.6, 0.1, 0.74],
]
const MAST = { shalanda: 2.7, chaika: 2.9, barkas: 2.5 } as const
export const HARBOUR_MAX = MOORING.length
export const THOUGHTS_MAX = 28
const RIDES = Object.fromEntries((Object.keys(HULLS) as (keyof typeof HULLS)[]).map((k) => { const [a, b] = ends(k), q = slice(k, 0); return [k, hullOf(b - a, q.gw * 2)] })) as Record<keyof typeof HULLS, Hull>
const small = (h: Hull, k: number) => hullOf(h.length * k, h.beam * k)
const FLEET = Object.fromEntries(Object.entries(RIDES).map(([k, h]) => [k, small(h, 0.74)])) as typeof RIDES
/** Шаланда біля причалу прив'язана, тому корпус рахуємо за її власними розмірами. */
const WORK = hullOf(4.13, 1.26)
/** Зграя обходить причал по колу: спершу перед палями, назад за ними, у глибині. */
const SCHOOL = { n: 13, x: 0.9, y: -1.9, z: -2.7, rx: 5.1, rz: 1.75, pace: 0.05 }
const JELLIES: [number, number, number, number][] = [[-3.9, -1.7, -1.4, 0.95], [0.9, -2.9, -1.9, 0.8], [-0.6, -5.6, -2.4, 0.7], [-17.0, -3.4, -2.4, 0.8], [-4.6, -5.0, -3, 0.65], [2.9, -2.0, -3.4, 0.6]]
const PUFFS = 14
/** Скільки малювати: 0 нічого, 1 море живе само, 2 щось рухається від дотику. */
export type Pace = 0 | 1 | 2

export interface Pose { station: Station; selected: string | null }

export class World {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 220)
  readonly shade = new Shade()
  onBeat: (b: Beat, id?: string) => void = () => {}
  private solid: THREE.ShaderMaterial
  private double: THREE.ShaderMaterial
  private geos = new Map<string, THREE.BufferGeometry>()
  private water: THREE.Mesh
  private sky: THREE.Mesh
  private deepWall: THREE.Mesh
  private yard = new THREE.Group()
  private shores: THREE.Mesh
  private work = new THREE.Group() // робоча шаланда біля причалу
  private crates: THREE.Mesh[] = []
  private fleet: { goal: Goal; group: THREE.Group; ry: number; i: number }[] = []
  private boat: GoalBoat | null = null
  private bone: Bone | null = null
  private handLamp: THREE.Group
  private thoughts: THREE.InstancedMesh | null = null
  private thoughtAt: { id: string; p: THREE.Vector3; r: number }[] = []
  private jellies: THREE.Mesh[] = []
  private school!: THREE.InstancedMesh
  private smoke!: THREE.InstancedMesh
  private alive = false
  private tide = 0 // наскільки море прокинулось: рух наростає й стихає, а не вмикається
  private station: Station = 'yard'
  private selected: string | null = null
  private data: SeaData = {}
  private aspect = 1
  private height = 1
  private cam = { at: new THREE.Vector3(), turn: 0, tilt: 0, dist: 10, edge: 2.2, slice: true, dir: 1 }
  private goalCam = { at: new THREE.Vector3(), turn: 0, tilt: 0, dist: 10, edge: 2.2, slice: true, dir: 1 }
  private fly = 1
  private from = { at: new THREE.Vector3(), turn: 0, tilt: 0, dist: 10, edge: 2.2, slice: true, dir: 1 }
  private yaw = 0
  private yawTo = 0
  private yawV = 0
  private held = false
  private lively = CALM
  private launch = -1
  private launched = false
  private lampPulse = 0
  private dark = 1 // 0, коли день закрито й ліхтарі погасли
  private lampAt = [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()]
  private lampTo = [new THREE.Vector4(0, 2, 0, 2), new THREE.Vector4(0, 2, 0, 2), new THREE.Vector4(0, 2, 0, 2)]
  private lampOn = [0, 0, 0]
  private lampOnTo = [0, 0, 0]
  private glow = [1, 1, 1] // сяйво в повітрі; світло без видимого вогню його не має
  private glowTo = [1, 1, 1]
  private warm = new THREE.Color()
  private draft = 0
  private beats = new Set<string>()
  private still = false
  private veil = 0

  constructor(private pal: Palette, look: Look) {
    this.shade.apply(pal)
    this.solid = this.shade.solid()
    this.double = this.shade.solid({ double: true })
    this.setLook(look)
    this.warm.set(pal.lamp)
    const s = this.scene
    this.sky = new THREE.Mesh(new THREE.PlaneGeometry(420, 170), this.shade.sky()); this.sky.renderOrder = -2
    this.deepWall = new THREE.Mesh(new THREE.PlaneGeometry(130, 40), this.shade.deep()); this.deepWall.position.set(0, -20.05, -8)
    this.water = this.makeWater()
    s.add(this.sky, this.deepWall, this.water)
    this.put('pier', s, [0.6, 0, 0]); this.put('lighthouse', s, [-10.5, 0, -17], -0.15, 1.15)
    for (const [n, x, z, ry, k] of [['cliffA', -25, -26, 0.25, 1.5], ['cliffB', 21, -21, -0.2, 1.35], ['cliffA', 1, -44, 0, 1.7], ['cliffB', -44, -36, 0.4, 1.7], ['cliffB', -9, -52, 0, 1.4], ['cliffA', 27, 27, Math.PI + 0.3, 1.6], ['cliffB', -8, 31, Math.PI - 0.35, 1.5], ['cliffA', 6, 58, Math.PI, 1.9], ['cliffB', 34, 52, Math.PI, 1.8]] as const) this.put(n, s, [x, 0, z], ry, k, this.double)
    this.makeYard(); this.shores = this.put('shores', this.yard, [0, 0, 0])
    this.makeWork(); this.makeDeep()
    this.handLamp = new THREE.Group()
    this.handLamp.add(new THREE.Mesh(this.geo('lantern'), this.solid)); this.handLamp.visible = false
    s.add(this.handLamp)
    this.snap()
  }

  // ---------- складання ----------
  private geo(n: string) { let g = this.geos.get(n); if (!g) this.geos.set(n, (g = model(n, this.pal))); return g }
  private put(n: string, to: THREE.Object3D, p: V3, ry = 0, k = 1, m = this.solid) {
    const o = new THREE.Mesh(this.geo(n), m); o.position.set(...p); o.rotation.y = ry; o.scale.setScalar(k); to.add(o)
    return o
  }
  private many(n: string, at: [number, number, number, number, number, number?][], m = this.solid) {
    const o = new THREE.InstancedMesh(this.geo(n), m, at.length), d = new THREE.Object3D()
    at.forEach(([x, y, z, ry, k, rx], i) => { d.position.set(x, y, z); d.rotation.set(rx ?? 0, ry, 0); d.scale.setScalar(k); d.updateMatrix(); o.setMatrixAt(i, d.matrix) })
    o.computeBoundingSphere()
    this.scene.add(o)
    return o
  }
  private makeWater() {
    const g = new THREE.PlaneGeometry(1, 1, 84, 74); g.rotateX(-Math.PI / 2)
    const p = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) { // густо біля краю, рідко біля обрію
      const u = p.getX(i), v = 0.5 - p.getZ(i), j = v > 0.001 && v < 0.999
      p.setXYZ(i, u * (30 + v * 120) + (j ? (rnd(i) - 0.5) * 0.3 : 0), 0, -(v ** 2.3) * 80 + (j ? (rnd(i + 9999) - 0.5) * 0.12 : 0))
    }
    const m = new THREE.Mesh(g, this.shade.water()); m.frustumCulled = false
    return m
  }
  private makeYard() {
    const y = this.yard; y.position.set(YARD.x, YARD.y, YARD.z); y.rotation.y = -Math.PI / 2
    this.scene.add(y)
    this.put('shore', y, [0, 0, 0], 0, 1, this.double); this.put('yard', y, [0, 0, 0])
    const pines: [number, number, number, number, number][] = []
    for (let i = 0; i < 17; i++) { // за корабельнею, подалі від човна
      const a = rnd(i), r = rnd(i + 30), z = -5.2 - a * 3.6
      // Коридор до широкої камери лишаємо вільним, інакше ялина стає просто перед човном.
      const free = 10.2 - (z + 0.6) * 0.674 + 2.9
      const x = r < 0.35 ? 5.4 + r * 5.5 : free + (r - 0.35) * 5
      pines.push([x, 0.75 + a * 0.35, z, rnd(i + 60) * 6, 0.85 + rnd(i + 90) * 0.85])
    }
    pines.push([5.6, 0.7, -5.2, 1, 1.0], [16.8, 0.7, -3.6, 2, 1.35], [17.9, 0.7, -1.6, 3, 1.05])
    this.pines = { at: pines, mesh: this.many('pine', pines, this.shade.solid({ move: 'pine' })), off: '' }
  }
  private pines!: { at: [number, number, number, number, number][]; mesh: THREE.InstancedMesh; off: string }
  /** Ялини, що стали б між камерою й човном на воді, прибираємо, доки цей вигляд на екрані. */
  private clearView(cam: { x: number; z: number; tx: number; tz: number } | null) {
    const d = new THREE.Object3D(), dx = cam ? cam.tx - cam.x : 0, dz = cam ? cam.tz - cam.z : 0, L = Math.hypot(dx, dz) || 1, wide = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * Math.max(this.aspect, 1)
    const hide = this.pines.at.map(([x, , z]) => { if (!cam) return false; const far = ((x - cam.x) * dx + (z - cam.z) * dz) / L, off = Math.abs((x - cam.x) * dz - (z - cam.z) * dx) / L; return far > -2 && far < L && off < Math.max(0, far) * wide + 2 })
    const off = hide.map(Number).join('')
    if (off === this.pines.off) return
    this.pines.off = off
    this.pines.at.forEach(([x, y, z, ry, k], i) => { d.position.set(x, y, z); d.rotation.set(0, ry, 0); d.scale.setScalar(hide[i] ? 0 : k); d.updateMatrix(); this.pines.mesh.setMatrixAt(i, d.matrix) })
    this.pines.mesh.instanceMatrix.needsUpdate = true
  }
  private makeWork() {
    this.scene.add(this.work)
    this.work.add(new THREE.Mesh(this.geo('boat'), this.solid))
    const row: [string, number, number, number, number][] = [['crateL', -0.55, 0, -0.12, 0.05], ['crateM', -0.17, 0, -0.12, -0.05], ['crateS', 0.08, 0, -0.10, 0.1], ['crateM', 0.36, 0, -0.1, 0.04], ['crateL', -0.55, 0, 0.17, -0.04], ['crateS', -0.2, 0, 0.17, 0.02], ['crateL', 0.12, 0, 0.18, 0.05], ['crateM', -0.5, 0.18, -0.02, 0.12], ['crateS', -0.2, 0.18, 0.02, -0.1], ['crateL', 0.18, 0.18, 0.03, 0.06], ['crateS', -0.42, 0.36, 0.0, 0.2], ['crateM', 0.1, 0.36, 0.02, -0.1]]
    for (const [n, x, y, z, ry] of row) { const c = this.put(n, this.work, [x, 0.014 + y, z], ry); c.visible = false; this.crates.push(c) }
  }
  private makeDeep() {
    const s = this.scene
    this.many('rockA', [[-5.6, -8.0, -1.2, 0.3, 1.9], [2.6, -8.2, -0.8, 1.2, 1.6], [-1.5, -8.7, -2.2, 2.0, 2.2], [-17.6, -7.6, -1.5, 0.7, 1.4], [-12.2, -7.7, -1, 2, 1.3], [5.8, -7.9, -2, 1, 2.0]])
    this.many('rockB', [[-6.9, -7.4, -2.8, 0.8, 2.1], [4.2, -7.5, -3.2, 0.1, 2.3], [-18.4, -7.2, -3.0, 0.4, 1.9], [-11.6, -7.4, -3.2, 1.5, 1.8], [-9.3, -8, -4, 0.9, 2.4]])
    this.many('rockC', [[-3.6, -8.0, 0.4, 0.2, 1.2], [0.6, -8.0, 0.3, 1.9, 1.3], [-15.2, -7.75, 0.1, 0.5, 1.1], [-13.6, -7.8, -1.4, 0.5, 1.4], [-16.6, -7.8, -0.4, 2.5, 0.9]])
    this.many('weed', [[-4.7, -7.7, 0.4, 0.2, 1.25], [-4.2, -7.6, -0.4, 1.1, 0.9], [1.7, -7.6, 0.2, 2.2, 1.35], [2.2, -7.7, -0.3, 0.2, 1.0], [-1.0, -7.9, -0.9, 0.3, 1.1], [-16.9, -7.3, 0.2, 0.3, 1.2], [-13.1, -7.4, 0.1, 1.3, 1.15], [-12.7, -7.4, -0.8, 0.3, 1.5], [-17.4, -7.2, -1.0, 2.3, 1.5]], this.shade.solid({ double: true, move: 'weed' }))
    this.put('anchor', s, [0.2, -7.5, 0.1], 0.5, 1).rotation.z = 0.5
    for (const [x, y, z, rz] of [[-2.7, -7.3, 0.5, 1.2], [-2.3, -7.35, 0.1, 1.7], [-13.9, -7.3, 0.4, 1.4]]) this.put('amphora', s, [x, y, z], 0.4, 0.9).rotation.z = rz
    for (const [x, y, z, k] of JELLIES) { const j = this.put('jelly', s, [x, y, z], x, k); j.rotation.z = 0.2; this.jellies.push(j) }
    const fish = this.shade.solid({ move: 'fish' }); fish.uniforms.uMul.value.set(1.9, 2.1, 2.1, 0.13)
    this.school = this.many('minnow', Array.from({ length: SCHOOL.n }, () => [0, 0, 0, 0, 1]), fish); this.school.frustumCulled = false
    this.makeSmoke()
    this.put('buoy', s, [-3.5, 0, 1.5], 0.6)
  }

  /** Дим із димаря й пара над казаном: клубок росте, доки підіймається, хилиться за вітром і тане. */
  private makeSmoke() {
    const b = new Builder(), p = new THREE.IcosahedronGeometry(1, 0).attributes.position as THREE.BufferAttribute, at = (i: number): V3 => [p.getX(i), p.getY(i), p.getZ(i)]
    for (let i = 0; i < p.count; i += 3) b.tri(at(i), at(i + 1), at(i + 2), 'white', 0.9)
    const m = this.shade.solid({ move: 'smoke' }); m.uniforms.uMul.value.set(0.4, 0.42, 0.42, 0.13)
    this.smoke = new THREE.InstancedMesh(b.build(this.pal), m, PUFFS); this.smoke.frustumCulled = false
    this.scene.add(this.smoke)
  }

  // ---------- дані ----------
  /** Вигляд міняється в тумані посеред перельоту, а без перельоту одразу. */
  setLook(look: Look) { this.wantPixel = look === 'pixel'; if (!(this.fly < 0.5 && this.far)) this.turnLook(); this.poke() }
  private wantPixel = false
  private turnLook() { this.shade.u.uPixel.value = this.wantPixel ? 1 : 0 }
  /** Чи малюємо зараз пікселями: від цього залежить роздільність полотна. */
  get pixel() { return this.shade.u.uPixel.value > 0 }

  set(data: SeaData, pose: Pose, still: boolean) {
    const first = this.fly === 1 && this.lively === CALM && !this.data.goal && !this.boat
    this.still = still
    if (data !== this.data) {
      const goal = data.goal ?? null
      if (!goal || this.boat?.goal.id !== goal.id) { this.boat?.dispose(); this.boat = null; this.launch = -1; this.launched = !!goal?.launched }
      if (goal) {
        if (!this.boat) {
          this.boat = new GoalBoat(this.shade, this.pal, goal)
          this.boat.onBeat = (b, id) => { this.lampPulse = 1; this.onBeat(b, id) }
          this.scene.add(this.boat.group)
        } else this.boat.set(goal, still)
        if (goal.launched && !this.launched) { if (still) { this.launched = true; this.launch = -1 } else { this.launch = 0; this.beats.clear(); this.launched = true } }
        if (!goal.launched) { this.launched = false; this.launch = -1 }
        this.placeBoat()
      }
      if (data.harbour !== this.data.harbour) this.setFleet(data.harbour ?? [])
      if (data.thoughts !== this.data.thoughts) this.setThoughts(data.thoughts ?? [])
      if (data.stuck?.id !== this.data.stuck?.id || data.stuck?.causes.length !== this.data.stuck?.causes.length) {
        this.bone?.dispose(); this.bone = null
        if (data.stuck) { this.bone = new Bone(this.shade, this.pal, data.stuck); this.bone.group.position.set(BONE.x, BONE.y, BONE.z); this.scene.add(this.bone.group) }
      }
      this.data = data
      if (still) { this.draft = shownLoad(data); this.dark = data.closed && pose.station === 'pier' ? 0 : 1 }
      const load = shownLoad(data), n = Math.min(this.crates.length, Math.ceil(load * 9))
      this.crates.forEach((c, i) => { c.visible = i < n })
    }
    const moved = pose.station !== this.station, picked = pose.selected !== this.selected
    this.station = pose.station; this.selected = pose.selected
    if (this.bone && data.stuck) this.bone.set(data.stuck, pose.station === 'bone' ? pose.selected : null, still)
    this.aim(); this.moved = true
    if (first || still) this.snap()
    else if (moved || picked) { this.start(); if (moved) this.onBeat('arrive', pose.station) }
    this.poke()
  }

  private setFleet(list: Goal[]) {
    for (const f of this.fleet) { f.group.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry && ![...this.geos.values()].includes(m.geometry)) m.geometry.dispose() }); f.group.removeFromParent() }
    this.fleet = list.slice(-HARBOUR_MAX).reverse().map((goal, i) => {
      const [x, z, ry, k] = MOORING[i], g = new THREE.Group(), [p, h] = [new THREE.Mesh(finishedHull(goal, this.pal), this.solid), this.furled(goal)]
      g.add(p, h); g.position.set(x, 0, z); g.scale.setScalar(k); this.scene.add(g)
      return { goal, group: g, ry, i }
    })
  }
  /** Щогла зі згорнутим вітрилом для гавані. */
  private furled(goal: Goal) {
    const b = new Builder(), kind = goal.kind ?? 'shalanda', x = 0.25, y0 = slice(kind, x).keel, H = MAST[kind]
    b.tube([[x, y0, 0], [x, H * 0.6, 0], [x - 0.04, H, 0]], [0.055, 0.045, 0.026], 6, 'woodLight')
    b.tube([[x + 1.05, 1.15, 0.08], [x, 1.9, 0.08], [x - 1.35, H - 0.02, 0.08]], [0.022, 0.03, 0.018], 5, 'wood')
    b.tube([[x + 0.8, 1.27, 0.08], [x + 0.1, 1.76, 0.08], [x - 0.6, 2.13, 0.08], [x - 1.15, H - 0.2, 0.08]], [0.03, 0.10, 0.09, 0.03], 6, 'cloth', () => 0.95)
    for (const [px, py] of [[2.05, 0.75], [-1.8, 0.5]]) b.tube([[x - 0.03, H - 0.08, 0], [px, py, 0]], [0.011, 0.011], 3, 'rope')
    return new THREE.Mesh(b.build(this.pal), this.solid)
  }
  private setThoughts(list: { id: string; age: number; weight?: 1 | 2 | 3 }[]) {
    if (this.thoughts) { this.thoughts.removeFromParent(); this.thoughts.geometry.dispose(); (this.thoughts.material as THREE.Material).dispose(); this.thoughts.dispose(); this.thoughts = null }
    this.thoughtAt = []
    if (!list.length) return
    const b = new Builder(); b.beam([-0.5, 0, 0], [0.5, 0, 0], 1, 1, 'idea')
    const mat = this.shade.solid(); mat.uniforms.uMul.value.set(1, 1, 1, 0.16)
    const shown = list.slice(0, THOUGHTS_MAX), cubes: THREE.Vector3[] = [], cols: number[] = []
    const g = 0.115
    shown.forEach((t, i) => { // кожна думка є власною фігурою з кубиків
      const y = -0.9 - Math.min(1, Math.max(0, t.age)) * 5.9 + (rnd(i) - 0.5) * 0.3
      let col = 0, far = -1
      for (let k = 0; k < 14; k++) { // місце якнайдалі від сусідів тієї самої глибини
        const x = -3.35 + rnd(i * 17 + k * 3.7) * 3.5, d = Math.min(9, ...this.thoughtAt.map((o) => Math.hypot(o.p.x - x, (o.p.y - y) * 0.9)))
        if (d > far) { far = d; col = x }
      }
      const p = new THREE.Vector3(col, y, -0.7 + rnd(i + 50) * 1.3)
      const n = [4, 6, 9][(t.weight ?? 1) - 1], set = new Set(['0,0,0']); let c = [0, 0, 0]
      for (let k = 0; set.size < n && k < 60; k++) { const a = Math.floor(rnd(i * 31 + k) * 3), d = rnd(i * 57 + k) > 0.5 ? 1 : -1; const q = [...c]; q[a] += d; if (Math.abs(q[a]) <= (a === 2 ? 0 : 2)) { c = q; set.add(c.join()) } }
      for (const s of set) { const [x, y, z] = s.split(',').map(Number); cubes.push(new THREE.Vector3(p.x + x * g, p.y + y * g, p.z + z * g)); cols.push(1 - t.age * 0.45) }
      this.thoughtAt.push({ id: t.id, p, r: 0.3 })
    })
    const m = new THREE.InstancedMesh(b.build(this.pal), mat, cubes.length), q = new THREE.Matrix4(), c = new THREE.Color()
    cubes.forEach((p, i) => { m.setMatrixAt(i, q.makeScale(g * 0.93, g * 0.93, g * 0.93).setPosition(p)); m.setColorAt(i, c.setScalar(cols[i])) })
    m.frustumCulled = false
    this.thoughts = m; this.scene.add(m)
  }

  // ---------- човен на стапелі та спуск ----------
  /** Скільки човен проїхав: 0 на стапелі, 1 на воді. */
  private slide = 0
  private placeBoat() {
    const b = this.boat
    if (!b) return
    if (this.launch < 0) this.slide = this.launched ? 1 : 0
    const M = MARKS.yard, keel = slice(b.plan.kind, 0).keel, s = this.slide
    const x = -0.45 + s * 7.2, onSlip = M.top - M.slope * (x - M.topX) + 0.17 - keel, float = 0.10, sea = this.ride(RIDES[b.plan.kind], YARD.x, YARD.z + x, -Math.PI / 2)
    const y = Math.max(onSlip, float + sea.heave)
    const a = Math.atan(M.slope), w = THREE.MathUtils.smoothstep(onSlip, float - 0.25, float + 0.25)
    b.group.position.set(YARD.x, YARD.y + y, YARD.z + x)
    b.group.rotation.set(0, -Math.PI / 2, 0)
    b.hull.rotation.z = -a * w + (1 - w) * sea.pitch
    if (this.launched && !b.kick) b.hull.rotation.x = -(1 - w) * sea.roll
    const T = this.launch
    b.setRig(this.launched && (T < 0 || T > 1.9), T < 0 ? 1 : easeOut((T - 2.5) / 1.0))
    this.shores.visible = !this.launched || (T >= 0 && T < 0.75)
    this.shores.position.y = T > 0.2 ? -((T - 0.2) ** 2) * 3.2 : 0
    this.shores.scale.setScalar(T > 0.2 ? 1 + (T - 0.2) * 0.4 : 1)
  }
  private ride(h: Hull, x: number, z: number, heading: number) { return ride(h, x, z, heading, this.shade.u.uTime.value, this.shade.u.uWave.value) }
  private beat(b: Beat) { if (!this.beats.has(b)) { this.beats.add(b); this.onBeat(b) } }
  private stepLaunch(dt: number) {
    if (this.launch < 0) return false
    this.launch += dt
    const T = this.launch
    if (T > 0.2) this.beat('knock')
    const u = Math.min(1, Math.max(0, (T - 0.55) / 2.5)), was = this.slide
    this.slide = u < 0.7 ? 0.88 * (u / 0.7) ** 2.1 : 0.88 + 0.12 * easeOut((u - 0.7) / 0.3) // розгін, далі вода гальмує
    if (was < 0.62 && this.slide >= 0.62) { this.beat('splash'); this.shade.u.uWave.value = 0.15 }
    if (T > 2.5) this.beat('sail')
    if (T >= LAUNCH) { this.launch = -1; this.slide = 1 }
    this.placeBoat()
    this.aim(); // камера веде човен
    return true
  }
  /** Дані чи розмір змінилися, хоч камера й стояла: підписи треба перерахувати. */
  moved = true
  /** Камера стоїть: підписи можна показувати. */
  get steady() { return this.fly >= 1 && this.launch < 0 && Math.abs(this.yaw) < 0.01 && !this.held }
  get launching() { return this.launch >= 0 }
  /** Дотик під час видовища: одразу кінець. */
  skip() {
    if (this.launch >= 0) { this.launch = -1; this.slide = 1; this.placeBoat(); this.aim(); this.poke() }
    if (this.fly < 1) { this.snap(); this.poke() }
  }

  // ---------- камера й ліхтарі ----------
  resize(w: number, h: number, inset: Inset = NO_INSET) {
    this.aspect = w / h; this.height = h; this.inset = inset
    this.camera.aspect = this.aspect
    // середина кадру зсувається на вільне місце між полями
    this.camera.setViewOffset(w, h, (inset.right - inset.left) / 2, (inset.bottom - inset.top) / 2, w, h)
    this.camera.updateProjectionMatrix(); this.aim(); this.snap(); this.moved = true; this.poke()
  }
  /** Частка кадру, вільна від підписів. */
  private get free() { const h = this.height, w = h * this.aspect, i = this.inset; return [Math.max(0.3, (w - i.left - i.right) / w), Math.max(0.3, (h - i.top - i.bottom) / h)] as const }

  private aim() {
    this.float()
    const v: View = viewOf(this.station, this.aspect), g = this.goalCam, tall = isTall(this.aspect)
    g.at.set(...v.at); g.turn = v.turn; g.tilt = v.tilt; const [fw, fh] = this.free; g.dist = distance({ w: v.w / fw, h: v.h / fh }, this.aspect); g.edge = v.edge; g.slice = v.slice; g.dir = v.dir
    const [a, b, c] = this.lampTo
    let water: Parameters<typeof this.clearView>[0] = null
    this.lampOnTo = [1, 0.8, 0]; this.glowTo = [1, 1, 1]
    if (this.station === 'yard' && this.boat) {
      const M = MARKS.yard.lamp, F = MARKS.yard.fire
      a.set(YARD.x - M[2], M[1], YARD.z + M[0], 2.5); c.set(YARD.x - F[2], F[1], YARD.z + F[0], 1.7); this.lampOnTo = [1, 0, 0.6] // вогонь під казаном
      const s = this.boat.plan.sections.find((q) => q.id === this.selected)
      const p = this.boat.group.position
      if (this.launch >= 0 || this.launched) {
        const k = easeInOut(this.slide), turn = THREE.MathUtils.degToRad(v.turn + (tall ? 10 : 58)), r = g.dist * (tall ? 1.12 : 1.3) * Math.cos(THREE.MathUtils.degToRad(15)), tz = YARD.z + 6
        water = { x: YARD.x + Math.sin(turn) * r, z: tz + Math.cos(turn) * r, tx: YARD.x, tz }
        g.at.set(YARD.x, 0.95 + 0.75 * k, YARD.z + 0.3 + 5.7 * k); g.tilt = v.tilt + (15 - v.tilt) * k; g.turn = v.turn + (tall ? 10 : 58) * k; g.dist *= 1 + (tall ? 0.12 : 0.3) * k // з боку, де нічого не затуляє
        b.set(p.x + 1.3, p.y + 1.7, p.z - 2.6, 3.0); this.lampOnTo[1] = k; this.glowTo[1] = 0
      } else if (s) {
        const q = this.boat.group.localToWorld(new THREE.Vector3((s.x0 + s.x1) / 2, 0.35, 0))
        g.at.lerp(q, 0.6); g.dist *= tall ? 0.8 : 0.74
        const e = this.boat.group.localToWorld(new THREE.Vector3((s.x0 + s.x1) / 2 - 0.3, 1.75, 0))
        b.set(e.x, e.y, e.z, 1.1); this.lampOnTo = [0.55, 0.85, 0.5]; this.glowTo[1] = 0
      }
    } else if (this.station === 'bone' && this.bone) {
      this.bone.group.rotation.z = tall ? -Math.PI / 2 : 0
      this.bone.group.updateMatrixWorld()
      a.set(BONE.x + (tall ? -0.62 : -1.2), BONE.y + (tall ? 0.95 : 0.78), 1.0, 1.9); this.lampOnTo = [1, 0, 0]
      const i = this.bone.index(this.selected)
      if (i >= 0) {
        const r = this.bone.layout[i], q = this.bone.fish.localToWorld(new THREE.Vector3((r.root[0] + r.up[4][0]) / 2, r.root[1] + 0.05, 0))
        g.at.lerp(q, 0.6); g.dist *= 0.8
        a.set(q.x + (tall ? -0.55 : -0.3), q.y + (tall ? 0.3 : 0.55), 0.95, 1.3)
      }
    } else if (this.station === 'deep') { const w = this.work.position, L = MARKS.boat.lamp; a.set(w.x + L[0], w.y + L[1], w.z + L[2] + 0.1, 2.6); b.copy(a); this.lampOnTo = [1, 0, 0] }
    else if (this.station === 'harbour') { a.set(MOORING[0][0] + 1.75, 1.35, MOORING[0][1] + 0.35, 3.4); b.set(-10.5, 3.1, -16.5, 3); this.lampOnTo = [1, 0.35, 0] }
    else if (this.data.closed) { a.set(3.0, 1.35, -0.1, 1.5); b.set(3.0, 1.15, 0.2, 1); this.lampOnTo = [0.55, 0, 0] }
    else { const w = this.work.position, L = MARKS.boat.lamp; a.set(w.x + L[0], w.y + L[1], w.z + L[2] + 0.1, 1.9); b.set(0.54, 1.72, -0.55, 2.2); this.lampOnTo = [0.75, 1, 0] }
    this.clearView(water)
  }
  private start() {
    const c = this.cam, f = this.from
    f.at.copy(c.at); f.turn = c.turn; f.tilt = c.tilt; f.dist = c.dist; f.edge = c.edge; f.slice = c.slice; f.dir = c.dir
    this.far = f.at.distanceTo(this.goalCam.at) > 6
    this.fly = 0
  }
  private far = false
  private inset: Inset = NO_INSET
  private snap() {
    const c = this.cam, g = this.goalCam
    c.at.copy(g.at); c.turn = g.turn; c.tilt = g.tilt; c.dist = g.dist; c.edge = g.edge; c.slice = g.slice; c.dir = g.dir
    this.fly = 1; this.veil = 0; this.turnLook()
    this.lampTo.forEach((l, i) => { this.lampAt[i].copy(l); this.lampOn[i] = this.lampOnTo[i]; this.glow[i] = this.glowTo[i] })
    this.yaw = this.yawTo = this.yawV = 0
    this.applyCamera(); this.applyLamps()
  }
  private applyCamera() {
    const c = this.cam, a = THREE.MathUtils.degToRad(c.turn) + this.yaw, t = THREE.MathUtils.degToRad(c.tilt), p = this.camera.position
    p.set(c.at.x + Math.sin(a) * Math.cos(t) * c.dist, c.at.y + Math.sin(t) * c.dist, c.at.z + Math.cos(a) * Math.cos(t) * c.dist)
    this.camera.lookAt(c.at)
    this.camera.updateMatrixWorld()
    this.shade.u.uCut.value = c.slice ? c.edge : 1e3
    this.water.position.set(Math.round(c.at.x), 0, c.edge); this.water.rotation.y = c.dir > 0 ? 0 : Math.PI
    const disc = this.shade.u.uDisc.value as THREE.Vector3; disc.set(c.dir > 0 ? -0.30 : 0.16, 0.27, c.dir > 0 ? -0.9 : 0.9).normalize()
    this.sky.position.set(p.x - Math.sin(a) * 110, 50, p.z - Math.cos(a) * 110); this.sky.rotation.y = a
    this.deepWall.position.x = c.at.x
    this.deepWall.visible = c.slice
  }
  private applyLamps() {
    const u = this.shade.u, P = u.uLamp.value as THREE.Vector4[], C = u.uLampC.value as THREE.Color[]
    this.lampAt.forEach((l, i) => { P[i].copy(l); C[i].copy(this.warm).multiplyScalar(this.lampOn[i] * (3.1 + this.lampPulse * 1.4) * (1 + (i === 2 ? 0.09 : 0.018) * flame(u.uTime.value, i * 1.7))); (u.uLampH.value as Float32Array)[i] = this.glow[i] })
    ;(u.uGlow.value as THREE.Vector3).x = this.dark
    const hand = this.station === 'bone' || (this.station === 'harbour' && this.fleet.length > 0)
    this.handLamp.visible = hand && (!this.far || this.fly > 0.5)
    if (hand) this.handLamp.position.set(this.lampAt[0].x, this.lampAt[0].y + 0.02, this.lampAt[0].z)
  }

  /** Рука тримає сцену: протягування поперек повертає її, відпущена вона повертається сама. */
  drag(dx: number) { this.held = true; this.yawTo = THREE.MathUtils.clamp(this.yawTo + dx * 0.006, -0.55, 0.55); this.poke() }
  release() { if (this.held) { this.held = false; this.yawTo = 0; this.poke() } }

  poke() { this.lively = Math.max(this.lively, this.still ? 0 : CALM) }
  /** Чи є кому дивитись на море. Ні: воно за дві секунди стихає, і малювати більше нічого. */
  setAlive(on: boolean) { this.alive = on }

  // ---------- кадр ----------
  update(dt: number): Pace {
    const passed = Math.min(dt, 0.5) // спуск, переліт і затихання йдуть за справжнім часом і на повільному пристрої
    dt = Math.min(dt, 1 / 14)
    let busy = false
    const u = this.shade.u
    if (this.still) this.tide = this.lively = 0
    else {
      this.lively = Math.max(0, this.lively - passed)
      this.tide = this.alive ? Math.min(1, this.tide + passed / 2.4) : Math.max(0, this.tide - passed / 2)
      u.uTime.value += dt * Math.max(easeInOut(this.tide), easeOut(this.lively / 1.6)) // затихає, а не обривається
    }
    if (u.uWave.value > SEA + 1e-4) { u.uWave.value += (SEA - u.uWave.value) * (1 - Math.exp(-dt * 0.9)); busy = true; this.poke() }
    if (this.stepLaunch(passed)) { busy = true; const c = this.cam, g = this.goalCam, k = 1 - Math.exp(-passed * 3.2); c.at.lerp(g.at, k); c.turn += (g.turn - c.turn) * k; c.tilt += (g.tilt - c.tilt) * k; c.dist += (g.dist - c.dist) * k; this.poke() }
    else if (this.fly < 1) {
      busy = true
      this.fly = Math.min(1, this.fly + passed / (this.far ? 0.8 : 0.5))
      const f = this.from, g = this.goalCam, c = this.cam, e = this.far ? easeInOut(this.fly) : easeOut(this.fly)
      c.at.lerpVectors(f.at, g.at, e)
      for (const k of ['turn', 'tilt', 'dist'] as const) c[k] = f[k] + (g[k] - f[k]) * e
      if (this.fly >= 0.5) this.turnLook()
      const q = this.fly < 0.5 && this.far ? f : g; c.edge = q.edge; c.slice = q.slice; c.dir = q.dir
      this.veil = this.far && f.edge !== g.edge ? Math.min(1, Math.sin(Math.PI * this.fly) ** 1.6 * 1.1) : 0
    } else this.veil = 0
    // повертання пружиною з одним перельотом
    const pull = (this.yawTo - this.yaw) * (this.held ? 220 : 70), damp = this.held ? 26 : 11
    this.yawV += (pull - this.yawV * damp) * dt; this.yaw += this.yawV * dt
    if (Math.abs(this.yawTo - this.yaw) + Math.abs(this.yawV) > 0.0015) busy = true; else { this.yaw = this.yawTo; this.yawV = 0 }
    this.lampAt.forEach((l, i) => {
      const k = 1 - Math.exp(-dt * 7), t = this.lampTo[i]
      if (Math.abs(l.x - t.x) + Math.abs(l.y - t.y) + Math.abs(l.z - t.z) + Math.abs(this.lampOn[i] - this.lampOnTo[i]) > 0.01) busy = true
      l.lerp(t, k); this.glow[i] += (this.glowTo[i] - this.glow[i]) * k; this.lampOn[i] += (this.lampOnTo[i] - this.lampOn[i]) * k
    })
    if (this.lampPulse > 0) { this.lampPulse = Math.max(0, this.lampPulse - dt * 2.6); busy = true }
    if (this.boat?.update(dt)) { busy = true; this.poke() }
    if (this.launched && this.launch < 0 && this.boat && this.lively > 0) this.placeBoat()
    if (this.bone?.update(dt)) { busy = true; this.poke() }
    const lit = this.data.closed && this.station === 'pier' ? 0 : 1
    if (Math.abs(lit - this.dark) > 0.01) { this.dark += (lit - this.dark) * (1 - Math.exp(-dt * 3)); busy = true } else this.dark = lit
    const load = shownLoad(this.data)
    if (Math.abs(load - this.draft) > 0.002) { this.draft += (load - this.draft) * (1 - Math.exp(-dt * 4)); busy = true } else this.draft = load
    this.float()
    if (this.station === 'pier') this.aim()
    u.uVeil.value = this.veil
    this.applyLamps(); this.applyCamera()
    return busy ? 2 : this.tide > 0 || this.lively > 0 ? 1 : 0
  }
  private float() {
    const t = this.shade.u.uTime.value, w = this.work, base = -2.0
    // вантажна марка на борту завжди над водою
    const line = MARKS.boat.line, empty = 0.20, y = empty - (empty + line) * this.draft
    const sea = this.ride(WORK, base, 0.9, 0.10)
    w.position.set(base, y + sea.heave, 0.9)
    w.rotation.set(-sea.roll * 0.6, 0.10, sea.pitch) // канати гасять частину хитання
    for (const f of this.fleet) { const p = f.group.position, q = this.ride(FLEET[f.goal.kind ?? 'shalanda'], p.x, p.z, f.ry); p.y = 0.10 + q.heave; f.group.rotation.set(-q.roll * 0.6, f.ry, q.pitch) }
    this.swim(t); this.fume(t)
  }
  /** Зграя й медузи. */
  private swim(t: number) {
    const S = SCHOOL, d = this.dummy, at = (a: number, i: number) => {
      const near = 0.14 + rnd(i + 20) * 0.5, w = i * 2.4 // відстань між сусідами близько довжини тіла, стрій ледь дихає
      return d.position.set(S.x + Math.cos(a) * (S.rx + Math.cos(w) * near) + Math.sin(t * 0.31 + w) * 0.07, S.y + 0.34 * Math.sin(a * 2 + 0.6) + (rnd(i + 40) - 0.5) * 0.75 + Math.sin(t * 0.43 + w * 1.7) * 0.05, S.z + Math.sin(a) * (S.rz + Math.cos(w) * near))
    }
    for (let i = 0; i < S.n; i++) {
      const a = 2.5 - t * S.pace - rnd(i) * 0.34, q = at(a - 0.02, i).clone(), p = at(a, i)
      d.rotation.set(0, Math.atan2(-(p.z - q.z), p.x - q.x), 0) // голова моделі дивиться в мінус x, рухаємось навпаки до кута
      d.scale.setScalar(1.5 + rnd(i + 70) * 0.6); d.updateMatrix(); this.school.setMatrixAt(i, d.matrix)
    }
    this.school.instanceMatrix.needsUpdate = true
    this.jellies.forEach((j, i) => {
      const [x, y, z, k] = JELLIES[i], turn = t / (3.6 + k) + i * 0.37, { squeeze, rise } = pulse(turn)
      j.scale.set(k * (1 - 0.17 * squeeze), k * (1 + 0.16 * squeeze), k * (1 - 0.17 * squeeze))
      j.position.set(x + Math.sin(t * 0.05 + i * 2) * 0.35, y + (rise - (turn - Math.floor(turn))) * 0.3 * k + Math.sin(t * 0.07 + i) * 0.3, z)
    })
  }
  private dummy = new THREE.Object3D()
  private puff = new THREE.Color()
  private fume(t: number) {
    const s = this.smoke, d = this.dummy, yard = this.station === 'yard', pier = this.station === 'pier'
    s.visible = (pier || yard) && !(this.far && this.fly < 0.5)
    if (!s.visible) return
    const [x, y, z] = pier ? [0.6 + MARKS.pier.chimney[0], MARKS.pier.chimney[1], MARKS.pier.chimney[2]] : [YARD.x - MARKS.yard.fire[2], MARKS.yard.fire[1] + 0.42, YARD.z + MARKS.yard.fire[0]], H = pier ? 1.7 : 0.95, r = pier ? 0.055 : 0.04
    for (let i = 0; i < PUFFS; i++) {
      const v = t / 11 + i / PUFFS, u = v - Math.floor(v), n = i + Math.floor(v) * PUFFS, up = H * u ** 0.8, gone = THREE.MathUtils.smoothstep(u, 0.45, 1)
      d.position.set(x + (0.55 * u * u + 0.05 * Math.sin(t * 0.7 + i)) * H * (pier ? -1 : 0.5), y + up, z + (rnd(n) - 0.5) * 0.08 * u)
      d.rotation.set(rnd(n + 5) * 6 + t * 0.12, rnd(n + 9) * 6, 0)
      d.scale.setScalar(r + 0.16 * up); d.updateMatrix(); s.setMatrixAt(i, d.matrix); s.setColorAt(i, this.puff.setScalar(0.2 * Math.min(1, u * 7) * (1 - gone)))
    }
    s.instanceMatrix.needsUpdate = s.instanceColor!.needsUpdate = true
  }

  // ---------- дотик і підписи ----------
  private project(p: THREE.Vector3): [number, number] { p.project(this.camera); return [((p.x + 1) / 2) * this.height * this.aspect, ((1 - p.y) / 2) * this.height] }

  /** Предмети поточного місця ламаними на екрані, у пікселях полотна. */
  shapes(): Shape<Hit>[] {
    const out: Shape<Hit>[] = [], P = (o: THREE.Object3D, p: V3) => this.project(o.localToWorld(new THREE.Vector3(...p)))
    this.scene.updateMatrixWorld()
    if (this.station === 'yard' && this.boat && !this.launched) for (const s of this.boat.plan.sections) {
      const k = this.boat.plan.kind, x = (s.x0 + s.x1) / 2, h = this.boat.hull
      out.push({ hit: { kind: 'section', id: s.id }, pts: [P(h, side(k, x, 1, 1)), P(h, side(k, x, 0, 1)), P(h, [x, 0, 0]), P(h, side(k, x, 0, -1)), P(h, side(k, x, 1, -1))] })
    }
    if (this.station === 'bone' && this.bone) this.bone.layout.forEach((r, i) => {
      const c = this.bone!.stuck.causes[i]
      if (c) out.push({ hit: { kind: 'cause', id: c.id }, pts: [...[...r.up].reverse(), ...r.down].map((p) => P(this.bone!.fish, [p[0], p[1], 0])) })
    })
    if (this.station === 'harbour') for (const f of this.fleet) out.push({ hit: { kind: 'boat', id: f.goal.id }, pts: [P(f.group, [-1.6, 0.4, 0]), P(f.group, [1.6, 0.4, 0]), P(f.group, [0.2, 1.8, 0])] })
    if (this.station === 'deep') for (const t of this.thoughtAt) out.push({ hit: { kind: 'thought', id: t.id }, pts: [this.project(t.p.clone())] })
    return out
  }
  hit(x: number, y: number): Hit | null { return nearest(this.shapes(), x, y, this.station === 'deep' ? 34 : 60) }

  /** Де поставити підпис предмета. */
  anchors(): { id: string; x: number; y: number }[] {
    const P = (o: THREE.Object3D, p: V3) => this.project(o.localToWorld(new THREE.Vector3(...p)))
    this.scene.updateMatrixWorld()
    if (this.station === 'yard' && this.boat && !this.launched) return this.boat.plan.sections.map((s) => { // той борт, що ближчий до підписів
      const [a, b] = [1, -1].map((q) => P(this.boat!.hull, side(this.boat!.plan.kind, (s.x0 + s.x1) / 2, 0.8, q as 1 | -1, 0)))
      const [x, y] = a[0] > b[0] ? a : b
      return { id: s.id, x, y }
    })
    if (this.station === 'bone' && this.bone) return this.bone.layout.slice(0, this.bone.stuck.causes.length).map((r, i) => { const p = r.up[6], [x, y] = P(this.bone!.fish, [p[0], p[1], 0]); return { id: this.bone!.stuck.causes[i].id, x, y } })
    if (this.station === 'harbour') return this.fleet.map((f) => { const [x, y] = P(f.group, [0.21, MAST[f.goal.kind ?? 'shalanda'], 0]); return { id: f.goal.id, x, y } })
    return []
  }

  dispose() {
    this.boat?.dispose(); this.bone?.dispose(); this.setFleet([]); this.setThoughts([])
    this.scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); if (o instanceof THREE.InstancedMesh) o.dispose() })
    this.geos.forEach((g) => g.dispose())
    this.shade.dispose(); this.scene.clear()
  }
}
