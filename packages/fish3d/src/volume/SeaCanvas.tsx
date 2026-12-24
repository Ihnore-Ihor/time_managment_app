import { useEffect, useRef, useState } from 'react'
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

function Driver(p: CanvasProps) {
  const { size, invalidate, gl } = useThree()
  const [world, setWorld] = useState<World | null>(null)
  const cb = useRef(p); cb.current = p
  const steady = useRef(false)

  // Світ створює й прибирає ефект, тому подвійний запуск у StrictMode нічого не ламає
  useEffect(() => {
    const w = new World(p.palette, p.look)
    w.onBeat = (b, id) => cb.current.onBeat(b, id)
    setWorld(w)
    const h: SeaHandle = {
      hit: (x, y) => w.hit(x, y), shapes: () => w.shapes(), skip: () => { w.skip(); invalidate() },
      drag: (d) => { w.drag(d); invalidate() }, release: () => { w.release(); invalidate() },
      get launching() { return w.launching },
    }
    cb.current.onHandle(h)
    return () => { cb.current.onHandle(null); setWorld(null); w.dispose() }
  }, [p.palette, p.look, invalidate])

  useEffect(() => { if (world) { steady.current = false; world.resize(size.width, size.height, p.inset); invalidate() } }, [world, size.width, size.height, p.inset, invalidate])
  useEffect(() => { if (world) { steady.current = false; world.set(p.data, { station: p.station, selected: p.selected }, p.still); invalidate() } }, [world, p.data, p.station, p.selected, p.still, invalidate])
  useEffect(() => {
    let alive = true
    const el = gl.domElement, lost = (e: Event) => { e.preventDefault(); if (alive) cb.current.onLost() }
    el.addEventListener('webglcontextlost', lost)
    return () => { alive = false; el.removeEventListener('webglcontextlost', lost) }
  }, [gl])

  const first = useRef(true)
  useFrame((_, dt) => { // пріоритет 1: малюємо самі, лише коли світ змінився
    if (!world) return
    const busy = world.update(dt)
    gl.render(world.scene, world.camera)
    if (first.current) { first.current = false; cb.current.onReady() }
    if (world.steady !== steady.current) { steady.current = world.steady; cb.current.onAnchors(world.steady ? world.anchors() : null) }
    if (busy) invalidate()
  }, 1)
  return null
}

export default function SeaCanvas(p: CanvasProps) {
  const px = p.look === 'pixel'
  return (
    <Canvas key={p.look} flat frameloop="demand" dpr={px ? 1 / p.pixel : [1, 2]} style={{ position: 'absolute', inset: 0, imageRendering: px ? 'pixelated' : undefined }}
      gl={{ antialias: !px, powerPreference: 'low-power', alpha: false }} events={undefined} resize={{ scroll: false, debounce: { scroll: 0, resize: 60 } }}>
      <Driver {...p} />
    </Canvas>
  )
}
