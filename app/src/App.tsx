import { useCallback, useEffect, useState } from 'react'
import { running } from '@app/rules'
import { CardStage } from '@app/cards'
import { app, useApp, type Over } from './data/app.ts'
import { fitOf } from './data/cards.ts'
import { Bar } from './bar/Bar.tsx'
import { Coach } from './lesson/Coach.tsx'
import { Guide } from './guide/Guide.tsx'
import { Aboard, Forgot, GoalSheet, Nap } from './over/Cards.tsx'
import { CardSheet, Sort } from './over/Task.tsx'
import { Extra } from './over/Extra.tsx'
import { Evening, Focus, Launch, Low, Stuck, Welcome } from './over/Full.tsx'
import { Review } from './over/Review.tsx'
import { Settings } from './over/Settings.tsx'
import { Start } from './over/Start.tsx'
import { PEEK, Sheet, tops } from './sheet/Sheet.tsx'
import { useAlive } from './ui/alive.ts'
import { newsWords, Slip } from './ui/bits.tsx'
import { useTheme } from './ui/theme.ts'
import { onMove, Wire } from './ui/Wire.tsx'
import { Water } from './water/Water.tsx'
import { Back } from './over/Back.tsx'
import { sides, Yard } from './yard/Yard.tsx'
import { t } from '@app/lang'

/** Екрани, за якими видно верф: аркуш і вода тоді розступаються. */
const SCENE = new Set<Over['k']>(['evening', 'launch', 'stuck', 'welcome', 'start'])
const FULL = new Set<Over['k']>([...SCENE, 'low'])

function Overlay({ over }: { over: Over }) {
  switch (over.k) {
    case 'start': return <Start />
    case 'low': return <Low over={over} />
    case 'stuck': return <Stuck id={over.id} />
    case 'evening': return <Evening />
    case 'extra': return <Extra />
    case 'launch': return <Launch id={over.id} />
    case 'welcome': return <Welcome />
    case 'review': return <Review />
    case 'sort': return <Sort />
    case 'settings': return <Settings />
    case 'card': return <CardSheet key={over.id} id={over.id} slot={over.slot} row={over.row} />
    case 'goal': return <GoalSheet key={over.id ?? 'new'} id={over.id} />
    case 'nap': return <Nap key={over.id} id={over.id} />
    case 'back': return <Back at={over.at} file={over.file} stale={over.stale} />
    case 'aboard': return <Aboard key={over.id} id={over.id} />
    case 'forgot': return <Forgot key={over.id} id={over.id} />
    case 'help': return <Guide />
  }
}

export function App() {
  const look = useTheme(), fit = useCallback((id: string, zone: string) => (zone === 'day' ? fitOf(app.view, id, app.target) : null), [])
  return <CardStage motion={look.motion === 'auto' ? 'system' : look.motion} sound={{ enabled: look.sound }} fitOf={fit} onMove={onMove}><Wire /><Screens /></CardStage>
}

function Screens() {
  const { view, ui, trouble, volatile, demo } = useApp()
  const over = ui.over, focus = !over && !ui.small && running(view.world) !== null
  const full = focus || (!!over && FULL.has(over.k)), t = tops(ui), { sx, dw } = sides(ui.w)
  // Тло рухається лише там, де його видно й де воно не заважає: не за діалогом, не під таймером і не посеред навчання.
  const awake = useAlive(), scene = !!over && SCENE.has(over.k), alive = awake && !focus && !ui.lesson && (!over || scene)
  const [said, setSaid] = useState('')
  useEffect(() => app.on(e => { if (e.t === 'say') { setSaid(''); setTimeout(() => setSaid(e.text), 60) } }), [])
  useEffect(() => { if (ui.slip) setSaid(ui.slip.text) }, [ui.slip])
  // Посеред справи, вечора, навчання чи діалогу рядків немає: нова версія чекає, доки людина вернеться на аркуш.
  const free = !over && !focus && !ui.lesson, calls = free && !ui.slip && ui.news === 'call'
  useEffect(() => { if (calls) setSaid(newsWords()) }, [calls])
  useKeys()
  useEdges()

  return (
    <div
      id="app" data-mode={ui.mode} data-place={ui.place} data-over={scene ? over.k : undefined} data-sea={awake === null ? undefined : alive && !scene ? 'alive' : 'asleep'}
      style={{ '--top': `${t.yard}px`, '--wat': `${t.water}px`, '--peek': ui.mode === 'desk' ? '0px' : '62px', '--foot': ui.mode === 'desk' ? '0px' : `calc(${PEEK}px + var(--sab))`, '--w': `${ui.w}px`, '--h': `${ui.h}px`, '--sx': `${sx}px`, '--dw': `${dw}px` }}
    >
      <Yard inert={full && over?.k !== 'stuck'} alive={!!alive} />
      <Sheet inert={full} />
      <Water inert={full} alive={alive && !scene} />
      <Bar inert={full} />
      {free && <Slip />}
      {focus && <Focus />}
      {over && <Overlay over={over} />}
      {ui.lesson && <Coach />}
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
      <p>{hard ? t('Останню зміну не записано на пристрій: місце скінчилось або браузер не дає писати.', `The last change wasn't saved on this device: it's out of space or the browser won't allow writing.`) : t('Це вікно нічого не збереже після закриття. Відкрий програму у звичайному.', `This window won't keep anything once it's closed. Open the app in a regular one.`)}</p>
      <div>{hard && <button type="button" onClick={() => void app.db.retry()}>{t('Спробувати ще', 'Try again')}</button>}<button type="button" onClick={() => (hard ? app.over({ k: 'settings' }) : setOff(true))}>{hard ? t('Забрати копію', 'Save a backup') : t('Зрозуміло', 'Got it')}</button></div>
    </div>
  )
}

/** iPhone називає вирізи екрана вже після старту й без події resize. Місце програми від цього міняється, тож міряємо наново. */
function useEdges(): void {
  useEffect(() => {
    const seen = new ResizeObserver(() => app.measure())
    seen.observe(document.getElementById('app')!)
    return () => seen.disconnect()
  }, [])
}

function useKeys(): void {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement, typing = el.matches?.('input, textarea, select, [contenteditable]')
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyZ' && !typing) { e.preventDefault(); app.undoLast(); return }
      // Відкриту смужку дій закриває вона сама й повертає фокус на картку.
      if (e.key === 'Escape') { if (!e.defaultPrevented && !app.ui.bar && !document.querySelector('dialog[open]') && app.back()) e.preventDefault(); return }
      if (typing || e.ctrlKey || e.metaKey || e.altKey || app.ui.over || document.querySelector('.focus')) return
      // За місцем на клавіатурі, а не за літерою: розкладка може бути українська.
      const go = { KeyN: () => { if (app.ui.mode !== 'desk') app.go('sea'); app.ring({ t: 'focus-input' }) }, Digit1: () => app.go('sea'), Digit2: () => app.go('day'), Digit3: () => app.go('yard') }[e.code]
      if (go) { e.preventDefault(); go() } else if (e.key === '?' || (e.shiftKey && e.code === 'Slash')) { e.preventDefault(); app.over({ k: 'help' }) }
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
}
