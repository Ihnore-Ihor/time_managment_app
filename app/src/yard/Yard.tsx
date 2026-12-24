import { useEffect, useMemo, useRef, useState } from 'react'
import { dayState, forecastOf, goalDates, goalState, liveCards, type Card, type Goal, type Id, type View } from '@app/rules'
import { Sea, preloadVolume, type Beat, type Goal as Boat, type Hit, type Label, type SeaData, type Station } from '@promysel/fish3d'
import { Hull, useStage, useTarget } from '@app/cards'
import { app, dirsOf, goalsOf, placeOf, useApp } from '../data/app.ts'
import { boatOf, currentBoat, harbourOf } from '../data/sea.ts'
import { count, date, dur } from '../text.ts'
import { calm } from '../ui/motion.ts'
import { sound } from '../ui/sound.ts'
import { useTheme } from '../ui/theme.ts'
import { peekOf, tops } from '../sheet/Sheet.tsx'

export const CAUSES: { id: 'big' | 'unclear' | 'waiting' | 'unwanted' | 'needless'; name: string; act: string }[] = [
  { id: 'big', name: 'Завелика', act: 'Розпиляти' }, { id: 'unclear', name: 'Неясно, з чого почати', act: 'Записати перший крок' },
  { id: 'waiting', name: 'Чекаю на когось', act: 'Поставити на чекання' }, { id: 'unwanted', name: 'Не хочеться', act: 'Лише десять хвилин' },
  { id: 'needless', name: 'Уже не треба', act: 'Відпустити' },
]

const beat = (b: Beat) => { if (b === 'sail' || b === 'splash') sound.play(b); else if (b === 'section') sound.play('stack') }

/** Ширина води й аркуша на комп'ютері. */
export const sides = (w: number) => w < 1060 ? { sx: Math.round(w * 0.3), dw: Math.round(w * 0.47) } : ({ sx: Math.min(350, Math.max(268, Math.round(w * 0.235))), dw: Math.min(580, Math.max(430, Math.round(w * 0.385))) })

/** Верф: сцена на весь екран позаду аркуша й води. Те саме вікно показує вечір, спуск, розбір і Гавань. */
export function Yard({ inert }: { inert: boolean }) {
  const s = useApp(), { view, ui, world } = s, { theme } = useTheme(), over = ui.over
  const boat = ui.boat === 'harbour' ? 'harbour' : currentBoat(world, view, ui.boat), goal = boat && boat !== 'harbour' ? world.goals[boat] ?? null : null
  const desk = ui.mode === 'desk', open = ui.place === 'yard' || desk, full = over && ['evening', 'launch', 'stuck', 'welcome', 'start'].includes(over.k) ? over.k : null
  const { sx, dw } = sides(ui.w)
  const st = useMemo(() => dayState(view), [view])
  const stuck = over?.k === 'stuck' ? world.cards[over.id] : null
  const shownGoal = full === 'launch' && over?.k === 'launch' ? over.id : goal?.kind === 'goal' ? goal.id : null

  const station: Station = full === 'stuck' ? 'bone' : full === 'launch' ? 'yard' : full ? 'pier' : boat === 'harbour' ? 'harbour' : goal?.kind === 'goal' ? 'yard' : 'pier'
  const live = useMemo<SeaData>(() => ({
    goal: shownGoal ? steady(boatOf(view, shownGoal, full === 'launch')) : null,
    harbour: harbourOf(view),
    stuck: stuck ? { id: stuck.id, name: stuck.title, causes: CAUSES.map(c => ({ id: c.id, name: c.name })) } : null,
    load: st.capacity.min ? Math.min(0.6, st.loadMin / st.capacity.min) : 0, closed: full === 'evening',
  }), [view, shownGoal, full, stuck, st])
  const data = useFlight(useSame(live))

  const inset = full === 'evening' ? { bottom: Math.round(ui.h * (desk ? 0.3 : 0.42)) }
    : full === 'welcome' || full === 'start' ? { bottom: Math.round(ui.h * 0.5) }
      : full === 'launch' ? { bottom: Math.round(ui.h * 0.24) }
        : full === 'stuck' ? { top: 96, bottom: 84 }
          : desk ? { left: ui.place === 'yard' ? sx : sx + dw, top: 100, ...(ui.place === 'yard' ? { bottom: 100, right: ui.sec ? 394 : 14 } : { bottom: ui.sec ? Math.round(ui.h * 0.5) : 118, right: 14 }) }
            : ui.place === 'yard' ? { top: 84, bottom: (ui.sec ? Math.round(ui.h * 0.5) : 104) + peekOf(ui) }
              // Причал у вузькій смужці видно зблизька, до води: здалеку камера опинилась би за пагорбом.
              : station === 'pier' ? { top: -Math.round(ui.h * 0.13), bottom: Math.round(ui.h * 0.63) }
              : { bottom: ui.h - tops(ui).yard, right: Math.round(ui.w * 0.18), left: Math.round(ui.w * 0.18) }
  const labels: Label[] | null | undefined = full === 'stuck' ? CAUSES.map(c => ({ id: c.id, name: c.name, note: c.act })) : full || !open || ui.sec || (desk && ui.place !== 'yard' && ui.w - sx - dw < 260) ? null : station === 'yard' && goal ? sections(view, goal) : station === 'harbour' ? undefined : null

  const onSelect = (hit: Hit | null) => {
    if (full === 'stuck' && over?.k === 'stuck' && hit?.kind === 'cause') { sound.play('nail', { step: 1 }); app.stuck(over.id, hit.id as (typeof CAUSES)[number]['id']); return }
    if (full || !open) return
    if (hit?.kind === 'section') app.set({ sec: hit.id, bar: null, sel: null, ...(desk ? {} : { place: 'yard' as const }) })
    else if (hit?.kind === 'boat') app.over({ k: 'goal', id: hit.id })
    else app.set({ sec: null })
  }
  // Об'ємну сцену довантажуємо у вільну мить, щоб вона була й без мережі.
  useEffect(() => { const t = setTimeout(() => void preloadVolume().catch(() => {}), 2500); return () => clearTimeout(t) }, [])

  return (
    <section className="yard" aria-label="Верф: цілі" inert={inert}>
      <Sea className="scene" data={data} station={station} selected={full ? null : ui.sec} time={theme} calm={calm()} labels={labels} inset={inset} onSelect={onSelect} onBeat={beat} />
      {!full && <YardUi goal={goal} harbour={boat === 'harbour'} open={open} />}
    </section>
  )
}

/** Те саме значення лишається тим самим об'єктом, щоб сцена не малювалась без потреби. */
function useSame<T>(value: T): T {
  const ref = useRef(value), key = useRef(''), now = JSON.stringify(value)
  if (now !== key.current) { key.current = now; ref.current = value }
  return ref.current
}
/** Нова дошка лягає тоді, коли до човна долетіла картка: доти сцена бачить її ще паперовою. */
function useFlight(data: SeaData): SeaData {
  const stage = useStage(), late = useRef(new Set<Id>()), [, again] = useState(0)
  for (const id of stage.closing) late.current.add(id)
  useEffect(() => stage.onEvent(e => { if (e.type === 'stacked' && late.current.delete(e.id)) again(n => n + 1) }), [stage])
  useEffect(() => {
    if (!late.current.size) return
    const t = setTimeout(() => { late.current.clear(); again(n => n + 1) }, 1600)
    return () => clearTimeout(t)
  })
  return useSame(late.current.size ? hold(data, late.current) : data)
}
export const hold = (d: SeaData, ids: ReadonlySet<Id>): SeaData => (!d.goal ? d : {
  ...d, goal: { ...d.goal, sections: d.goal.sections.map(s => ({ ...s, planks: s.planks.map(p => (ids.has(p.id) && p.state === 'done' ? { ...p, state: 'plan' as const } : p)) })) },
})
const steady = (b: Boat | null): Boat | null => (b && !b.sections.length ? { ...b, sections: [{ id: 'keel', name: b.name, planks: [] }] } : b)

const inDirection = (view: View, id: Id): Card[] => Object.values(view.world.cards).filter(c => c.directionId === id && c.state !== 'released' && c.state !== 'split').sort((a, b) => a.createdAt - b.createdAt)
function noteOf(view: View, id: Id): string {
  const list = inDirection(view, id), done = list.filter(c => c.state === 'done').length
  return !list.length ? 'порожньо' : done === list.length ? 'обшито' : list.some(c => placeOf(view, c) === 'plan') ? 'сьогодні в роботі' : done ? 'почато' : 'задумано'
}
const sections = (view: View, goal: Goal): Label[] => dirsOf(view.world, goal.id).map(d => ({ id: d.id, name: d.title, note: noteOf(view, d.id) }))

/** Сюди летить зроблена дошка. */
const Aim = () => <span className="yard-aim" ref={useTarget<HTMLSpanElement>('yard')} aria-hidden="true" />

function YardUi({ goal, harbour, open }: { goal: Goal | null; harbour: boolean; open: boolean }) {
  const { view, ui, world } = useApp(), aim = <Aim />
  if (!open) return <div className="yard-ui"><button type="button" className="strip" onClick={() => app.go('yard')}><span>Верф</span>{aim}<small>{goal?.title ?? (harbour ? 'Гавань' : 'Порожній стапель')}</small></button></div>
  const goals = goalsOf(world), pick = (boat: Id) => app.set({ boat, sec: null, bar: null, sel: null })
  const dir = ui.sec ? world.directions[ui.sec] : null
  const asleep = goalsOf(world, 'asleep'), moored = goalsOf(world, 'done').length
  return (
    <div className={dir ? 'yard-ui in-sec' : 'yard-ui'}>
      {harbour ? <header className="boat-head"><h2>Гавань</h2><p>{moored ? 'Тут стоять цілі, які вже на воді.' : 'Перший човен прийде сюди, коли ти спустиш його на воду.'}</p></header>
        : goal ? <GoalHead goal={goal} />
          : <header className="boat-head"><h2>Порожній стапель</h2><p>Ціль тут росте човном: кожна зроблена справа стає дошкою.</p><button type="button" className="plate" onClick={() => app.over({ k: 'goal', id: null })}>Закласти першу ціль</button></header>}
      {aim}
      {goal?.kind === 'base' && !dir && <ul className="secs">{dirsOf(world, goal.id).map(d => <li key={d.id}><button type="button" className="sec" onClick={() => app.set({ sec: d.id, bar: null })}><span>{d.title}</span><small>{noteOf(view, d.id)}</small></button></li>)}</ul>}
      {dir && goal ? <SectionPanel key={dir.id} dirId={dir.id} title={dir.title} goal={goal.title} />
        : <nav className="tabs" aria-label="Човни">
          {goals.map(g => {
            const dirs = dirsOf(world, g.id), fill = dirs.map(d => { const l = inDirection(view, d.id); return l.length ? l.filter(c => c.state === 'done').length / Math.max(3, l.length) : 0 })
            return <button key={g.id} type="button" aria-current={!harbour && goal?.id === g.id ? 'true' : undefined} onClick={() => pick(g.id)}>{g.kind === 'base' ? <span className="pier" aria-hidden="true" /> : <Hull className="hull" of={dirs.length} fill={fill} />}<span>{g.title}</span></button>
          })}
          {(moored > 0 || goals.length > 0) && <button type="button" aria-current={harbour ? 'true' : undefined} onClick={() => pick('harbour')}><span className="sailmark" aria-hidden="true"><svg viewBox="0 0 34 40" width="34" height="40"><path fill="currentColor" d="M6 5 28 3 30 23 5 25Z" /><path fill="#6b5340" d="M16 1h2.500v28H16zM3 29h28l-4 8H7z" /></svg></span><span>Гавань</span></button>}
          <button type="button" onClick={() => app.over({ k: 'goal', id: null })}><span className="keel" aria-hidden="true"><svg viewBox="0 0 34 40" width="34" height="40"><path fill="none" stroke="currentColor" strokeWidth="2.500" d="M17 6V26M7 16H27M5 35H29" /></svg></span><span>Нова ціль</span></button>
        </nav>}
      {harbour && asleep.length > 0 && <ul className="ended"><li><b>Сплять</b>{asleep.map(g => <button key={g.id} type="button" onClick={() => app.over({ k: 'goal', id: g.id })}>{g.title}</button>)}</li></ul>}
    </div>
  )
}

function GoalHead({ goal }: { goal: Goal }) {
  const { view } = useApp(), st = goalState(view, goal.id), when = goal.kind === 'goal' ? goalDates(view, goal.id) : null
  const ready = goal.kind === 'goal' && st && st.open === 0 && st.done > 0
  return (
    <header className="boat-head">
      <h2><button type="button" onClick={() => app.over({ k: 'goal', id: goal.id })} aria-label={`${goal.title}. Змінити ціль`}>{goal.title}</button></h2>
      <p>{goal.kind === 'base' ? 'Те, що тримає все інше. Кінця тут немає.' : goal.doneWhen ? `Готово, коли ${goal.doneWhen}.` : 'Запиши, коли вона буде готова.'}</p>
      {when && <p className="soft">Радше до {date(when.likely)}, майже напевно до {date(when.safe)}.</p>}
      {ready && <button type="button" className="plate" onClick={() => app.launch(goal.id)}>Спустити на воду</button>}
    </header>
  )
}

/** Вільні справи з води, які можна покласти в цей відсік. Схожі назвою на відсік чи ціль стоять першими. */
function looseFor(view: View, title: string, goal: string): Card[] {
  const stems = `${title} ${goal}`.toLowerCase().split(/[^а-яґєіїʼa-z0-9]+/).filter(w => w.length > 3).map(w => w.slice(0, Math.max(4, w.length - 2)))
  const near = (c: Card) => { const t = c.title.toLowerCase(); return stems.filter(w => t.includes(w)).length }
  return liveCards(view).filter(c => c.directionId === null).map(c => ({ c, n: near(c) })).sort((a, b) => b.n - a.n || b.c.touchedAt - a.c.touchedAt).map(x => x.c)
}

function SectionPanel({ dirId, title, goal }: { dirId: Id; title: string; goal: string }) {
  const { view } = useApp(), [text, setText] = useState(''), [pick, setPick] = useState(false), list = inDirection(view, dirId)
  const loose = useMemo(() => looseFor(view, title, goal), [view, title, goal]), shown = pick ? loose : list.length ? [] : loose.slice(0, 4)
  const group = (at: 'plan' | 'idea' | 'done', name: string, cls: string) => {
    const l = list.filter(c => placeOf(view, c) === at)
    return l.length > 0 && <><h3>{name}</h3>{(at === 'done' ? l.slice(-12).reverse() : l).map(c => <button key={c.id} type="button" className={`row ${cls}`} onClick={() => app.select(c.id)}><span>{c.title}</span>{at !== 'done' && <small>{dur(forecastOf(view, c).min)}</small>}</button>)}{at === 'done' && l.length > 12 && <p className="none">і ще {count(l.length - 12, 'дошка', 'дошки', 'дощок')}</p>}</>
  }
  return (
    <div className="panel" role="group" aria-label={title}>
      <header><h2>{title}</h2><button type="button" className="x" onClick={() => app.set({ sec: null, bar: null, sel: null })}>Увесь човен</button></header>
      <form className="add-here" onSubmit={e => { e.preventDefault(); if (text.trim()) { app.capture(text, { directionId: dirId }); setText('') } }}>
        <input type="text" value={text} onChange={e => setText(e.target.value)} placeholder="Нова справа сюди" aria-label={`Нова справа: ${title}`} enterKeyHint="done" />{text.trim() && <button type="submit" className="x">Додати</button>}
      </form>
      {group('plan', 'На аркуші', 'paper')}{group('idea', 'У воді', 'pixel')}{group('done', 'Зроблено', 'wood')}
      {shown.length > 0 && <><h3>{list.length ? 'Додати сюди з води' : 'Може, щось уже плаває у воді?'}</h3>{shown.map(c => <button key={c.id} type="button" className="row pixel" onClick={() => app.edit(c.id, { directionId: dirId }, `«${c.title}» тепер у відсіку «${title}»`)}><span>{c.title}</span><small>сюди</small></button>)}</>}
      {loose.length > shown.length && <button type="button" className="txt" onClick={() => setPick(true)}>{list.length ? 'Узяти справу з води' : `Показати всі ${loose.length}`}</button>}
      {pick && <button type="button" className="txt" onClick={() => setPick(false)}>Досить</button>}
      {!list.length && !loose.length && <p className="none">Тут ще немає жодної справи.</p>}
    </div>
  )
}

