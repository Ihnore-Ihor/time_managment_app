// Корабельня. Човен будується з даних цілі: напрямок = відсік між шпангоутами, справа = дошка.
// Матеріал дошки показує, наскільки справа справжня: кубики (думка), папір (план), дерево (зроблено).
import * as THREE from 'three'
import { SIGN } from '../../../shared/sign.js'
import { clamp, lerp, rng, calm } from '../../../shared/ui.js'

const L = 6.4, B = 1.32
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)

const NIGHT = {
  sky: ['#0a161b', '#10242b', '#1b3a41', '#3b615f', '#6d8a7a'], fog: '#26474b', water: ['#0f262d', '#16343b', '#1f4549'], rock: ['#20302f', '#2c3f3b', '#3a4c44'],
  hill: ['#1c383d', '#26484b', '#355a59'], hemi: ['#6f97a0', '#1a2422', 1.5], sun: ['#a9c6c4', 0.9], lamp: ['#ffc684', 25], wood: ['#85644a', '#977455', '#70533d', '#a88663'], frame: '#574638',
  paper: '#d8d2bd', idea: '#6fa3a3', glow: '#ffc46b', sail: '#cfc6ac', mark: '#1b2c30', dark: '#101c1f',
}
const DAY = {
  sky: ['#8ba6a4', '#a3b8b0', '#bfcabb', '#d9d8c3', '#e8dfc6'], fog: '#c3cbbb', water: ['#5b8182', '#6b9190', '#80a39d'], rock: ['#6d7a6b', '#808a78', '#949a85'],
  hill: ['#8aa29b', '#9db1a7', '#b2c0b2'], hemi: ['#f0efe0', '#6a7468', 2.3], sun: ['#fff0d2', 1.9], lamp: ['#ffc684', 3], wood: ['#8d6a4c', '#a3805d', '#7a593f', '#b59470'], frame: '#665040',
  paper: '#f7f1de', idea: '#2f6466', glow: '#ffd694', sail: '#f3ead2', mark: '#1b2c30', dark: '#2a3a3a',
}

// --- корпус ---
const plan = (u) => (u < 0.45 ? lerp(0.6, 1, Math.sin((u / 0.45) * Math.PI / 2)) : Math.max(0, Math.cos(((u - 0.45) / 0.55) * Math.PI / 2)) ** 0.72)
const keel = (u) => (u > 0.76 ? ((u - 0.76) / 0.24) ** 2 * 0.75 : 0) + (u < 0.1 ? (0.1 - u) * 1.2 : 0)
const sheer = (u) => 1.12 + 0.62 * Math.max(0, u - 0.42) ** 1.6 * 2 + 0.2 * Math.max(0, 0.3 - u)
function hull(u, k, side) {
  const e = lerp(0.42, 0.95, clamp((u - 0.35) / 0.65))
  return V(side * (0.05 + (B * plan(u)) * k ** e), keel(u) + k * (sheer(u) - keel(u)), -(u - 0.5) * L)
}
const U0 = 0.03, U1 = 0.955

class Geo { // накопичує трикутники з кольорами
  constructor() { this.p = []; this.c = [] }
  tri(a, b, c, col) { for (const v of [a, b, c]) { this.p.push(v.x, v.y, v.z); this.c.push(col.r, col.g, col.b) } }
  quad(a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col) }
  box(c, s, col, m = null) {
    const v = []; for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) { const q = V(x * s[0] / 2, y * s[1] / 2, z * s[2] / 2); if (m) q.applyEuler(m); v.push(q.add(c)) }
    const f = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]
    f.forEach((q) => this.quad(v[q[0]], v[q[1]], v[q[2]], v[q[3]], col))
  }
  mesh(mat) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.computeVertexNormals()
    return new THREE.Mesh(g, mat)
  }
}

// одна дошка: латка обшивки між шпангоутами, з товщиною
function plank(geo, u0, u1, k0, k1, thick, lift, colors, r) {
  const nu = 4, side2 = [1, -1]
  const col = new THREE.Color(colors[Math.floor(r() * colors.length)]).multiplyScalar(0.9 + r() * 0.2)
  for (const s of side2) {
    const P = (i, k, d) => { const u = lerp(u0, u1, i / nu), p = hull(u, k, s), n = V(s, 0.55 - k * 0.5, 0).normalize(); return p.addScaledVector(n, d) }
    for (let i = 0; i < nu; i++) {
      const o = (a, k, d) => P(a, k, lift + d), T = thick
      const q = [[o(i, k0, T), o(i + 1, k0, T), o(i + 1, k1, T * 0.55), o(i, k1, T * 0.55)], [o(i, k1, 0), o(i + 1, k1, 0), o(i + 1, k0, 0), o(i, k0, 0)],
        [o(i, k1, T * 0.55), o(i + 1, k1, T * 0.55), o(i + 1, k1, 0), o(i, k1, 0)], [o(i, k0, 0), o(i + 1, k0, 0), o(i + 1, k0, T), o(i, k0, T)]]
      const c = col.clone().multiplyScalar(0.96 + r() * 0.08)
      q.forEach(([a, b, cc, d]) => (s > 0 ? geo.quad(d, cc, b, a, c) : geo.quad(a, b, cc, d, c)))
      if (i === 0) s > 0 ? geo.quad(o(0, k0, 0), o(0, k1, 0), o(0, k1, T * 0.55), o(0, k0, T), c) : geo.quad(o(0, k0, T), o(0, k1, T * 0.55), o(0, k1, 0), o(0, k0, 0), c)
      if (i === nu - 1) s > 0 ? geo.quad(o(nu, k0, T), o(nu, k1, T * 0.55), o(nu, k1, 0), o(nu, k0, 0), c) : geo.quad(o(nu, k0, 0), o(nu, k1, 0), o(nu, k1, T * 0.55), o(nu, k0, T), c)
    }
  }
}

export function sailTexture(C) {
  const c = document.createElement('canvas'); c.width = c.height = 512
  const g = c.getContext('2d'); g.fillStyle = C.sail; g.fillRect(0, 0, 512, 512)
  const r = rng('sail'); g.globalAlpha = 0.09; g.fillStyle = '#3a2f22'
  for (let i = 0; i < 6; i++) g.fillRect(0, i * 90 + 60, 512, 3)
  for (let i = 0; i < 60; i++) { g.beginPath(); const x = r() * 512, y = r() * 512; g.moveTo(x, y); g.lineTo(x + r() * 90, y + r() * 20); g.lineTo(x + r() * 60, y + 20 + r() * 40); g.fill() }
  g.globalAlpha = 1; g.fillStyle = C.mark; g.translate(40, 148); g.scale(4.5, 4.5)
  g.fill(new Path2D(SIGN.skull + SIGN.eye + SIGN.jaw + SIGN.spine + SIGN.ribs.join('') + SIGN.tail), 'evenodd')
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  return t
}

export function buildBoat({ sections, sail = 0, seed = 1 }, mats, C) {
  const g = new THREE.Group(), r = rng(seed), N = sections.length
  const wood = new Geo(), paper = new Geo(), cubes = [], slots = []
  const cf = new THREE.Color(C.frame), du = (U1 - U0) / N
  // кіль і штевень
  for (let i = 0; i < 14; i++) {
    const u = lerp(-0.005, 1, i / 14), v = lerp(-0.005, 1, (i + 1) / 14), a = V(0, keel(clamp(u)) - 0.09, -(u - 0.5) * L), b = V(0, keel(clamp(v)) - 0.09, -(v - 0.5) * L)
    const m = a.clone().add(b).multiplyScalar(0.5), len = a.distanceTo(b) + 0.03
    wood.box(m, [0.15, 0.2, len], cf.clone().multiplyScalar(0.9 + r() * 0.2), new THREE.Euler(Math.atan2(b.y - a.y, -(b.z - a.z)), 0, 0))
  }
  wood.box(V(0, 1.45, -0.5 * L - 0.02), [0.13, 1.5, 0.17], cf, new THREE.Euler(-0.12, 0, 0)) // штевень
  // шпангоути
  for (let i = 0; i <= N; i++) {
    const u = U0 + du * i, top = 1.1
    for (const s of [1, -1]) for (let k = 0; k < 6; k++) {
      const a = hull(u, (k / 6) * top, s), b = hull(u, ((k + 1) / 6) * top, s); a.x -= s * 0.05; b.x -= s * 0.05
      const m = a.clone().add(b).multiplyScalar(0.5)
      wood.box(m, [0.1, a.distanceTo(b) + 0.04, 0.12], cf.clone().multiplyScalar(0.85 + r() * 0.3), new THREE.Euler(0, 0, Math.atan2(-(b.x - a.x), b.y - a.y)))
    }
  }
  // дошки
  sections.forEach((sec, i) => {
    const M = Math.max(sec.planks.length, 3), u0 = U0 + du * i + 0.008, u1 = U0 + du * (i + 1) - 0.008
    sec.planks.forEach((st, j) => {
      const k0 = 0.04 + (j / M) * 0.96 + 0.006, k1 = 0.04 + ((j + 1) / M) * 0.96 - 0.012
      slots.push({ i, j, u: (u0 + u1) / 2, k: (k0 + k1) / 2, u0, u1, k0, k1 })
      if (st === 'done') plank(wood, u0, u1, k0, k1, 0.075, 0.01, C.wood, r)
      else if (st === 'plan') plank(paper, u0 + 0.004, u1 - 0.004, k0 + 0.012, k1 - 0.012, 0.012, 0.02, [C.paper], r)
      else for (const s of [1, -1]) { const n = Math.max(3, Math.round((u1 - u0) * L / 0.21)); for (let q = 0; q < n; q++) cubes.push(hull(lerp(u0, u1, (q + 0.5) / n), (k0 + k1) / 2, s)) }
    })
  })
  g.add(wood.mesh(mats.solid)); if (paper.p.length) g.add(paper.mesh(mats.paper))
  if (cubes.length) {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.095, 0.095, 0.095), mats.idea, cubes.length), m = new THREE.Matrix4()
    cubes.forEach((p, i) => im.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z))); g.add(im)
  }
  // щогла й вітрило: лише для завершеного
  if (sail > 0) {
    const m = new Geo(); m.box(V(0, 2.4, -0.25), [0.13, 4.7, 0.13], cf); m.box(V(0, 4.2, -0.12), [3.1, 0.1, 0.1], cf); g.add(m.mesh(mats.solid))
    const nx = 10, ny = 8, W = 2.9, H = 2.7, pg = new THREE.PlaneGeometry(W, H, nx, ny), pos = pg.attributes.position
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i) / W + 0.5, y = pos.getY(i) / H + 0.5; pos.setZ(i, -0.55 * Math.max(0, Math.sin(Math.PI * x)) ** 0.7 * Math.sin(Math.PI * (0.15 + 0.8 * (1 - y)))) ; pos.setX(i, pos.getX(i) * (1 - 0.1 * (1 - y))) }
    pg.translate(0, -H / 2, 0); pg.computeVertexNormals()
    const sm = new THREE.Mesh(pg, mats.sail); sm.position.set(0, 4.15, -0.06); sm.scale.y = Math.max(0.03, sail); sm.name = 'sail'; g.add(sm)
  }
  g.userData = { slots, N }
  return g
}

export function createScene(canvas) {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' })
  gl.toneMapping = THREE.NoToneMapping
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(34, 1, 0.1, 160)
  let C = NIGHT, mats, frames = 0, raf = 0, world, W = 1, H = 1
  const hemi = new THREE.HemisphereLight(), sun = new THREE.DirectionalLight(), lamp = new THREE.PointLight('#fff', 1, 17, 1.6)
  sun.position.set(-8, 9, -10)
  scene.add(hemi, sun, sun.target, lamp)
  const boats = new Map(), fleet = new THREE.Group(); scene.add(fleet)
  let spec = { boats: [], harbour: [] }

  function theme(day) {
    C = day ? DAY : NIGHT
    mats && Object.values(mats).forEach((m) => { m.map?.dispose(); m.dispose() })
    mats = { solid: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }), paper: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), idea: new THREE.MeshBasicMaterial({ color: C.idea }),
      water: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), flat: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), sky: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }),
      sail: new THREE.MeshLambertMaterial({ map: sailTexture(C), side: THREE.DoubleSide, emissive: C.sail, emissiveIntensity: 0.18 }), glow: new THREE.MeshBasicMaterial({ color: C.glow, fog: false }) }
    scene.fog = new THREE.Fog(C.fog, 13, 62); scene.background = new THREE.Color(C.sky[1])
    hemi.color.set(C.hemi[0]); hemi.groundColor.set(C.hemi[1]); hemi.intensity = C.hemi[2]
    sun.color.set(C.sun[0]); sun.intensity = C.sun[1]; lamp.color.set(C.lamp[0]); lamp.userData.full = C.lamp[1]; lamp.intensity = C.lamp[1]
    build(); set(spec)
  }

  function build() {
    if (world) { scene.remove(world); world.traverse((o) => o.geometry?.dispose()) }
    world = new THREE.Group(); scene.add(world)
    const r = rng('fjord'), c = (a) => new THREE.Color(a)
    // небо смугами
    const sky = new Geo(), R = 120, ns = 18, bands = [[1, 0], [0.62, 0], [0.4, 1], [0.24, 2], [0.12, 3], [0.03, 4], [-0.2, 4]]
    for (let b = 0; b < bands.length - 1; b++) for (let i = 0; i < ns; i++) {
      const P = (j, y) => { const a = (j / ns) * Math.PI * 2, q = Math.sqrt(Math.max(0, 1 - y * y)); return V(Math.cos(a) * q * R, (y + (y > 0.05 && y < 0.9 ? Math.sin(j * 2.4) * 0.018 : 0)) * R, Math.sin(a) * q * R) }
      const col = c(C.sky[bands[b + 1][1]]); sky.quad(P(i, bands[b][0]), P(i + 1, bands[b][0]), P(i + 1, bands[b + 1][0]), P(i, bands[b + 1][0]), col)
    }
    const sm = sky.mesh(mats.sky); sm.renderOrder = -2; world.add(sm)
    // гори: три шари ламаних хребтів
    const hills = new Geo()
    ;[[26, 7, 0], [38, 13, 1], [54, 21, 2]].forEach(([rad, ht, ci]) => {
      const n = 30; let prev = null
      for (let i = 0; i <= n; i++) {
        const a = Math.PI * (0.94 + (i / n) * 1.12), gap = Math.abs(i / n - 0.44) < 0.07 && ci < 2 ? 0.12 : 1
        const y = ht * gap * (0.35 + 0.65 * Math.abs(Math.sin(i * 1.7 + ci * 2.1))) * (0.7 + r() * 0.6), x = Math.cos(a) * rad * 1.25 + 4, z = Math.sin(a) * rad
        const top = V(x, y, z), foot = V(x, -0.6, z)
        if (prev) { const col = c(C.hill[ci]).multiplyScalar(0.92 + r() * 0.16), m = V((x + prev[0].x) / 2, Math.min(y, prev[0].y) * 0.45, (z + prev[0].z) / 2); hills.tri(prev[1], foot, m, col.clone().multiplyScalar(0.9)); hills.tri(prev[1], m, prev[0], col); hills.tri(foot, top, m, col.clone().multiplyScalar(1.12)); hills.tri(prev[0], m, top, col.clone().multiplyScalar(1.04)) }
        prev = [top, foot]
      }
    })
    const hm = hills.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false })); world.add(hm)
    // вода
    const water = new Geo(), wn = 26, S = 92
    const wp = []; for (let i = 0; i <= wn; i++) { wp[i] = []; for (let j = 0; j <= wn; j++) { const f = (q) => Math.sign(q) * Math.abs(q) ** 1.7; wp[i][j] = V(f((i / wn) * 2 - 1) * S / 1.2 + 3 + (r() - 0.5) * 0.7, -0.5 + (r() - 0.5) * 0.09, f((j / wn) * 2 - 1) * S / 1.2 - 4 + (r() - 0.5) * 0.7) } }
    for (let i = 0; i < wn; i++) for (let j = 0; j < wn; j++) { const q = [wp[i][j], wp[i][j + 1], wp[i + 1][j + 1], wp[i + 1][j]]; water.tri(q[0], q[1], q[2], c(C.water[Math.floor(r() * 3)])); water.tri(q[0], q[2], q[3], c(C.water[Math.floor(r() * 3)])) }
    world.add(water.mesh(mats.water))
    // відблиски: пласкі скалки
    const gl2 = new Geo(); for (let i = 0; i < 34; i++) { const z = -7 - r() * 26, x = -3 + (r() - 0.5) * (6 + -z * 0.35), w = 0.5 + r() * 1.8; const col = c(C.sky[4]).lerp(c(C.water[2]), 0.35 + r() * 0.4); gl2.tri(V(x - w, -0.42, z), V(x + w, -0.42, z + 0.05), V(x + (r() - 0.5) * w, -0.42, z + 0.16 + r() * 0.1), col) }
    world.add(gl2.mesh(mats.flat))
    // берег: брили
    const rock = new Geo(), gx = 30, gz = 12, rp = []
    for (let i = 0; i <= gx; i++) { rp[i] = []; for (let j = 0; j <= gz; j++) { const x = -16 + i * 1.3 + (r() - 0.5) * 0.6, z = -1.6 + j * 1.15 + (r() - 0.5) * 0.5, d = Math.min(...[0, 7, 14].map((s) => Math.abs(x - s))); const flat = clamp((d - 1.4) / 1.6); rp[i][j] = V(x, j === 0 ? -1 - r() * 0.3 : -0.32 + 0.05 * j + flat * (r() * 0.55) + (j > 7 ? (j - 7) * 0.4 * flat : 0), z) } }
    for (let i = 0; i < gx; i++) for (let j = 0; j < gz; j++) { const q = [rp[i][j], rp[i][j + 1], rp[i + 1][j + 1], rp[i + 1][j]], col = () => c(C.rock[Math.floor(r() * 3)]); rock.tri(q[0], q[1], q[2], col()); rock.tri(q[0], q[2], q[3], col()) }
    // стапелі
    const cf = c(C.frame)
    for (const x of [0, 7, 14]) {
      for (const s of [-0.62, 0.62]) rock.box(V(x + s, -0.2, -1.2), [0.22, 0.2, 10.5], cf.clone().multiplyScalar(0.8), new THREE.Euler(0.035, 0, 0))
      for (let i = 0; i < 9; i++) rock.box(V(x, -0.28 + 0.035 * i * 0.9 - 0.1, -5.6 + i * 1.2), [2.5 + r() * 0.3, 0.16, 0.24], cf.clone().multiplyScalar(0.55 + r() * 0.25), new THREE.Euler(0, (r() - 0.5) * 0.06, 0))
      for (const z of [-1.9, 1.5]) for (const s of [-1, 1]) rock.box(V(x + s * 1.18, 0.22, z), [0.12, 1.05, 0.14], cf, new THREE.Euler(0, 0, s * 0.35))
    }
    // причал опори
    for (let i = 0; i < 16; i++) rock.box(V(-5.4 + (r() - 0.5) * 0.08, 0.1, 0.6 - i * 0.62), [2 + r() * 0.2, 0.09, 0.5], c(C.wood[Math.floor(r() * 4)]).multiplyScalar(0.62 + (i % 5 === 3 ? -0.2 : r() * 0.12)), new THREE.Euler(0, (r() - 0.5) * 0.04, 0))
    for (let i = 0; i < 6; i++) for (const s of [-0.92, 0.92]) rock.box(V(-5.4 + s, -0.2, 0.4 - i * 1.9), [0.17, 1.3 + r() * 0.5, 0.17], cf.clone().multiplyScalar(0.7))
    // майстерня
    const hx = -5.2, hz = 4.6, wall = c(C.wood[2]).multiplyScalar(0.55), roof = c(C.rock[0]).multiplyScalar(0.8)
    rock.box(V(hx, 1.0, hz), [3.2, 2.1, 2.6], wall); const a = V(hx - 1.85, 1.95, hz - 1.55), b = V(hx - 1.85, 1.95, hz + 1.55), d = V(hx + 1.85, 1.95, hz - 1.55), e = V(hx + 1.85, 1.95, hz + 1.55), t1 = V(hx - 1.85, 3.25, hz), t2 = V(hx + 1.85, 3.25, hz)
    rock.quad(a, d, t2, t1, roof); rock.quad(b, t1, t2, e, roof.clone().multiplyScalar(1.3)); rock.tri(a, t1, b, wall); rock.tri(d, e, t2, wall)
    // дрібнота біля стапеля
    for (let i = 0; i < 5; i++) rock.box(V(3.4, -0.05 + i * 0.1, 2.3 + (r() - 0.5) * 0.2), [0.34, 0.08, 2.6 - i * 0.12], c(C.wood[i % 4]).multiplyScalar(0.8), new THREE.Euler(0, 0.24 + (r() - 0.5) * 0.12, 0))
    rock.box(V(-2.6, 0.15, 2.4), [0.75, 0.7, 0.75], c(C.wood[1]).multiplyScalar(0.55), new THREE.Euler(0, 0.4, 0)); rock.box(V(-2.35, 0.66, 2.5), [0.5, 0.36, 0.5], c(C.wood[0]).multiplyScalar(0.6), new THREE.Euler(0, 0.1, 0))
    world.add(rock.mesh(mats.solid))
    // вікно й ліхтарі
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.6), mats.glow); glow.position.set(hx + 1.61, 1.15, hz - 0.35); glow.rotation.y = Math.PI / 2; world.add(glow)
    const win2 = glow.clone(); win2.position.set(hx + 0.4, 1.15, hz - 1.31); win2.rotation.y = Math.PI; world.add(win2)
  }

  // ліхтар на стовпі стоїть біля вибраного човна
  const post = new THREE.Group(); scene.add(post)
  function buildPost() {
    post.traverse((o) => o.geometry?.dispose()); post.clear()
    const g = new Geo(), cf = new THREE.Color(C.frame).multiplyScalar(0.8)
    g.box(V(0, 1.35, 0), [0.13, 3.3, 0.13], cf); g.box(V(0.36, 2.86, 0), [0.8, 0.1, 0.1], cf); g.box(V(0.68, 2.72, 0), [0.03, 0.24, 0.03], cf); g.box(V(0.68, 2.62, 0), [0.32, 0.07, 0.32], cf); g.box(V(0.68, 2.2, 0), [0.28, 0.06, 0.28], cf)
    post.add(g.mesh(mats.solid)); const b = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.34, 0.2), mats.glow); b.position.set(0.68, 2.41, 0); b.name = 'flame'; post.add(b)
  }

  function set(next) {
    spec = next
    for (const b of boats.values()) { fleet.remove(b); b.traverse((o) => o.geometry?.dispose()) }
    boats.clear()
    spec.boats.forEach((s) => { const b = buildBoat(s, mats, C); b.position.set(s.slip * 7, 0.02 + (s.launched ?? 0) * -0.34, -0.3 - (s.launched ?? 0) * 7.5); b.userData.id = s.id; fleet.add(b); boats.set(s.id, b) })
    spec.harbour.forEach((s, i) => { const b = buildBoat(s, mats, C); b.position.set(-9.4 - i * 3.6, -0.38, -6.5 - i * 4.2); b.rotation.y = -0.38 - i * 0.16; b.userData.id = s.id; fleet.add(b); boats.set(s.id, b) })
    buildPost(); focusLamp(); draw()
  }

  // --- камера ---
  const view = { rect: [0, 0, 1, 1], slip: 0, sec: -1, where: 'boat' }
  const cur = { p: V(6, 3, 6), t: V(), fov: 34, r: [0, 0, 1, 1], yaw: 0, pitch: 0, dim: 1 }
  let goal = null, from = null, t0 = 0, dur = 0
  function shot() {
    const [, , w, h] = view.rect, a = w / Math.max(1, h), x = view.slip * 7
    if (view.where === 'harbour') return { p: V(-3.2, 2.1, 2.6), t: V(-11, 0.9, -9), fov: a < 0.9 ? 46 : 36 }
    if (view.where === 'evening') return a < 0.9 ? { p: V(4.6, 3.0, 11.5), t: V(-2.6, 1.5, 0), fov: 50 } : { p: V(6.5, 2.6, 10.5), t: V(-1.8, 1.6, 0), fov: 38 }
    if (view.where === 'base') return { p: V(-2.4, 3.6, 4.4), t: V(-5.4, 0, -2.6), fov: a < 0.9 ? 52 : 40 }
    if (view.where === 'sail') return { p: V(x + 1.5, 2.3, 4.2), t: V(x - 0.1, a < 0.9 ? 1.7 : 1.9, -4), fov: a < 0.9 ? 56 : 42 }
    const sec = view.sec >= 0 ? boats.get(view.id) : null
    if (sec) { const u = U0 + ((U1 - U0) * (view.sec + 0.5)) / sec.userData.N, z = sec.position.z - (u - 0.5) * L; return { p: V(x + 2.1, 3.5, z + 2.1), t: V(x, 0.55, z), fov: a < 0.9 ? 52 : 40 } }
    if (a > 2.3) return { p: V(x + 5.0, 2.5, 1.6), t: V(x - 0.4, 0.95, -0.75), fov: 32 }
    if (a > 1.15) return { p: V(x + 5.4, 5.0, 5.2), t: V(x, 0.45, -0.7), fov: 38 }
    return { p: V(x + 1.1, 7.0, 7.2), t: V(x + 0.1, 0.35, -2.1), fov: a < 0.62 ? 50 : 45 }
  }
  const snap = (o) => ({ p: o.p.clone(), t: o.t.clone(), fov: o.fov, r: [...o.r] })
  function look(next, ms = 520) {
    Object.assign(view, next); if (next.slip != null || next.where) { cur.yaw = cur.pitch = 0 }
    goal = { ...shot(), r: [...view.rect] }; from = snap(cur); t0 = performance.now(); dur = calm() ? 0 : ms; focusLamp()
    draw()
  }
  function focusLamp() { post.position.set(view.slip * 7 - 2.3, -0.1, -0.2); lamp.position.set(view.slip * 7 - 1.45, 2.35, -0.2) }
  const shake = { a: 0, t: 0 }
  function draw() { if (!raf) raf = requestAnimationFrame(tick) }
  let falling = null, anim = null
  function tick(now) {
    raf = 0; frames++
    let busy = false
    if (goal) {
      const u = dur ? clamp((now - t0) / dur) : 1, e = u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2
      cur.p.lerpVectors(from.p, goal.p, e); cur.t.lerpVectors(from.t, goal.t, e); cur.fov = lerp(from.fov, goal.fov, e); cur.r = from.r.map((v, i) => lerp(v, goal.r[i], e))
      if (u >= 1) goal = null; else busy = true
    }
    if (falling) {
      const u = clamp((now - falling.t) / falling.ms), e = u < 0.72 ? (u / 0.72) ** 2 : 1; falling.m.position.y = falling.y + (1 - e) * 2.2; falling.m.rotation.x = (1 - e) * 0.5
      if (u >= 0.72 && !falling.hit) { falling.hit = true; shake.a = 0.05; shake.t = now; falling.onhit?.() }
      if (u >= 1) { falling.done?.(); falling = null } else busy = true
    }
    if (anim) { if (anim(now)) busy = true; else anim = null }
    let sx = 0
    if (shake.a) { const d = (now - shake.t) / 1000; sx = Math.sin(d * 60) * shake.a * Math.exp(-d * 11); if (d > 0.5) shake.a = 0; else busy = true }
    const [x, y, w, h] = cur.r
    cam.fov = cur.fov; cam.aspect = w / Math.max(1, h); cam.setViewOffset(w, h, -x, -y, W, H)
    const off = cur.p.clone().sub(cur.t); off.applyAxisAngle(V(0, 1, 0), cur.yaw); const right = V().crossVectors(off, V(0, 1, 0)).normalize(); off.applyAxisAngle(right, cur.pitch)
    cam.position.copy(cur.t).add(off); cam.position.y += sx; cam.lookAt(cur.t); cam.updateProjectionMatrix()
    lamp.intensity = lamp.userData.full * cur.dim; mats.glow.color.set(C.glow).multiplyScalar(lerp(0.25, 1, cur.dim))
    gl.render(scene, cam); api.onframe?.()
    if (busy) draw()
  }

  // політ нової дошки
  function drop(id, i, j, ms = 420) {
    const s = spec.boats.find((b) => b.id === id); if (!s) return Promise.resolve()
    const boat = boats.get(id), slot = boat.userData.slots.find((q) => q.i === i && q.j === j)
    if (calm() || !slot) return Promise.resolve()
    const g = new Geo(); plank(g, slot.u0, slot.u1, slot.k0, slot.k1, 0.075, 0.01, C.wood, rng(`${id}${i}${j}`)); const m = g.mesh(mats.solid); m.position.copy(boat.position); fleet.add(m)
    return new Promise((res) => { falling = { m, y: boat.position.y, t: performance.now(), ms, onhit: api.onhit, done: () => { fleet.remove(m); m.geometry.dispose(); res() } }; draw() })
  }
  // спуск: човен сходить на воду, вітрило розгортається
  function launch(id, ms = 4200) {
    const s = spec.boats.find((b) => b.id === id); s.sail = 0.03; set(spec); const b = boats.get(id), st = performance.now(), T = calm() ? 1 : ms
    look({ where: 'sail', slip: s.slip }, 900)
    return new Promise((res) => { anim = (now) => { const u = clamp((now - st) / T), m = clamp((u - 0.1) / 0.5), e = m * m * (3 - 2 * m); b.position.z = -0.3 - e * 5.2; lamp.position.set(s.slip * 7 - 1.6 + e, 3 + e, 1.2 - e * 4.4); cur.dim = 1 + e * 0.9; b.position.y = 0.02 - 0.42 * clamp(m * 2 - 0.6) + (m >= 1 ? Math.sin((u - 0.6) * 22) * 0.05 * (1 - u) : 0); const k = clamp((u - 0.58) / 0.22), bounce = 1 - Math.exp(-6 * k) * Math.cos(9 * k); b.getObjectByName('sail').scale.y = Math.max(0.03, k > 0 ? lerp(0.03, 1, bounce) : 0.03); if (u >= 1) { s.sail = 1; res(); return false } return true }; draw() })
  }
  const api = {
    theme, set, look, drop, launch, draw, view, cur, get frames() { return frames }, get info() { return gl.info.render }, C: () => C,
    size(w, h) { W = w; H = h; gl.setPixelRatio(Math.min(2, devicePixelRatio)); gl.setSize(w, h, false); draw() },
    dim(v, ms = 700) { const a = cur.dim, st = performance.now(); if (calm()) { cur.dim = v; return draw() } anim = (now) => { const u = clamp((now - st) / ms); cur.dim = lerp(a, v, u); return u < 1 }; draw() },
    turn(dx, dy) { cur.yaw = clamp(cur.yaw - dx * 0.006, -1.1, 1.1); cur.pitch = clamp(cur.pitch - dy * 0.004, -0.5, 0.35); draw() },
    // де на екрані відсік (правий борт), щоб поставити підпис
    sectionAt(id, i, side = 1) { const b = boats.get(id); if (!b) return null; const u = U0 + ((U1 - U0) * (i + 0.5)) / b.userData.N; const p = hull(u, 1, side).add(b.position); p.project(cam); return [(p.x * 0.5 + 0.5) * W, (-p.y * 0.5 + 0.5) * H] },
    slotAt(id, i, j) { const b = boats.get(id), s = b?.userData.slots.find((q) => q.i === i && q.j === j); if (!s) return null; const p = hull(s.u, s.k, 1).add(b.position).project(cam); return [(p.x * 0.5 + 0.5) * W, (-p.y * 0.5 + 0.5) * H] },
  }
  theme(false)
  return api
}
