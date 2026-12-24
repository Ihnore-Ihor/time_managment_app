// Геометрія світу: розпакування моделей із Blender і власний будівник граней.
// Кожна вершина має колір (rgb), затінення щілин і вид світіння.
import * as THREE from 'three'
import type { Palette } from '../theme.ts'
import { MATERIALS, MODELS } from './models.ts'

export type V3 = [number, number, number]
const GLOW: Record<string, number> = { lamp: 1, window: 2, beacon: 3 }
const SCALE = 2000

function bytes(b64: string) {
  const s = atob(b64), a = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i)
  return a.buffer
}

function finish(pos: Float32Array, idx: Uint16Array | Uint32Array, names: (i: number) => string, ao: (i: number) => number, pal: Palette) {
  const n = pos.length / 3, col = new Float32Array(n * 3), aux = new Float32Array(n * 2)
  const cache = new Map<string, THREE.Color>()
  for (let i = 0; i < n; i++) {
    const m = names(i)
    let c = cache.get(m)
    if (!c) cache.set(m, (c = new THREE.Color(pal.mats[m] ?? '#ff00ff')))
    c.toArray(col, i * 3)
    aux[i * 2] = ao(i)
    aux[i * 2 + 1] = GLOW[m] ?? 0
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setAttribute('aux', new THREE.BufferAttribute(aux, 2))
  g.setIndex(new THREE.BufferAttribute(idx, 1))
  g.computeBoundingSphere()
  return g
}

/** Модель із Blender за назвою. */
export function model(name: string, pal: Palette): THREE.BufferGeometry {
  const m = MODELS[name]
  if (!m) throw new Error(`Немає моделі ${name}`)
  const buf = bytes(m.d)
  const p = new Int16Array(buf, 0, m.v * 3), i = new Uint16Array(buf, m.v * 6, m.t * 3)
  const mat = new Uint8Array(buf, m.v * 6 + m.t * 6, m.v), ao = new Uint8Array(buf, m.v * 7 + m.t * 6, m.v)
  return finish(Float32Array.from(p, (x) => x / SCALE), i.slice(), (k) => MATERIALS[mat[k]], (k) => Math.min(1, ao[k] / 240), pal)
}

/** Збирач граней: для всього, що залежить від даних. */
export class Builder {
  pos: number[] = []; idx: number[] = []; mat: string[] = []; ao: number[] = []

  vert(p: V3, mat: string, ao = 1) { this.pos.push(p[0], p[1], p[2]); this.mat.push(mat); this.ao.push(ao); return this.mat.length - 1 }
  quad(a: V3, b: V3, c: V3, d: V3, mat: string, ao: number | [number, number, number, number] = 1) {
    const s = typeof ao === 'number' ? [ao, ao, ao, ao] : ao
    const i = [a, b, c, d].map((p, k) => this.vert(p, mat, s[k]))
    this.idx.push(i[0], i[1], i[2], i[0], i[2], i[3])
    return this
  }
  tri(a: V3, b: V3, c: V3, mat: string, ao = 1) {
    this.idx.push(this.vert(a, mat, ao), this.vert(b, mat, ao), this.vert(c, mat, ao))
    return this
  }
  /** Брусок між точками; up задає напрям висоти. */
  beam(a: V3, b: V3, w: number, h: number, mat: string, up: V3 = [0, 1, 0], ao = 1) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A).normalize()
    let s = d.clone().cross(new THREE.Vector3(...up))
    if (s.length() < 1e-4) s = d.clone().cross(new THREE.Vector3(0, 0, 1))
    s.normalize()
    const u = s.clone().cross(d).normalize()
    const at = (o: THREE.Vector3, x: number, y: number) => o.clone().addScaledVector(s, (x * w) / 2).addScaledVector(u, (y * h) / 2).toArray() as V3
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const
    const P = c.map(([x, y]) => at(A, x, y)), Q = c.map(([x, y]) => at(B, x, y))
    for (let i = 0; i < 4; i++) { const n = (i + 1) % 4; this.quad(P[i], P[n], Q[n], Q[i], mat, ao) }
    this.quad(P[3], P[2], P[1], P[0], mat, ao)
    this.quad(Q[0], Q[1], Q[2], Q[3], mat, ao)
    return this
  }
  /** Гранована трубка за точками. */
  tube(pts: V3[], r: number[], sides: number, mat: string, ao: (u: number) => number = () => 1, squash = 1) {
    const P = pts.map((p) => new THREE.Vector3(...p))
    const ref = new THREE.Vector3(0, 0, 1), rings: V3[][] = []
    P.forEach((p, k) => {
      const d = P[Math.min(k + 1, P.length - 1)].clone().sub(P[Math.max(0, k - 1)]).normalize()
      if (Math.abs(d.dot(ref)) > 0.95) ref.set(0, 1, 0)
      const s = d.clone().cross(ref).normalize(), u = s.clone().cross(d).normalize()
      rings.push(Array.from({ length: sides }, (_, i) => {
        const a = (2 * Math.PI * i) / sides
        return p.clone().addScaledVector(s, Math.cos(a) * r[k]).addScaledVector(u, Math.sin(a) * r[k] * squash).toArray() as V3
      }))
    })
    for (let k = 1; k < rings.length; k++) {
      const u0 = ao((k - 1) / (rings.length - 1)), u1 = ao(k / (rings.length - 1))
      for (let i = 0; i < sides; i++) { const n = (i + 1) % sides; this.quad(rings[k - 1][i], rings[k - 1][n], rings[k][n], rings[k][i], mat, [u0, u0, u1, u1]) }
    }
    const cap = (R: V3[], flip: boolean, a: number) => { for (let i = 1; i < sides - 1; i++) flip ? this.tri(R[0], R[i + 1], R[i], mat, a) : this.tri(R[0], R[i], R[i + 1], mat, a) }
    cap(rings[0], true, ao(0)); cap(rings[rings.length - 1], false, ao(1))
    return this
  }
  get triangles() { return this.idx.length / 3 }
  build(pal: Palette) {
    const big = this.mat.length > 65535
    return finish(Float32Array.from(this.pos), big ? Uint32Array.from(this.idx) : Uint16Array.from(this.idx), (i) => this.mat[i], (i) => this.ao[i], pal)
  }
}
