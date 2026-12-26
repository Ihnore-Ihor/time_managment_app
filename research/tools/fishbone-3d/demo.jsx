// Технічна проба обраного набору: React + react-three-fiber + кістка з коду.
// Це не дизайн-концепція. Перевіряє: малювання лише за потреби, один полотно,
// зменшення руху, перехід на плаский вигляд, коли WebGL немає або він зник.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { buildFish, fishSvg } from './fishbone.js'
import { PARTS } from './skull.js'

const PLAN = [4, 5, 3, 6, 4, 2]
const TOTAL = PLAN.reduce((a, b) => a + b)
const spread = (done) => PLAN.map((tasks) => { const d = Math.min(tasks, done); done -= d; return { tasks, done: d } })
window.__frames = 0

function Fish({ done, still }) {
  const { invalidate, size, camera } = useThree()
  const { fish, order, bone, ghost } = useMemo(() => {
    const all = PLAN.map((tasks) => ({ tasks, done: tasks }))
    const f = buildFish(THREE, { ribs: all, parts: PARTS })
    const none = buildFish(THREE, { ribs: PLAN.map((tasks) => ({ tasks, done: 0 })), parts: PARTS })
    const g = none.children.find((o) => o.name.startsWith('Task')).material
    const o = PLAN.flatMap((n, i) => Array.from({ length: n }, (_, k) => f.getObjectByName(`Task_${i + 1}_${k + 1}`)))
    return { fish: f, order: o, bone: f.children[0].material, ghost: g }
  }, [])
  const turn = useRef({ y: -0.25, x: 0.12, ty: -0.25, tx: 0.12 })
  const fly = useRef(null)
  const prev = useRef(done)

  useEffect(() => { camera.zoom = size.width / 4.2; camera.updateProjectionMatrix(); invalidate() }, [size, camera, invalidate])
  useEffect(() => {
    order.forEach((m, i) => { m.material = i < done ? bone : ghost })
    if (!still && done > prev.current) fly.current = { m: order[done - 1], home: order[done - 1].position.clone(), t: 0 }
    prev.current = done
    invalidate()
  }, [done, still, order, bone, ghost, invalidate])
  // fiber не звільняє <primitive>, це робить той, хто його створив
  useEffect(() => () => { fish.traverse((o) => o.geometry?.dispose()); bone.dispose(); ghost.dispose() }, [fish, bone, ghost])
  useEffect(() => {
    let last = null
    const el = document.getElementById('stage')
    const down = (e) => { last = [e.clientX, e.clientY]; el.setPointerCapture(e.pointerId) }
    const move = (e) => {
      if (!last) return
      const t = turn.current
      t.ty = THREE.MathUtils.clamp(t.ty + (e.clientX - last[0]) * 0.006, -1.2, 1.2)
      t.tx = THREE.MathUtils.clamp(t.tx + (e.clientY - last[1]) * 0.004, -0.5, 0.7)
      last = [e.clientX, e.clientY]; invalidate()
    }
    const up = () => { last = null }
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
    return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up) }
  }, [invalidate])

  useFrame((_, dt) => {
    window.__frames++
    dt = Math.min(dt, 1 / 30)
    const t = turn.current
    const k = still ? 1 : 1 - Math.exp(-dt * 12)
    t.y += (t.ty - t.y) * k; t.x += (t.tx - t.x) * k
    let busy = Math.abs(t.ty - t.y) + Math.abs(t.tx - t.x) > 0.0005
    let kick = 0
    const f = fly.current
    if (f) { // кісточка прилітає, стає на місце, скелет коротко здригається
      f.t += dt
      const u = Math.min(1, f.t / 0.28), e = 1 - (1 - u) ** 3
      f.m.position.copy(f.home).add(new THREE.Vector3(0.5 * (1 - e), 0.35 * (1 - e), 1.4 * (1 - e)))
      f.m.scale.setScalar(1 + 1.6 * (1 - e))
      const after = f.t - 0.24
      if (after > 0) kick = Math.sin(after * 38) * Math.exp(-after * 9) * 0.035
      if (f.t > 0.9) { f.m.position.copy(f.home); f.m.scale.setScalar(1); fly.current = null; kick = 0 } else busy = true
    }
    fish.rotation.set(t.x, t.y, kick)
    if (busy) invalidate()
  })
  return <primitive object={fish} position={[-0.55, 0, 0]} />
}

function App() {
  const [done, setDone] = useState(9)
  const [flat, setFlat] = useState(false)
  const [still, setStill] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const m = matchMedia('(prefers-reduced-motion: reduce)'), f = () => setStill(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  const created = useCallback(({ gl }) => gl.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setFlat(true) }), [])
  const svg = useMemo(() => ({ __html: fishSvg({ ribs: spread(done) }) }), [done])
  const flatView = <div className="flat" dangerouslySetInnerHTML={svg} />
  return (
    <main>
      <div id="stage" role="img" aria-label={`Кістка: зроблено ${done} із ${TOTAL}`}>
        {flat ? flatView : (
          <Canvas flat orthographic frameloop="demand" dpr={[1, 2]} camera={{ position: [0, 0, 10], near: 0.1, far: 30 }} fallback={flatView} onCreated={created}
            gl={{ antialias: true, powerPreference: 'low-power' }}>
            <color attach="background" args={['#17303a']} />
            <hemisphereLight args={['#c4d2cc', '#1b3038', 2]} />
            <directionalLight color="#ffe3b8" intensity={2.8} position={[-3, 5, 4]} />
            <Fish done={done} still={still} />
          </Canvas>
        )}
      </div>
      <p aria-live="polite">Зроблено {done} із {TOTAL}</p>
      <div className="row">
        <button onClick={() => setDone((d) => (d < TOTAL ? d + 1 : 0))}>{done < TOTAL ? 'Поставити кісточку' : 'Почати знову'}</button>
        <button onClick={() => setFlat((f) => !f)}>{flat ? 'Показати об’ємну' : 'Показати пласку'}</button>
      </div>
      <p className="note">Потягни рибу, щоб повернути. Це технічна проба, а не вигляд майбутньої програми.</p>
    </main>
  )
}
createRoot(document.getElementById('app')).render(<App />)
