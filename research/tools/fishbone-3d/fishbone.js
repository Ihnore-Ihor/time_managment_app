// Риб'яча кістка, зроблена повністю кодом (three.js). Та сама риба, що й у
// make_fishbone.py, але кількість ребер і кісточок береться з даних цілі.
//
//   buildFish(THREE, { ribs: [{ tasks: 5, done: 3 }, …], seed: 7, parts: PARTS })
//   fishSvg({ ribs, seed })   той самий силует без WebGL: запасний вигляд і значок
//
// parts: череп і щелепа з Blender (skull.js). Без них череп теж робить код,
// але отвори ока й зябер разом із фаскою в ExtrudeGeometry виходять биті.
export const BONE = 0xe6dcc3
export const DEEP = 0x546666

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
function rng(seed) {
  let s = seed >>> 0
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
}

export function buildFish(THREE, { ribs, vertebrae = 15, seed = 7, parts = null }) {
  const V = (x, y = 0, z = 0) => new THREE.Vector3(x, y, z)
  const rand = rng(seed)
  const jitter = (k) => 1 + (rand() * 2 - 1) * k
  const cBone = new THREE.Color(BONE)
  const cDeep = new THREE.Color(DEEP)

  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
  const ghost = new THREE.MeshLambertMaterial({ color: 0x6b98a3, emissive: 0x2c4c54, flatShading: true }) // ще не зроблено
  const fish = new THREE.Group()

  const spine = (t) => V(-0.55 + 2.55 * t, 0.1 * Math.sin(t * Math.PI * 1.15) - 0.05 * t, 0)
  const tangent = (t) => spine(Math.min(1, t + 1e-3)).sub(spine(Math.max(0, t - 1e-3))).normalize()
  const envelope = (t) => 0.62 * Math.sin(Math.PI * Math.min(1, (t + 0.1) ** 0.62)) ** 0.9 + 0.03

  // Гранована трубка; shade(u) від 0 (щілина) до 1 (відкрита кістка)
  function tube(rings, sides, shade, twist = 0) {
    const pos = [], colr = [], idx = []
    const c = new THREE.Color()
    rings.forEach(([p, d, r], k) => {
      const up = V().crossVectors(d, V(0, 0, 1)).normalize()
      for (let i = 0; i < sides; i++) {
        const a = twist + (2 * Math.PI * i) / sides
        const j = jitter(0.06)
        pos.push(p.x + up.x * Math.sin(a) * r * j, p.y + up.y * Math.sin(a) * r * j, p.z + Math.cos(a) * r * 0.85 * j)
        c.lerpColors(cDeep, cBone, shade(k / (rings.length - 1)))
        colr.push(c.r, c.g, c.b)
        if (k) {
          const a0 = (k - 1) * sides + i, a1 = (k - 1) * sides + ((i + 1) % sides)
          idx.push(a0, a0 + sides, a1, a1, a0 + sides, a1 + sides)
        }
      }
    })
    for (let i = 1; i < sides - 1; i++) {
      const e = (rings.length - 1) * sides
      idx.push(0, i, i + 1, e, e + i + 1, e + i)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    return g
  }

  function plate(points, thickness, bevel, holes = []) {
    const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)))
    holes.forEach((h) => s.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y)))))
    const g = new THREE.ExtrudeGeometry(s, { depth: thickness - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1 })
    g.translate(0, 0, -(thickness - bevel * 2) / 2)
    const n = g.attributes.position.count
    const col = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) cBone.toArray(col, i * 3)
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    return g
  }

  const add = (name, geo, pivot, m = mat) => {
    geo.translate(-pivot.x, -pivot.y, -pivot.z)
    const o = new THREE.Mesh(geo, m)
    o.name = name
    o.position.copy(pivot)
    fish.add(o)
    return o
  }

  for (let i = 0; i < vertebrae; i++) {
    const t = (i + 0.5) / vertebrae, c = spine(t), d = tangent(t)
    const h = (2.55 / vertebrae) * 0.43, r = 0.075 * (1 - 0.55 * t)
    const at = (k) => c.clone().addScaledVector(d, h * k)
    add(`Vertebra_${i + 1}`, tube([[at(-1), d, r], [at(-0.45), d, r * 0.62], [at(0.45), d, r * 0.62], [at(1), d, r * 0.96]], 6, (u) => (u === 0 || u === 1 ? 0.95 : 0.6), Math.PI / 6), c)
  }

  // Ребро цілі: довжина з огинальної лінії, кісточки задач відходять від нього
  ribs.forEach((rib, i) => {
    const t = 0.07 + (0.7 * i) / Math.max(1, ribs.length - 1)
    const base = spine(t), d = tangent(t)
    for (const [sign, tag, k] of [[1, 'U', 0.92], [-1, 'L', 1]]) {
      const len = envelope(t) * k * jitter(0.05)
      const rings = [], steps = 5
      const p = base.clone().add(V(0, sign * 0.04))
      const pts = []
      for (let s = 0; s <= steps; s++) {
        const u = s / steps, a = ((62 - 26 * u) * Math.PI) / 180
        const dir = d.clone().multiplyScalar(Math.cos(a)).add(V(0, sign * Math.sin(a))).normalize()
        rings.push([p.clone(), dir, 0.034 * (1 - 0.78 * u) * (s ? 1 : 1.25)])
        pts.push([p.clone(), dir])
        p.addScaledVector(dir, len / steps)
      }
      add(`Rib${tag}_${i + 1}`, tube(rings, 5, (u) => clamp(0.45 + u * 1.6)), base)
      // непарні задачі вгору, парні вниз
      const mine = Array.from({ length: rib.tasks ?? 0 }, (_, n) => n).filter((n) => n % 2 === (sign > 0 ? 0 : 1))
      mine.forEach((n, m) => {
        const [q, dir] = pts[Math.min(steps - 1, 1 + m)]
        const out = V(1, -sign * 0.12).normalize() // уздовж хребта до хвоста, щоб не зливалась із ребром
        const L = Math.min(0.2, len * 0.36) * (1 - 0.12 * m)
        const g = tube([[q, out, 0.017], [q.clone().addScaledVector(out, L * 0.6), out, 0.013], [q.clone().addScaledVector(out, L), out, 0.004]], 4, (u) => clamp(0.6 + u))
        add(`Task_${i + 1}_${n + 1}`, g, q, n < (rib.done ?? 0) ? mat : ghost)
      })
    }
  })

  const end = spine(1), dEnd = tangent(1)
  for (let i = 0; i < 6; i++) {
    const k = (i / 5) * 2 - 1, a = ((48 * Math.PI) / 180) * k + Math.atan2(dEnd.y, dEnd.x)
    const L = 0.4 + 0.2 * Math.abs(k), w = 0.052
    const pts = [[0, -0.014], [L * 0.55, -w * 0.62], [L, -w * 0.9], [L * 1.03, w * 0.2], [L * 0.96, w], [L * 0.5, w * 0.55], [0, 0.014]]
      .map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a) + end.x - 0.03, x * Math.sin(a) + y * Math.cos(a) + end.y])
    add(`Tail_${i + 1}`, plate(pts, 0.026, 0.004), end)
  }

  const o = spine(0)
  if (parts) {
    for (const [name, d] of Object.entries(parts)) {
      const n = d.i.length
      const pos = new Float32Array(n * 3), col = new Float32Array(n * 3)
      const c = new THREE.Color()
      d.i.forEach((v, k) => {
        for (let x = 0; x < 3; x++) pos[k * 3 + x] = d.p[v * 3 + x] / 1000
        c.lerpColors(cDeep, cBone, d.a[k] / 255).toArray(col, k * 3)
      })
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      g.setAttribute('color', new THREE.BufferAttribute(col, 3))
      g.computeVertexNormals()
      add(name, g, V()).position.fromArray(d.at).multiplyScalar(1 / 1000)
    }
  } else {
    const off = (pts) => pts.map(([x, y]) => [x + o.x, y + o.y])
    const eye = Array.from({ length: 8 }, (_, i) => [-0.44 + 0.082 * Math.cos((i * Math.PI) / 4), 0.1 + 0.082 * Math.sin((i * Math.PI) / 4)])
    const gill = [[-0.15, 0.15], [-0.205, 0], [-0.165, -0.17], [-0.128, -0.165], [-0.165, 0], [-0.115, 0.14]]
    add('Skull', plate(off([[0.02, 0.1], [-0.1, 0.27], [-0.3, 0.31], [-0.52, 0.22], [-0.72, 0.07], [-0.83, -0.035], [-0.7, -0.055], [-0.52, -0.075], [-0.36, -0.13], [-0.22, -0.27], [-0.06, -0.25], [0.03, -0.09]]), 0.24, 0.055, [off(eye), off(gill)]), o)
    add('Jaw', plate(off([[-0.8, -0.085], [-0.62, -0.105], [-0.44, -0.135], [-0.31, -0.2], [-0.3, -0.255], [-0.46, -0.235], [-0.66, -0.175], [-0.8, -0.125]]), 0.15, 0.025), o)
  }
  return fish
}

// Плаский силует із тих самих правил. Без three.js, працює будь-де, де є SVG.
export function fishSvg({ ribs, vertebrae = 15, detail = true }) {
  const sp = (t) => [-0.55 + 2.55 * t, 0.1 * Math.sin(t * Math.PI * 1.15) - 0.05 * t]
  const env = (t) => 0.62 * Math.sin(Math.PI * Math.min(1, (t + 0.1) ** 0.62)) ** 0.9 + 0.03
  const f = (n) => +(n * 100).toFixed(1)
  const poly = (pts, cls) => `<path class="${cls}" d="M${pts.map(([x, y]) => `${f(x)} ${f(-y)}`).join('L')}Z"/>`
  const wedge = (pts, w0, w1, cls) => { // клин уздовж ламаної
    const L = [], R = []
    pts.forEach(([x, y], i) => {
      const [ax, ay] = pts[Math.max(0, i - 1)], [bx, by] = pts[Math.min(pts.length - 1, i + 1)]
      const n = Math.hypot(bx - ax, by - ay), w = w0 + ((w1 - w0) * i) / (pts.length - 1)
      const nx = (-(by - ay) / n) * w, ny = ((bx - ax) / n) * w
      L.push([x + nx, y + ny]); R.unshift([x - nx, y - ny])
    })
    return poly([...L, ...R], cls)
  }
  let out = ''
  for (let i = 0; i < vertebrae; i++) {
    const h = 0.38 / vertebrae, r = 0.075 * (1 - (0.55 * i) / vertebrae)
    out += wedge([sp((i + 0.5) / vertebrae - h), sp((i + 0.5) / vertebrae + h)], r, r * 0.9, 'b')
  }
  ribs.forEach((rib, i) => {
    const t = 0.07 + (0.7 * i) / Math.max(1, ribs.length - 1), [x0, y0] = sp(t)
    for (const s of [1, -1]) {
      let x = x0, y = y0 + s * 0.04
      const pts = [[x, y]], len = env(t) / 5
      for (let k = 0; k < 5; k++) { const a = ((62 - 5.2 * k) * Math.PI) / 180; x += Math.cos(a) * len; y += s * Math.sin(a) * len; pts.push([x, y]) }
      out += wedge(pts, 0.036, 0.007, 'b')
      if (!detail) continue
      for (let n = s > 0 ? 0 : 1, m = 0; n < (rib.tasks ?? 0); n += 2, m++) {
        const [qx, qy] = pts[Math.min(4, 1 + m)], L = Math.min(0.2, env(t) * 0.36) * (1 - 0.12 * m)
        out += wedge([[qx, qy], [qx + L, qy - s * 0.12 * L]], 0.018, 0.004, n < (rib.done ?? 0) ? 'b' : 'g')
      }
    }
  })
  const [ex, ey] = sp(1)
  for (let i = 0; i < 6; i++) {
    const k = (i / 5) * 2 - 1, a = (48 * Math.PI * k) / 180 - 0.17, L = 0.4 + 0.2 * Math.abs(k)
    out += wedge([[ex, ey], [ex + Math.cos(a) * L, ey + Math.sin(a) * L]], 0.012, 0.05, 'b')
  }
  const o = ([x, y]) => [x - 0.55, y]
  out += poly([[0.02, 0.1], [-0.1, 0.27], [-0.3, 0.31], [-0.52, 0.22], [-0.72, 0.07], [-0.83, -0.035], [-0.7, -0.055], [-0.52, -0.075], [-0.36, -0.13], [-0.22, -0.27], [-0.06, -0.25], [0.03, -0.09]].map(o), 'b')
  out += poly([[-0.8, -0.085], [-0.62, -0.105], [-0.44, -0.135], [-0.31, -0.2], [-0.3, -0.255], [-0.46, -0.235], [-0.66, -0.175], [-0.8, -0.125]].map(o), 'b')
  out += poly(Array.from({ length: 8 }, (_, i) => o([-0.44 + 0.082 * Math.cos((i * Math.PI) / 4), 0.1 + 0.082 * Math.sin((i * Math.PI) / 4)])), 'h')
  out += poly([[-0.15, 0.15], [-0.205, 0], [-0.165, -0.17], [-0.128, -0.165], [-0.165, 0], [-0.115, 0.14]].map(o), 'h')
  return `<svg viewBox="-145 -72 412 144" role="img" aria-label="Риб'яча кістка цілі" style="--b:#e6dcc3;--g:#6b98a3;--h:#17303a"><style>.b{fill:var(--b)}.g{fill:var(--g)}.h{fill:var(--h)}</style>${out}</svg>`
}
