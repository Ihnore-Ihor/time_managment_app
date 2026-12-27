// Вікно у світ. Саме вирішує, чим малювати: об'ємом, пікселями чи пласко.
// Кожна дія доступна й без полотна: підписи є звичайними кнопками.
import { Component, Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type PointerEvent, type ReactNode } from 'react'
import type { Beat, Hit, Look, SeaData, Station, TimeOfDay } from './types.ts'
import { DAY, NIGHT, readPalette, type Palette } from './theme.ts'
import { NO_INSET, isTall, nearest, type Inset } from './stations.ts'
import { FlatSea } from './flat/FlatSea.tsx'
import { flatShapes } from './flat/layout.ts'
import type { CanvasProps, SeaHandle, View } from './volume/SeaCanvas.tsx'
import { t } from '../../lang/src/index.ts'

const load = () => import('./volume/index.ts')
const SeaCanvas = lazy(load) as ComponentType<CanvasProps>
/** Завантажити 3D наперед (у вільну мить), щоб воно було й без мережі. */
export const preloadVolume = () => load().then(() => undefined)

let gl: boolean | null = null
/** Чи дає браузер WebGL 2. Перевіряємо раз і одразу звільняємо контекст. */
export function hasWebGL(): boolean {
  if (gl !== null) return gl
  try {
    const c = document.createElement('canvas').getContext('webgl2')
    gl = !!c
    c?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch { gl = false }
  return gl
}

function useReduced() {
  const [on, set] = useState(() => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const m = matchMedia('(prefers-reduced-motion: reduce)'), f = () => set(m.matches)
    m.addEventListener('change', f); f()
    return () => m.removeEventListener('change', f)
  }, [])
  return on
}

export interface Label { id: string; name: string; note?: string }
export interface SeaProps {
  data: SeaData
  station: Station
  selected?: string | null
  /** Бажаний вигляд; типово за DESIGN.md вода піксельна, решта об'ємна. Плаский вмикається сам, якщо немає WebGL або ввімкнено зменшений рух. */
  look?: Look
  time?: TimeOfDay
  /** «Спокійний рух» із налаштувань програми; типово як у системі. */
  calm?: boolean
  onSelect?: (hit: Hit | null) => void
  onBeat?: (b: Beat, id?: string) => void
  /** Який вигляд справді на екрані й чому не той, що просили. */
  onLook?: (look: Look, why: 'asked' | 'no-webgl' | 'calm' | 'lost' | 'error') => void
  /** Підписи-кнопки. null прибирає їх; без цього поля вони складаються з даних. */
  labels?: Label[] | null
  /**
   * Чи живе море саме, без дотику: true, або поля, закриті вашими непрозорими панелями (там не малюємо).
   * Типово ні: тоді через 3 с після дотику 0 кадрів. Вимикайте, коли на екран не дивляться.
   */
  alive?: boolean | Partial<Inset>
  /** Місце, зайняте вашими панелями, у пікселях. */
  inset?: Partial<Inset>
  className?: string
  children?: ReactNode
}

const NOTE = (s: { planks: { state: string }[] }) => {
  const n = (k: string) => s.planks.filter((p) => p.state === k).length
  if (!s.planks.length) return t('порожньо', 'empty')
  if (n('done') === s.planks.length) return t('обшито', 'planked')
  return n('done') ? t(`${n('done')} з ${s.planks.length}`, `${n('done')} of ${s.planks.length}`) : n('plan') ? t('на аркуші', 'on the sheet') : t('задумано', 'imagined')
}
/** Типові підписи місця. */
export function labelsOf(d: SeaData, s: Station): Label[] {
  if (s === 'yard' && d.goal && !d.goal.launched) return d.goal.sections.map((q) => ({ id: q.id, name: q.name, note: NOTE(q) }))
  if (s === 'bone' && d.stuck && !d.stuck.pulled) return d.stuck.causes.map((c) => ({ id: c.id, name: c.name }))
  if (s === 'harbour') return (d.harbour ?? []).slice(-9).reverse().map((g) => ({ id: g.id, name: g.name }))
  return []
}
/** Опис для тих, хто не бачить полотна. */
export function describe(d: SeaData, s: Station): string {
  if (s === 'yard' && d.goal) return d.goal.launched ? t(`Човен «${d.goal.name}» на воді, на вітрилі риб'яча кістка`, `Boat “${d.goal.name}” afloat, a fishbone on its sail`) : t(`Човен «${d.goal.name}» на стапелі. ${d.goal.sections.map((q) => `${q.name}: ${NOTE(q)}`).join('. ')}`, `Boat “${d.goal.name}” on the slipway. ${d.goal.sections.map((q) => `${q.name}: ${NOTE(q)}`).join('. ')}`)
  if (s === 'bone' && d.stuck) return t(`Застрягла справа «${d.stuck.name}», причин: ${d.stuck.causes.length}`, `Stuck task “${d.stuck.name}”, possible reasons: ${d.stuck.causes.length}`)
  if (s === 'harbour') return t(`Гавань, завершених цілей: ${d.harbour?.length ?? 0}`, `Harbor, finished goals: ${d.harbour?.length ?? 0}`)
  if (s === 'deep') return t(`Вода, справ у ній: ${d.thoughts?.length ?? 0}`, `Water, tasks in it: ${d.thoughts?.length ?? 0}`)
  return d.closed ? t('Причал увечері, світиться лише вікно', 'The pier in the evening, only a window is lit') : t('Причал, човен чекає', 'The pier, a boat is waiting')
}
const KIND: Partial<Record<Station, Hit['kind']>> = { yard: 'section', bone: 'cause', harbour: 'boat', deep: 'thought' }

export function Sea({ data, station, selected = null, look = station === 'deep' ? 'pixel' : 'volume', time = 'night', calm, onSelect, onBeat, onLook, labels, alive = false, inset, className, children }: SeaProps) {
  const root = useRef<HTMLDivElement>(null)
  const reduced = useReduced()
  const still = calm ?? reduced
  const [broken, setBroken] = useState<'lost' | 'error' | null>(null)
  const webgl = look === 'flat' || hasWebGL()
  const why = look === 'flat' ? 'asked' : !webgl ? 'no-webgl' : broken ?? (still ? 'calm' : 'asked')
  const real: Look = why === 'asked' ? look : 'flat'
  useEffect(() => { onLook?.(real, why) }, [real, why, onLook])

  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  useLayoutEffect(() => {
    const el = root.current!, f = () => setSize((o) => { const w = el.clientWidth, h = el.clientHeight; return o && o.w === w && o.h === h ? o : { w, h } })
    f()
    const r = new ResizeObserver(f); r.observe(el)
    return () => r.disconnect()
  }, [])

  const [palette, setPalette] = useState<Palette>(time === 'day' ? DAY : NIGHT)
  useLayoutEffect(() => { // нова тема чи перекриті --sea-* змінні
    const f = () => setPalette((o) => { const n = readPalette(root.current, time === 'day' ? DAY : NIGHT); return JSON.stringify(n) === JSON.stringify(o) ? o : n })
    f()
    const m = new MutationObserver(f); m.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] })
    return () => m.disconnect()
  }, [time])

  const list = labels === undefined ? labelsOf(data, station) : labels ?? []
  const tall = size ? isTall(size.w / size.h) : true
  const side = list.length > 0 && (station === 'yard' || station === 'bone')
  const col = size ? Math.min(tall ? 138 : 210, size.w * 0.38) : 0
  const [iT, iR, iB, iL] = [inset?.top ?? 0, inset?.right ?? 0, inset?.bottom ?? 0, inset?.left ?? 0]
  const pad = useMemo<Inset>(() => (iT || iR || iB || iL || side ? { top: iT, right: iR + (side ? col : 0), bottom: iB, left: iL } : NO_INSET), [iT, iR, iB, iL, side, col])

  const [cT, cR, cB, cL] = typeof alive === 'object' ? [alive.top ?? 0, alive.right ?? 0, alive.bottom ?? 0, alive.left ?? 0] : [0, 0, 0, 0], lives = !!alive && !still
  const live = useMemo<View | null>(() => (lives && size && size.w > cL + cR && size.h > cT + cB ? { x: cL, y: cT, w: size.w - cL - cR, h: size.h - cT - cB } : null), [lives, size, cT, cR, cB, cL])

  const handle = useRef<SeaHandle | null>(null)
  const setHandle = useCallback((h: SeaHandle | null) => { handle.current = h }, [])
  const [ready, setReady] = useState(false)
  useEffect(() => { if (real === 'flat') setReady(false) }, [real])
  const [spots, setSpots] = useState<{ id: string; x: number; y: number }[] | null>(null)
  const beat = useRef(onBeat); beat.current = onBeat
  const onB = useCallback((b: Beat, id?: string) => beat.current?.(b, id), [])

  const flatBox = size && { w: size.w - pad.left - pad.right, h: size.h - pad.top - pad.bottom }
  const showFlat = real === 'flat' || !ready
  const flat = useMemo(() => (flatBox && showFlat ? flatShapes(station, data, flatBox.w, flatBox.h) : null), [flatBox?.w, flatBox?.h, showFlat, station, data]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- рука ----------
  const touch = useRef<{ x: number; y: number; last: number; moved: boolean } | null>(null)
  const at = (e: PointerEvent) => { const r = root.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const }
  const onDown = (e: PointerEvent) => { if (e.button || (e.target as Element).closest('button,a,input')) return; const [x, y] = at(e); touch.current = { x, y, last: x, moved: false } }
  const onMove = (e: PointerEvent) => {
    const t = touch.current
    if (!t) return
    const [x, y] = at(e)
    if (!t.moved && Math.hypot(x - t.x, y - t.y) > 8) { t.moved = true; root.current!.setPointerCapture?.(e.pointerId) }
    if (t.moved) handle.current?.drag(x - t.last)
    t.last = x
  }
  const onUp = (e: PointerEvent) => {
    const t = touch.current
    touch.current = null
    if (!t) return
    if (t.moved) { handle.current?.release(); return }
    if (handle.current?.launching) { handle.current.skip(); return }
    const hit = !showFlat && handle.current ? handle.current.hit(t.x, t.y) : flat ? nearest(flat.shapes, t.x - pad.left, t.y - pad.top, 60) : null
    if (hit || selected) onSelect?.(hit && hit.id === selected ? null : hit)
  }
  const onCancel = () => { if (touch.current?.moved) handle.current?.release(); touch.current = null }

  const marks = showFlat ? flat?.anchors.map((a) => ({ id: a.id, x: a.x + pad.left, y: a.y + pad.top })) ?? null : spots
  const kind = KIND[station]
  return (
    <div ref={root} className={`sea${className ? ' ' + className : ''}`} data-look={real} data-station={station} data-ready={real === 'flat' || ready || undefined} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onCancel}>
      <div className="sea-view" role="img" aria-label={describe(data, station)} style={{ background: palette.deep }}>
        {size && flatBox && size.w > 0 && size.h > 0 && <>
          {showFlat && <div className="sea-pad" style={{ background: palette.shallow }}><FlatFull data={data} station={station} selected={selected} palette={palette} size={size} pad={pad} /></div>}
          {real !== 'flat' && <Guard onError={() => setBroken('error')}><Suspense fallback={null}>
            <SeaCanvas live={live} data={data} station={station} selected={selected} look={real} palette={palette} still={still} inset={pad} width={size.w} height={size.h} pixel={size.w < 700 ? 3 : 4}
              onHandle={setHandle} onAnchors={setSpots} onBeat={onB} onLost={() => setBroken('lost')} onReady={() => setReady(true)} />
          </Suspense></Guard>}
        </>}
      </div>
      {size && kind && list.length > 0 && <Labels list={list} marks={marks} side={side} across={!tall && station === 'bone'} col={col} size={size} pad={pad} right={iR} selected={selected} onPick={(id) => onSelect?.(id === selected ? null : { kind, id })} />}
      {children}
    </div>
  )
}

/** SVG малюється на весь екран, але його середина стоїть там, де лишилось вільне місце. */
function FlatFull({ size, pad, ...p }: { data: SeaData; station: Station; selected: string | null; palette: Palette; size: { w: number; h: number }; pad: Inset }) {
  return <FlatSea {...p} width={size.w} height={size.h} inner={{ x: pad.left, y: pad.top, w: size.w - pad.left - pad.right, h: size.h - pad.top - pad.bottom }} />
}

/** Збій 3D не має валити програму: показуємо плаский вигляд. */
class Guard extends Component<{ onError(): void; children: ReactNode }, { bad: boolean }> {
  state = { bad: false }
  static getDerivedStateFromError() { return { bad: true } }
  componentDidCatch() { this.props.onError() }
  render() { return this.state.bad ? null : this.props.children }
}

function Labels({ list, marks, side, across, col, size, pad, right, selected, onPick }: { list: Label[]; marks: { id: string; x: number; y: number }[] | null; side: boolean; across: boolean; col: number; size: { w: number; h: number }; pad: Inset; right: number; selected: string | null; onPick(id: string): void }) {
  const H = 48
  if (!side) { // підписи-вимпели над предметами; де тісно, підіймаються один над одним
    const put: { l: Label; x: number; y: number; w: number; m: { x: number; y: number } }[] = []
    for (const l of [...list].sort((a, b) => (marks?.find((q) => q.id === b.id)?.y ?? 0) - (marks?.find((q) => q.id === a.id)?.y ?? 0))) {
      const m = marks?.find((q) => q.id === l.id)
      if (!m) continue
      const w = Math.min(200, Math.max(56, l.name.length * 9.2 + 28)), top = pad.top + H + 6, low = size.h - pad.bottom - 8
      const lx = pad.left + w / 2 + 6, rx = size.w - right - w / 2 - 6, x0 = Math.min(rx, Math.max(lx, m.x)), y0 = Math.max(top, Math.min(low, m.y - 14))
      let x = x0, y = y0, best = Infinity // найближче вільне місце довкола щогли
      for (const cx of [x0, lx, rx, (lx + rx) / 2]) for (let cy = top; cy <= low; cy += 6) {
        const cost = Math.abs(cx - x0) * 0.8 + Math.abs(cy - y0) * (cy > y0 ? 1.5 : 1)
        if (cost < best && !put.some((o) => Math.abs(o.x - cx) < (o.w + w) / 2 + 4 && Math.abs(o.y - cy) < H + 4)) { best = cost; x = cx; y = cy }
      }
      put.push({ l, x, y, w, m })
    }
    return <>
      <svg className="sea-lines" width={size.w} height={size.h} aria-hidden="true">{put.map(({ l, x, y, m }) => <polyline key={l.id} data-on={selected === l.id || undefined} points={`${m.x},${m.y} ${Math.min(x + 20, Math.max(x - 20, m.x))},${y - 4}`} />)}</svg>
      <ul className="sea-labels" data-free>{list.map((l) => {
        const p = put.find((q) => q.l.id === l.id)
        return <li key={l.id} data-id={l.id} style={p ? { transform: `translate(${Math.round(p.x)}px, ${Math.round(p.y - H)}px) translate(-50%)` } : { opacity: 0, pointerEvents: 'none' }}><button type="button" aria-pressed={selected === l.id} onClick={() => onPick(l.id)}><b>{l.name}</b>{l.note && <span>{l.note}</span>}</button></li>
      })}</ul>
    </>
  }
  // стовпчик праворуч у порядку згори вниз, з лінією до предмета
  const ys = new Map(marks?.map((m) => [m.id, m]) ?? [])
  const order = [...list].sort((a, b) => (ys.get(a.id)?.y ?? 0) - (ys.get(b.id)?.y ?? 0))
  const sorted = marks && !across ? order : list, top = pad.top + 10, free = size.h - pad.bottom - top - 10, step = Math.min(free / sorted.length, 104), y0 = across ? top : top + (free - step * sorted.length) / 2
  const x = size.w - right - col + 6
  return <>
    {marks && <svg className="sea-lines" width={size.w} height={size.h} aria-hidden="true">{sorted.map((l, i) => { const m = ys.get(l.id); if (!m) return null; const y = y0 + step * (i + 0.5); return <g key={l.id} data-on={selected === l.id || undefined}><polyline points={`${m.x},${m.y} ${x - 14},${y} ${x},${y}`} /><rect x={m.x - 3} y={m.y - 3} width={6} height={6} /></g> })}</svg>}
    <ul className="sea-labels" data-side>{sorted.map((l, i) => <li key={l.id} data-id={l.id} style={{ left: x, top: y0 + step * i, width: col - 12, height: step }}><button type="button" style={{ minHeight: Math.min(H, step - 2), maxHeight: step - 2 }} data-lines={step >= 67 || (!l.note && step >= 54) ? 2 : 1} title={step < 104 ? l.name : undefined} aria-pressed={selected === l.id} onClick={() => onPick(l.id)}><b>{l.name}</b>{l.note && <span hidden={step < 54}>{l.note}</span>}</button></li>)}</ul>
  </>
}
