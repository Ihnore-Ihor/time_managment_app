import { useEffect, useRef } from 'react'
import { Mesh, OrthographicCamera, PlaneGeometry, ShaderMaterial, Vector2, WebGLRenderTarget, WebGLRenderer, type Camera, type Scene } from 'three'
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
  data: SeaData; station: Station; selected: string | null; look: Look; palette: Palette; still: boolean; inset: Inset; pixel: number; width: number; height: number
  onHandle(h: SeaHandle | null): void
  onAnchors(a: { id: string; x: number; y: number }[] | null): void
  onBeat(b: Beat, id?: string): void
  onLost(): void
  onReady(): void
}

/** Згладжування лише для об'єму: пікселям воно розмиває краї, тому полотно саме його не має. */
class Smooth {
  private rt: WebGLRenderTarget | null = null
  private size = new Vector2()
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private mat = new ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null } }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'uniform sampler2D t; varying vec2 v; void main(){ gl_FragColor = vec4(texture2D(t, v).rgb, 1.); }' })
  private quad = new Mesh(new PlaneGeometry(2, 2), this.mat)
  render(gl: WebGLRenderer, scene: Scene, camera: Camera) {
    const s = gl.getDrawingBufferSize(this.size)
    if (!this.rt || this.rt.width !== s.x || this.rt.height !== s.y) { this.drop(); this.rt = new WebGLRenderTarget(s.x, s.y, { samples: 4, stencilBuffer: false }); this.mat.uniforms.t.value = this.rt.texture }
    gl.setRenderTarget(this.rt); gl.render(scene, camera)
    gl.setRenderTarget(null); gl.render(this.quad, this.cam)
  }
  drop() { this.rt?.dispose(); this.rt = null }
  dispose() { this.drop(); this.mat.dispose(); this.quad.geometry.dispose() }
}

/** Полотно, яке малює лише тоді, коли світ сказав, що змінився. */
class Stage {
  readonly canvas = document.createElement('canvas')
  private gl: WebGLRenderer
  private smooth = new Smooth()
  private raf = 0
  private last = 0
  private size = [0, 0, 1]
  private dirty = true
  world: World | null = null
  onFrame: () => void = () => {}

  constructor() {
    this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'
    this.gl = new WebGLRenderer({ canvas: this.canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'low-power' })
  }
  resize(w: number, h: number, pixel: number) { this.size = [w, h, pixel]; this.dirty = true; this.wake() }
  wake = () => { if (!this.raf) { this.last = 0; this.raf = requestAnimationFrame(this.frame) } }
  private frame = (t: number) => {
    this.raf = 0
    const w = this.world
    if (!w || !this.size[0]) return
    const busy = w.update(this.last ? (t - this.last) / 1000 : 1 / 60)
    this.last = t
    const [W, H, px] = this.size, ratio = w.pixel ? 1 / px : Math.min(2, devicePixelRatio || 1)
    if (this.dirty || this.gl.getPixelRatio() !== ratio) { this.dirty = false; this.gl.setPixelRatio(ratio); this.gl.setSize(W, H, false); this.canvas.style.imageRendering = w.pixel ? 'pixelated' : '' }
    if (w.pixel) { this.smooth.drop(); this.gl.setRenderTarget(null); this.gl.render(w.scene, w.camera) } else this.smooth.render(this.gl, w.scene, w.camera)
    this.onFrame()
    if (busy) this.raf = this.raf || requestAnimationFrame(this.frame)
  }
  dispose() {
    cancelAnimationFrame(this.raf); this.raf = -1
    this.smooth.dispose(); this.gl.dispose(); this.gl.forceContextLoss(); this.canvas.remove()
  }
}

export default function SeaCanvas(p: CanvasProps) {
  const host = useRef<HTMLDivElement>(null), stage = useRef<Stage | null>(null), cb = useRef(p)
  cb.current = p

  // Полотно створює сам ефект: повторний запуск у StrictMode дістає нове, а не втрачений контекст
  useEffect(() => {
    let s: Stage
    try { s = new Stage() } catch { cb.current.onLost(); return }
    const lost = (e: Event) => { e.preventDefault(); cb.current.onLost() }
    let first = true, steady = false
    s.canvas.addEventListener('webglcontextlost', lost)
    host.current!.append(s.canvas)
    s.onFrame = () => {
      if (first) { first = false; cb.current.onReady() }
      const w = s.world!
      if (w.steady !== steady || (w.steady && w.moved)) { steady = w.steady; w.moved = false; cb.current.onAnchors(steady ? w.anchors() : null) }
    }
    stage.current = s
    return () => { stage.current = null; s.canvas.removeEventListener('webglcontextlost', lost); s.dispose() }
  }, [])

  useEffect(() => {
    const s = stage.current
    if (!s) return
    const w = s.world = new World(p.palette, cb.current.look)
    w.onBeat = (b, id) => cb.current.onBeat(b, id)
    cb.current.onHandle({
      hit: (x, y) => w.hit(x, y), shapes: () => w.shapes(), skip: () => { w.skip(); s.wake() },
      drag: (d) => { w.drag(d); s.wake() }, release: () => { w.release(); s.wake() },
      get launching() { return w.launching },
    })
    return () => { cb.current.onHandle(null); s.world = null; w.dispose() }
  }, [p.palette])

  useEffect(() => { const s = stage.current; if (s?.world) { s.world.resize(p.width, p.height, p.inset); s.resize(p.width, p.height, p.pixel) } }, [p.palette, p.width, p.height, p.inset, p.pixel])
  useEffect(() => { const s = stage.current; if (s?.world) { s.world.set(p.data, { station: p.station, selected: p.selected }, p.still); s.world.setLook(p.look); s.wake() } }, [p.palette, p.look, p.data, p.station, p.selected, p.still])
  return <div ref={host} style={{ position: 'absolute', inset: 0 }} />
}
