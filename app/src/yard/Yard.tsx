import { useEffect, useMemo, useRef, useState } from 'react'
import { dayState, forecastOf, goalDates, goalState, liveCards, type Card, type Goal, type Id, type View } from '@app/rules'
import { Sea, preloadVolume, type Beat, type Goal as Boat, type Hit, type Label, type SeaData, type Station } from '@promysel/fish3d'
import { Hull, useStage, useTarget } from '@app/cards'
import { app, dirsOf, goalsOf, named, placeOf, releasedOf, useApp } from '../data/app.ts'
import { sectionOf, wordOf } from '../data/cards.ts'
import { NO_CHOICE } from '../data/heard.ts'
import { boatOf, currentBoat, harbourOf } from '../data/sea.ts'
import { count, date, dur } from '../text.ts'
import { HeardRow, useHeard } from '../ui/Heard.tsx'
import { calm } from '../ui/motion.ts'
import { sound } from '../ui/sound.ts'
import { useTheme } from '../ui/theme.ts'
import { peekOf, tops } from '../sheet/Sheet.tsx'
import { t } from '@app/lang'

type Cause = 'big' | 'unclear' | 'waiting' | 'unwanted' | 'needless'
export const causes = (): { id: Cause; name: string; act: string }[] => [
  { id: 'big', name: t('Завелика', 'Too big'), act: t('Розпиляти', 'Cut up') }, { id: 'unclear', name: t('Неясно, з чого почати', 'Unclear where to start'), act: t('Записати перший крок', 'Write the first step') },
  { id: 'waiting', name: t('Чекаю на когось', 'Waiting on someone'), act: t('Поставити на чекання', 'Put it on hold') }, { id: 'unwanted', name: t('Не хочеться', `Don't feel like it`), act: t('Лише десять хвилин', 'Just ten minutes') },
  { id: 'needless', name: t('Уже не треба', 'No longer needed'), act: t('Відпустити', 'Let go') },
]

const beat = (b: Beat) => { if (b === 'sail' || b === 'splash') sound.play(b); else if (b === 'section') sound.play('stack') }

/** Ширина води й аркуша на комп'ютері. */
export const sides = (w: number) => w < 1060 ? { sx: Math.round(w * 0.3), dw: Math.round(w * 0.47) } : ({ sx: Math.min(350, Math.max(268, Math.round(w * 0.235))), dw: Math.min(580, Math.max(430, Math.round(w * 0.385))) })

/** Верф: сцена на весь екран позаду аркуша й води. Те саме вікно показує вечір, спуск, розбір і Гавань. */
export function Yard({ inert, alive }: { inert: boolean; alive: boolean }) {
  const s = useApp(), { view, ui, world } = s, { theme } = useTheme(), over = ui.over
  // Не спить уже жодна ціль: показуємо Гавань, звідки їх можна розбудити.
  const boat = ui.boat === 'harbour' ? 'harbour' : currentBoat(world, view, ui.boat) ?? (goalsOf(world, 'asleep').length ? 'harbour' : null), goal = boat && boat !== 'harbour' && world.goals[boat] ? named(world.goals[boat]) : null
  const desk = ui.mode === 'desk', open = ui.place === 'yard' || desk, full = over && ['evening', 'launch', 'stuck', 'welcome', 'start'].includes(over.k) ? over.k : null
  const { sx, dw } = sides(ui.w)
  const st = useMemo(() => dayState(view), [view])
  const stuck = over?.k === 'stuck' ? world.cards[over.id] : null
  const shownGoal = full === 'launch' && over?.k === 'launch' ? over.id : goal?.kind === 'goal' ? goal.id : null

  const station: Station = full === 'stuck' ? 'bone' : full === 'launch' ? 'yard' : full ? 'pier' : boat === 'harbour' ? 'harbour' : goal?.kind === 'goal' ? 'yard' : 'pier'
  const live = useMemo<SeaData>(() => ({
    goal: shownGoal ? steady(boatOf(view, shownGoal, full === 'launch')) : null,
    harbour: harbourOf(view),
    stuck: stuck ? { id: stuck.id, name: stuck.title, causes: causes().map(c => ({ id: c.id, name: c.name })) } : null,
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
  // Під непрозорою водою й аркушем море не малюємо. Їхній рваний край не ширший за 8 px. На телефоні й планшеті смужка
  // верфі над аркушем стоїть: заради неї довелося б цілий день тримати відеокарту ввімкненою.
  const covered = full ? {} : desk ? { left: (ui.place === 'yard' ? sx : sx + dw) - 8 } : { bottom: peekOf(ui) - 8 }, moves = alive && (!!full || open)
  const labels: Label[] | null | undefined = full === 'stuck' ? causes().map(c => ({ id: c.id, name: c.name, note: c.act })) : full || !open || ui.sec || (desk && ui.place !== 'yard' && ui.w - sx - dw < 260) ? null : station === 'yard' && goal ? sections(view, goal) : station === 'harbour' ? undefined : null

  const onSelect = (hit: Hit | null) => {
    if (full === 'stuck' && over?.k === 'stuck' && hit?.kind === 'cause') { sound.play('nail', { step: 1 }); app.stuck(over.id, hit.id as Cause); return }
    if (full || !open) return
    if (hit?.kind === 'section') app.set({ sec: hit.id, bar: null, sel: null, ...(desk ? {} : { place: 'yard' as const }) })
    else if (hit?.kind === 'boat') app.over({ k: 'goal', id: hit.id })
    else app.set({ sec: null })
  }
  // Об'ємну сцену довантажуємо у вільну мить, щоб вона була й без мережі.
  useEffect(() => { const wait = setTimeout(() => void preloadVolume().catch(() => {}), 2500); return () => clearTimeout(wait) }, [])

  return (
    <section className="yard" aria-label={t('Верф: цілі', 'Shipyard: goals')} inert={inert}>
      <Sea className="scene" data={data} station={station} selected={full ? null : ui.sec} time={theme} calm={calm()} labels={labels} inset={inset} alive={moves && covered} onSelect={onSelect} onBeat={beat} />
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
    const wait = setTimeout(() => { late.current.clear(); again(n => n + 1) }, 1600)
    return () => clearTimeout(wait)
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
  return !list.length ? t('порожньо', 'empty') : done === list.length ? t('обшито', 'planked') : list.some(c => placeOf(view, c) === 'plan') ? t('сьогодні в роботі', `on today's sheet`) : done ? t('почато', 'started') : t('задумано', 'imagined')
}
const sections = (view: View, goal: Goal): Label[] => dirsOf(view.world, goal.id).map(d => ({ id: d.id, name: d.title, note: noteOf(view, d.id) }))

/** Сюди летить зроблена дошка. */
const Aim = () => <span className="yard-aim" ref={useTarget<HTMLSpanElement>('yard')} aria-hidden="true" />

function YardUi({ goal, harbour, open }: { goal: Goal | null; harbour: boolean; open: boolean }) {
  const { view, ui, world } = useApp(), aim = <Aim />
  if (!open) return <div className="yard-ui"><button type="button" className="strip" onClick={() => app.go('yard')}><span>{t('Верф', 'Shipyard')}</span>{aim}<small>{goal?.title ?? (harbour ? t('Гавань', 'Harbor') : t('Порожній стапель', 'Empty slipway'))}</small></button></div>
  const goals = goalsOf(world), pick = (boat: Id) => app.set({ boat, sec: null, bar: null, sel: null })
  const dir = ui.sec && world.directions[ui.sec] ? named(world.directions[ui.sec]) : null
  const asleep = goalsOf(world, 'asleep'), gone = releasedOf(world), moored = goalsOf(world, 'done').length
  const list = (name: string, l: Goal[]) => l.length > 0 && <li><b>{name}</b>{l.map(g => <button key={g.id} type="button" onClick={() => app.over({ k: 'goal', id: g.id })}>{g.title}</button>)}</li>
  return (
    <div className={dir ? 'yard-ui in-sec' : 'yard-ui'}>
      {harbour ? <header className="boat-head"><h2>{t('Гавань', 'Harbor')}</h2><p>{moored ? t('Тут стоять цілі, які вже на воді.', 'Goals that are already afloat.') : asleep.length ? t('Приспані цілі чекають тут. Вибери назву, щоб розбудити.', 'Sleeping goals wait here. Pick a name to wake one.') : gone.length ? t('Відпущені цілі лишаються тут. Вибери назву, щоб повернути.', 'Goals you let go stay here. Pick a name to bring one back.') : t('Перший човен прийде сюди, коли ти спустиш його на воду.', 'Your first boat comes here once you launch it.')}</p></header>
        : goal ? <GoalHead goal={goal} />
          : <header className="boat-head"><h2>{t('Порожній стапель', 'Empty slipway')}</h2><p>{t('Ціль тут росте човном: кожна зроблена справа стає дошкою.', 'A goal grows here as a boat: every task you finish becomes a plank.')}</p><button type="button" className="plate" onClick={() => app.over({ k: 'goal', id: null })}>{t('Закласти першу ціль', 'Lay down your first goal')}</button></header>}
      {ui.place === 'yard' && <button type="button" className="to-sheet" onClick={() => app.go('day')}>{t('До аркуша', 'To the sheet')}</button>}
      {aim}
      {goal?.kind === 'base' && !dir && <ul className="secs">{dirsOf(world, goal.id).map(d => <li key={d.id}><button type="button" className="sec" onClick={() => app.set({ sec: d.id, bar: null })}><span>{d.title}</span><small>{noteOf(view, d.id)}</small></button></li>)}</ul>}
      {dir && goal ? <SectionPanel key={dir.id} dirId={dir.id} title={dir.title} goal={goal.title} />
        : <nav className="tabs" aria-label={t('Човни', 'Boats')}>
          {goals.map(g => {
            const dirs = dirsOf(world, g.id), fill = dirs.map(d => { const l = inDirection(view, d.id); return l.length ? l.filter(c => c.state === 'done').length / Math.max(3, l.length) : 0 })
            return <button key={g.id} type="button" aria-current={!harbour && goal?.id === g.id ? 'true' : undefined} onClick={() => pick(g.id)}>{g.kind === 'base' ? <span className="pier" aria-hidden="true" /> : <Hull className="hull" of={dirs.length} fill={fill} />}<span>{g.title}</span></button>
          })}
          {(moored > 0 || goals.length > 0 || asleep.length > 0 || gone.length > 0) && <button type="button" className="to-harbour" aria-current={harbour ? 'true' : undefined} onClick={() => pick('harbour')}><span className="sailmark" aria-hidden="true"><svg viewBox="0 0 34 40" width="34" height="40"><path fill="currentColor" d="M6 5 28 3 30 23 5 25Z" /><path fill="#6b5340" d="M16 1h2.500v28H16zM3 29h28l-4 8H7z" /></svg></span><span>{t('Гавань', 'Harbor')}</span></button>}
          <button type="button" onClick={() => app.over({ k: 'goal', id: null })}><span className="keel" aria-hidden="true"><svg viewBox="0 0 34 40" width="34" height="40"><path fill="none" stroke="currentColor" strokeWidth="2.500" d="M17 6V26M7 16H27M5 35H29" /></svg></span><span>{t('Нова ціль', 'New goal')}</span></button>
        </nav>}
      {harbour && asleep.length + gone.length > 0 && <ul className="ended">{list(t('Сплять', 'Asleep'), asleep)}{list(t('Відпущені', 'Let go'), gone)}</ul>}
    </div>
  )
}

const MOON = <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M11 1 5 3 2 8l1 6 5 4 6-.500 4-3.500-5-.500-4-3.500L8.500 5z" /></svg>

function GoalHead({ goal }: { goal: Goal }) {
  const { view } = useApp(), st = goalState(view, goal.id), when = goal.kind === 'goal' ? goalDates(view, goal.id) : null
  const ready = goal.kind === 'goal' && st && st.open === 0 && st.done > 0
  return (
    <header className="boat-head">
      <h2><button type="button" onClick={() => app.over({ k: 'goal', id: goal.id })} aria-label={t(`${goal.title}. Змінити ціль`, `${goal.title}. Edit goal`)}>{goal.title}</button></h2>
      <p>{goal.kind === 'base' ? t('Те, що тримає все інше. Кінця тут немає.', `What holds up everything else. There's no finish line here.`) : goal.doneWhen ? t(`Готово, коли ${goal.doneWhen}.`, `Done when ${goal.doneWhen}.`) : t('Запиши, коли вона буде готова.', 'Write down when it counts as done.')}</p>
      {when && <p className="soft">{t(`Радше до ${date(when.likely)}, майже напевно до ${date(when.safe)}.`, `Likely by ${date(when.likely)}, almost certainly by ${date(when.safe)}.`)}</p>}
      {ready && <button type="button" className="plate" onClick={() => app.launch(goal.id)}>{t('Спустити на воду', 'Launch')}</button>}
      {!ready && <button type="button" className="nap" onClick={() => app.nap(goal.id)}>{MOON}{t('Приспати', 'Let it sleep')}</button>}
    </header>
  )
}

/** Вільні справи з води, які можна покласти в цей відсік. Схожі назвою на відсік чи ціль стоять першими. */
function looseFor(view: View, title: string, goal: string): Card[] {
  const stems = `${title} ${goal}`.toLowerCase().split(/[^а-яґєіїʼa-z0-9]+/).filter(w => w.length > 3).map(w => w.slice(0, Math.max(4, w.length - 2)))
  const near = (c: Card) => { const name = c.title.toLowerCase(); return stems.filter(w => name.includes(w)).length }
  return liveCards(view).filter(c => c.directionId === null).map(c => ({ c, n: near(c) })).sort((a, b) => b.n - a.n || b.c.touchedAt - a.c.touchedAt).map(x => x.c)
}

function SectionPanel({ dirId, title, goal }: { dirId: Id; title: string; goal: string }) {
  const { view } = useApp(), [text, setText] = useState(''), [pick, setPick] = useState(false), list = inDirection(view, dirId), heard = useHeard(text)
  const loose = useMemo(() => looseFor(view, title, goal), [view, title, goal]), shown = pick ? loose : list.length ? [] : loose.slice(0, 4)
  const { ready, later } = useMemo(() => sectionOf(view, dirId), [view, dirId])
  useEffect(() => app.on(e => { if (e.t === 'draft' && e.draft.dir === dirId) { setText(x => (x.trim() ? x : e.draft.text)); heard.setChoice(e.draft.choice ?? NO_CHOICE) } }), [dirId])
  const group = (name: string, cls: string, l: Card[], note?: (c: Card) => string) => l.length > 0 && <><h3>{name}</h3>{l.map(c => <button key={c.id} type="button" className={`row ${cls}`} onClick={() => app.select(c.id)}><span>{c.title}</span>{note?.(c) && <small>{note(c)}</small>}</button>)}</>
  const size = (c: Card) => dur(forecastOf(view, c).min), at = (p: 'plan' | 'done') => list.filter(c => placeOf(view, c) === p), done = at('done')
  return (
    <div className="panel" role="group" aria-label={title}>
      <header><h2>{title}</h2><button type="button" className="x" onClick={() => app.set({ sec: null, bar: null, sel: null })}>{t('Увесь човен', 'Whole boat')}</button></header>
      <form className="add-here" onSubmit={e => { e.preventDefault(); if (text.trim()) { app.capture(text, { directionId: dirId }, { choice: heard.choice }); setText('') } }}>
        <input type="text" value={text} onChange={e => setText(e.target.value)} placeholder={t('Нова справа сюди', 'New task here')} aria-label={t(`Нова справа: ${title}`, `New task: ${title}`)} enterKeyHint="done" />{text.trim() && <button type="submit" className="x">{t('Додати', 'Add')}</button>}
        <HeardRow of={heard} onMore={!!text.trim() && !app.ui.lesson && (() => { app.captureMore(text, { directionId: dirId }, heard.choice); setText('') })} />
      </form>
      {group(t('На аркуші', 'On the sheet'), 'paper', at('plan'), size)}{group(t('Можна взяти', 'Ready to pick up'), 'pixel', ready, size)}{group(t('Чекають своєї черги', 'Waiting their turn'), 'pixel later', later, c => wordOf(view, c) || size(c))}
      {group(t('Зроблено', 'Done'), 'wood', done.slice(-12).reverse())}{done.length > 12 && <p className="none">{t(`і ще ${count(done.length - 12, ['дошка', 'дошки', 'дощок'], ['plank', 'planks'])}`, `plus ${count(done.length - 12, ['дошка', 'дошки', 'дощок'], ['plank', 'planks'])}`)}</p>}
      {shown.length > 0 && <><h3>{list.length ? t('Додати сюди з води', 'Add from the water') : t('Може, щось уже плаває у воді?', `Maybe something's already floating?`)}</h3>{shown.map(c => <button key={c.id} type="button" className="row pixel" onClick={() => app.edit(c.id, { directionId: dirId }, t(`«${c.title}» тепер у відсіку «${title}»`, `“${c.title}” is now in the “${title}” section`))}><span>{c.title}</span><small>{t('сюди', 'here')}</small></button>)}</>}
      {loose.length > shown.length && <button type="button" className="txt" onClick={() => setPick(true)}>{list.length ? t('Узяти справу з води', 'Take a task from the water') : t(`Показати всі ${loose.length}`, `Show all ${loose.length}`)}</button>}
      {pick && <button type="button" className="txt" onClick={() => setPick(false)}>{t('Досить', `That's enough`)}</button>}
      {!list.length && !loose.length && <p className="none">{t('Тут ще немає жодної справи.', 'No tasks here yet.')}</p>}
    </div>
  )
}

