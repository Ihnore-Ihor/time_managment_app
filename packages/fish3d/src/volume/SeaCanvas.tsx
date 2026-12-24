import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import type { Beat, Hit, Look, SeaData, Station } from '../types.ts'
import type { Palette } from '../theme.ts'
import type { Inset, Shape } from '../stations.ts'
import { World } from './world.ts'

/** Що сцена вміє ззовні: дотик, поворот рукою, пропуск видовища. */
export interface SeaHandle {
  hit(x: number, y: number): Hit | null
  shapes(): Shape<Hit>[]
  drag(dx: number): void
  release(): void
  skip(): void
  readonly launching: boolean
}
export interface CanvasProps {
  data: SeaData; station: Station; selected: string | null; look: Look; palette: Palette; still: boolean; inset: Inset; pixel: number
  onHandle(h: SeaHandle | null): void
  onAnchors(a: { id: string; x: number; y: number }[] | null): void
  onBeat(b: Beat, id?: string): void
  onLost(): void
  onReady(): void
}

/** Згладжування лише для об'єму: пікселям воно розмиває краї, тому полотно саме його не має. */
class Smooth {
  private rt: THREE.WebGLRenderTarget | null = null
  private size = new THREE.Vector2()
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null } }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'uniform sampler2D t; varying vec2 v; void main(){ gl_FragColor = vec4(texture2D(t, v).rgb, 1.); }' })
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat)
  render(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    const s = gl.getDrawingBufferSize(this.size)
    if (!this.rt || this.rt.width !== s.x || this.rt.height !== s.y) { this.rt?.dispose(); this.rt = new THREE.WebGLRenderTarget(s.x, s.y, { samples: 4, stencilBuffer: false }); this.mat.uniforms.t.value = this.rt.texture }
    gl.setRenderTarget(this.rt); gl.render(scene, camera)
    gl.setRenderTarget(null); gl.render(this.quad, this.cam)
  }
  drop() { this.rt?.dispose(); this.rt = null }
  dispose() { this.drop(); this.mat.dispose(); this.quad.geometry.dispose() }
}

function Driver(p: CanvasProps & { onPixel(on: boolean): void }) {
  const { size, invalidate, gl } = useThree()
  const [world, setWorld] = useState<World | null>(null)
  const cb = useRef(p); cb.current = p
  const steady = useRef(false)

  // Світ створює й прибирає ефект, тому подвійний запуск у StrictMode нічого не ламає
  useEffect(() => {
    const w = new World(p.palette, cb.current.look)
    w.onBeat = (b, id) => cb.current.onBeat(b, id)
    setWorld(w)
    const h: SeaHandle = {
      hit: (x, y) => w.hit(x, y), shapes: () => w.shapes(), skip: () => { w.skip(); invalidate() },
      drag: (d) => { w.drag(d); invalidate() }, release: () => { w.release(); invalidate() },
      get launching() { return w.launching },
    }
    cb.current.onHandle(h)
    return () => { cb.current.onHandle(null); setWorld(null); w.dispose() }
  }, [p.palette, invalidate])

  useEffect(() => { if (world) { steady.current = false; world.resize(size.width, size.height, p.inset); invalidate() } }, [world, size.width, size.height, p.inset, invalidate])
  useEffect(() => { if (world) { steady.current = false; world.set(p.data, { station: p.station, selected: p.selected }, p.still); world.setLook(p.look); invalidate() } }, [world, p.look, p.data, p.station, p.selected, p.still, invalidate])
  useEffect(() => {
    let alive = true
    const el = gl.domElement, lost = (e: Event) => { e.preventDefault(); if (alive) cb.current.onLost() }
    el.addEventListener('webglcontextlost', lost)
    return () => { alive = false; el.removeEventListener('webglcontextlost', lost) }
  }, [gl])

  const first = useRef(true), smooth = useRef<Smooth | null>(null), pixel = useRef(p.look === 'pixel')
  useEffect(() => () => { smooth.current?.dispose(); smooth.current = null }, [])
  useFrame((_, dt) => { // пріоритет 1: малюємо самі, лише коли світ змінився
    if (!world) return
    const busy = world.update(dt)
    if (world.pixel !== pixel.current) { pixel.current = world.pixel; cb.current.onPixel(world.pixel) } // роздільність зміниться наступним кадром
    if (world.pixel) { smooth.current?.drop(); gl.setRenderTarget(null); gl.render(world.scene, world.camera) }
    else (smooth.current ??= new Smooth()).render(gl, world.scene, world.camera)
    if (first.current) { first.current = false; cb.current.onReady() }
    if (world.steady !== steady.current) { steady.current = world.steady; cb.current.onAnchors(world.steady ? world.anchors() : null) }
    if (busy) invalidate()
  }, 1)
  return null
}

export default function SeaCanvas(p: CanvasProps) {
  const [px, setPx] = useState(p.look === 'pixel')
  return (
    <Canvas flat frameloop="demand" dpr={px ? 1 / p.pixel : [1, 2]} style={{ position: 'absolute', inset: 0, imageRendering: px ? 'pixelated' : undefined }}
      gl={{ antialias: false, powerPreference: 'low-power', alpha: false }} events={undefined} resize={{ scroll: false, debounce: { scroll: 0, resize: 60 } }}>
      <Driver {...p} onPixel={setPx} />
    </Canvas>
  )
}
