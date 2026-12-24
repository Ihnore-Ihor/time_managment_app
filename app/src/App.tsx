import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { running } from '@app/rules'
import { app, useApp, type Over } from './data/app.ts'
import { Bar } from './bar/Bar.tsx'
import { CardSheet, Forgot, GoalSheet, Sort } from './over/Cards.tsx'
import { Evening, Focus, Launch, Low, Stuck, Welcome } from './over/Full.tsx'
import { Review } from './over/Review.tsx'
import { Help, Settings } from './over/Settings.tsx'
import { Start } from './over/Start.tsx'
import { Sheet, tops } from './sheet/Sheet.tsx'
import { Slip } from './ui/bits.tsx'
import { Water } from './water/Water.tsx'
import { sides, Yard } from './yard/Yard.tsx'

/** Екрани, за якими видно верф: аркуш і вода тоді розступаються. */
const SCENE = new Set<Over['k']>(['evening', 'launch', 'stuck', 'welcome', 'start'])
const FULL = new Set<Over['k']>([...SCENE, 'low'])

function Overlay({ over }: { over: Over }) {
  switch (over.k) {
    case 'start': return <Start />
    case 'low': return <Low over={over} />
    case 'stuck': return <Stuck id={over.id} />
    case 'evening': return <Evening />
    case 'launch': return <Launch id={over.id} />
    case 'welcome': return <Welcome />
    case 'review': return <Review />
    case 'sort': return <Sort />
    case 'settings': return <Settings />
    case 'card': return <CardSheet key={over.id} id={over.id} />
    case 'goal': return <GoalSheet key={over.id ?? 'new'} id={over.id} />
    case 'forgot': return <Forgot key={over.id} id={over.id} />
    case 'help': return <Help />
  }
}

export function App() {
  const { view, ui, trouble, volatile, demo } = useApp(), root = useRef<HTMLDivElement>(null)
  const over = ui.over, focus = !over && !ui.small && running(view.world) !== null
  const full = focus || (!!over && FULL.has(over.k)), t = tops(ui), { sx, dw } = sides(ui.w)
  const [said, setSaid] = useState('')
  useEffect(() => app.on(e => { if (e.t === 'say') { setSaid(''); setTimeout(() => setSaid(e.text), 60) } }), [])
  useEffect(() => { if (ui.slip) setSaid(ui.slip.text) }, [ui.slip])
  useKeys()

  // Клаптик «Повернути» стоїть над смужкою дій, хоч яка вона заввишки.
  useLayoutEffect(() => {
    const bar = root.current?.querySelector<HTMLElement>('.bar')
    if (!bar) return
    const f = () => root.current?.style.setProperty('--bar', ui.bar ? `${bar.offsetHeight}px` : '0px')
    f()
    const r = new ResizeObserver(f); r.observe(bar)
    return () => r.disconnect()
  }, [ui.bar])

  return (
    <div
      id="app" ref={root} data-mode={ui.mode} data-place={ui.place} data-over={over && SCENE.has(over.k) ? over.k : undefined}
      style={{ '--top': `${t.yard}px`, '--wat': `${t.water}px`, '--peek': ui.mode === 'desk' ? '0px' : '62px', '--sx': `${sx}px`, '--dw': `${dw}px` }}
    >
      <Yard inert={full && over?.k !== 'stuck'} />
      <Sheet inert={full} />
      <Water inert={full} />
      <Bar inert={full} />
      {!over && !focus && <Slip />}
      {focus && <Focus />}
      {over && <Overlay over={over} />}
      {(trouble || (volatile && !demo)) && !over && <Trouble hard={!!trouble} />}
      <p className="sr" role="status" aria-live="polite">{said}</p>
    </div>
  )
}

/** Пристрій не зберігає: сказати одразу, а не тоді, коли все зникне. */
function Trouble({ hard }: { hard: boolean }) {
  const [off, setOff] = useState(false)
  if (off && !hard) return null
  return (
    <div className="alarm" role="alert">
      <p>{hard ? 'Останню зміну не записано на пристрій: місце скінчилось або браузер не дає писати.' : 'Це вікно нічого не збереже після закриття. Відкрий програму у звичайному.'}</p>
      <div>{hard && <button type="button" onClick={() => void app.db.retry()}>Спробувати ще</button>}<button type="button" onClick={() => (hard ? app.over({ k: 'settings' }) : setOff(true))}>{hard ? 'Забрати копію' : 'Зрозуміло'}</button></div>
    </div>
  )
}

function useKeys(): void {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement, typing = el.matches?.('input, textarea, select, [contenteditable]')
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyZ' && !typing) { e.preventDefault(); app.undoLast(); return }
      if (e.key === 'Escape') { if (!document.querySelector('dialog[open]') && app.back()) e.preventDefault(); return }
      if (typing || e.ctrlKey || e.metaKey || e.altKey || app.ui.over || document.querySelector('.focus')) return
      // За місцем на клавіатурі, а не за літерою: розкладка може бути українська.
      const go = { KeyN: () => { if (app.ui.mode !== 'desk') app.go('sea'); app.ring({ t: 'focus-input' }) }, Digit1: () => app.go('sea'), Digit2: () => app.go('day'), Digit3: () => app.go('yard') }[e.code]
      if (go) { e.preventDefault(); go() } else if (e.key === '?' || (e.shiftKey && e.code === 'Slash')) { e.preventDefault(); app.over({ k: 'help' }) }
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
}
