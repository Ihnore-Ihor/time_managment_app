// Накопичує грані з кольорами в одну сітку: мало викликів малювання, гранований вигляд
import * as THREE from 'three'
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
export class Geo { // накопичує трикутники з кольорами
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
