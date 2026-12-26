// Запускається у браузері: чи прибирає світ усе за собою у відеопам'яті.
import * as THREE from 'three'
import { World } from '../src/volume/index.ts'
import { NIGHT } from '../src/theme.ts'
import { MANY, SEA, finished } from '../demo/data.ts'
const gl = new THREE.WebGLRenderer(), out: number[][] = []
gl.setSize(200, 300)
for (let i = 0; i < 4; i++) {
  const w = new World(NIGHT, i % 2 ? 'pixel' : 'volume'); w.resize(200, 300)
  for (const d of [SEA, MANY, { ...SEA, goal: finished(SEA.goal!), thoughts: [], harbour: [] }]) for (const s of ['yard', 'harbour', 'bone'] as const) { w.set(d, { station: s, selected: null }, true); w.update(0.016); gl.render(w.scene, w.camera) }
  const m = [gl.info.memory.geometries, gl.info.memory.textures, gl.info.programs!.length]
  w.dispose(); out.push([...m, gl.info.memory.geometries, gl.info.memory.textures, gl.info.programs!.length])
}
;(window as unknown as { leak: number[][] }).leak = out
