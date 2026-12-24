/** Екрани на весь зріст: одна справа, мало сил, вечір, кістка в горлі, спуск, повернення. Тло дає верф. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  addDays, dayRec, dropDates, endOf, forecastOf, goalState, kindOf, liveCards, restUntil, scoreOf, spentOn, timer, welcome, cleanStart,
  type Card, type Id,
} from '@app/rules'
import { app, local, useApp, type Over } from '../data/app.ts'
import { cap, dur, lower, nextDays, onDay, plural, where } from '../text.ts'
import { Act } from '../ui/bits.tsx'
import { anim, calm, clamp } from '../ui/motion.ts'

/** Фокус переходить на перший зміст екрана, щоб клавіатура й читач одразу були на місці. */
function useArrive(delay = 0) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    void anim(el, [{ opacity: 0 }, { opacity: 1 }], { duration: delay ? 500 : 220, delay, fill: 'backwards' })
    ;(el?.querySelector<HTMLElement>('[data-first]') ?? el)?.focus({ preventScroll: true })
  }, [delay])
  return ref
}
const Screen = ({ name, cls, children, delay }: { name: string; cls: string; children: ReactNode; delay?: number }) =>
  <div ref={useArrive(delay)} className={cls} role="dialog" aria-modal="true" aria-label={name} tabIndex={-1}>{children}</div>

/* ---------- одна справа ---------- */

export function Focus() {
  const { view, ui } = useApp(), t = timer(view)
  const card = t && view.world.cards[t.session.cardId]
  if (!t || !card) return null
  const total = t.totalMin + Math.max(0, t.leftMin), part = clamp(t.totalMin / Math.max(5, total)), f = forecastOf(view, card).min
  const signal = t.signal === 'soft' ? 'Пʼятдесят хвилин поспіль. Добра мить встати.' : t.signal === 'hard' ? 'Півтори години без перерви. Очі й спина просять паузи.'
    : t.signal === 'box' ? (card.timebox ? 'Відведений час вийшов.' : 'Міра вийшла. Закрити, відкласти чи ще трохи?') : t.signal === 'shut' ? 'Метр на сьогодні скінчився. Далі вже вечір.' : ''
  const wip = ui.wip ? view.world.cards[ui.wip] : null
  return (
    <Screen name={`Зараз: ${card.title}`} cls="focus">
      <div className="big">
        <div className="grow" aria-hidden="true" style={{ clipPath: `inset(0 ${100 - part * 100}% 0 0)` }} />
        <div className="big-in">
          <p className="fw">{where(view.world, card) || 'Вільна справа'}</p>
          <h2>{card.title}</h2>
          {card.firstStep && <p className="step">{card.firstStep}</p>}
          {card.checks.length > 0 && <ul className="checks">{card.checks.map(c => <li key={c.id}><label><input type="checkbox" checked={c.done} onChange={e => app.edit(card.id, { checks: card.checks.map(x => (x.id === c.id ? { ...x, done: e.target.checked } : x)) })} /><span>{c.title}</span></label></li>)}</ul>}
          <p className="clock" role="timer">{t.min < 1 ? 'Щойно почато' : `Іде ${dur(t.min)}`}</p>
          <p className="usual">{card.timebox ? `Рівно ${dur(f)}` : `Міра ${dur(f)}`}{t.totalMin > t.min + 1 ? `, разом уже ${dur(t.totalMin)}` : ''}</p>
        </div>
      </div>
      {signal && <p className="signal" role="status">{signal}</p>}
      {wip && !signal && <p className="signal">Уже почато ще «{wip.title}». Може, спершу закрити її?</p>}
      <div className="acts"><Act main onClick={() => app.finishCard(card.id)}><span data-first>Зроблено</span></Act><Act onClick={() => app.stopTimer()}>Пауза</Act><Act onClick={() => app.set({ small: true })}>До аркуша</Act></div>
    </Screen>
  )
}

/* ---------- мало сил ---------- */

export function Low({ over }: { over: Extract<Over, { k: 'low' }> }) {
  const { view } = useApp(), card = over.pick ? view.world.cards[over.pick.cardId] : null
  return (
    <Screen name="Мало сил" cls="low-box">
      <h2 data-first tabIndex={-1}>Мало сил</h2>
      <p>{card ? 'Одна легка справа або нічого. Обидві відповіді добрі.' : 'Легкого зараз нічого немає. Цього досить.'}</p>
      <div className="two">
        {card && over.pick && <button type="button" className="one" onClick={() => { if (over.pick!.portionMin !== null) app.acceptPicks([over.pick!]); app.startCard(card.id) }}><b>{card.title}</b><small>{over.pick.portionMin ? `лише ${dur(over.pick.portionMin)}` : dur(over.pick.costMin)}</small></button>}
        <button type="button" className="none" onClick={() => app.endDay()}><b>Досить на сьогодні</b><small>решта почекає у воді</small></button>
      </div>
      <button type="button" className="txt" onClick={() => app.over(null)}>Лишити аркуш легким</button>
      <button type="button" className="txt" onClick={() => app.strong()}>Сили повернулись</button>
    </Screen>
  )
}

/* ---------- вечір ---------- */

export function Evening() {
  const { view } = useApp(), rec = dayRec(view.world, view.day), end = endOf(view, view.day), tomorrow = addDays(view.day, 1), rest = kindOf(view, tomorrow) !== 'work'
  // У пʼятницю ввечері наступним є понеділок: на вихідний програма нічого не планує.
  const next = nextDays(tomorrow, 7).find(d => kindOf(view, d) === 'work') ?? tomorrow
  const planned = (view.byDay.get(next) ?? []).filter(p => p.offAt === null).map(p => view.world.cards[p.cardId]!)
  const [step, setStep] = useState(''), [said, setSaid] = useState(false), [pick, setPick] = useState<Id | null>(null)
  // Найімовірніше завтрашнє перше: те, що почато сьогодні, або що проситься найбільше.
  const list = liveCards(view).filter(c => c.state === 'open').map(c => ({ c, s: scoreOf(view, c, next).score + (spentOn(view, c.id, view.day) > 0 ? 200 : 0) + (planned.includes(c) ? 100 : 0) })).sort((a, b) => b.s - a.s).slice(0, 3).map(x => x.c)
  const first = view.world.cards[pick ?? ''] ?? list[0]
  const done = end.doneIds.map(id => view.world.cards[id]!)
  return (
    <Screen name="Вечір" cls="eve" delay={calm() || rec.closedAt === null || view.now.at - rec.closedAt > 5000 ? 0 : 700}>
      <h2 data-first tabIndex={-1}>На сьогодні все</h2>
      {done.length ? <ul>{done.map(c => <li key={c.id}>{c.title}</li>)}</ul> : <p>День без дощок теж день.</p>}
      <p>{end.overMin > 10 ? rest ? `Понад метр вийшло ${dur(end.overMin)}. Завтра вихідний.` : `Понад метр вийшло ${dur(end.overMin)}, тож завтра він коротший.` : rest ? 'Решта знов у воді. Завтра вихідний.' : 'Решта знов у воді. Завтра буде чистий аркуш.'}</p>
      {first && !said && (
        <form className="morrow" onSubmit={e => { e.preventDefault(); app.tomorrowFirst(first.id, step.trim(), next); setSaid(true) }}>
          <p>{cap(onDay(next, view.day))} почну з:</p>
          <div className="chips">{list.map(c => <button key={c.id} type="button" className="chip" aria-pressed={c.id === first.id} onClick={() => setPick(c.id)}>{c.title}</button>)}</div>
          <div className="line"><input type="text" value={step} onChange={e => setStep(e.target.value)} placeholder={first.firstStep || 'Перший рух, якщо хочеш'} aria-label="Перший рух" enterKeyHint="done" /><Act type="submit">Записати</Act></div>
        </form>
      )}
      {said && first && <p className="fw">{cap(onDay(next, view.day))}: {lower(first.title)}. Тепер можна про це не думати.</p>}
      <button type="button" className="txt" onClick={() => app.reopenDay()}>Розгорнути аркуш знову</button>
      <button type="button" className="txt" onClick={() => app.over({ k: 'settings' })}>Налаштування</button>
    </Screen>
  )
}

/* ---------- кістка в горлі ---------- */

export function Stuck({ id }: { id: Id }) {
  const { view } = useApp(), card = view.world.cards[id]
  if (!card) return null
  return (
    <Screen name="Кістка в горлі" cls="stuck">
      <header><h2 data-first tabIndex={-1}>Кістка в горлі</h2><p>«{card.title}» поверталась тричі. Що тримає?</p></header>
      <div className="acts"><Act onClick={() => app.notStuck(id)}>Не зараз</Act></div>
    </Screen>
  )
}

/* ---------- спуск на воду ---------- */

export function Launch({ id }: { id: Id }) {
  const { view } = useApp(), goal = view.world.goals[id], [ready, setReady] = useState(calm())
  useEffect(() => { if (ready) return; const t = setTimeout(() => setReady(true), 3600); return () => clearTimeout(t) }, [ready])
  if (!goal) return null
  if (!ready) return <button type="button" className="skip" aria-label="Пропустити" onClick={() => setReady(true)} />
  const st = goalState(view, id)
  return (
    <Screen name={`Ціль «${goal.title}» завершено`} cls="launch">
      <h2 data-first tabIndex={-1}>«{goal.title}» на воді</h2>
      <p>{goal.doneWhen ? `${goal.doneWhen[0]!.toUpperCase()}${goal.doneWhen.slice(1)}.` : 'Ціль завершено.'}{st ? ` ${st.done} ${plural(st.done, 'дошка', 'дошки', 'дощок')}, ${dur(st.spentMin)}.` : ''}</p>
      <div className="acts"><Act main onClick={() => { app.over(null); app.set({ place: app.ui.mode === 'desk' ? 'day' : 'yard', boat: 'harbour' }) }}>У Гавань</Act><Act onClick={() => app.goalState(id, 'active')}>Ще не завершено</Act></div>
    </Screen>
  )
}

/* ---------- повернення після паузи ---------- */

export function Welcome() {
  const { view } = useApp(), [frozen] = useState(() => welcome(view)), [dates, setDates] = useState(false)
  const close = () => { local.set(`welcome:${view.day}`, '1'); app.over(null) }
  const cards = (ids: Id[]) => ids.flatMap(id => view.world.cards[id] ?? [])
  const passed = cards(frozen?.passed ?? []).filter((c: Card) => c.due), first = frozen?.three[0], card = first && view.world.cards[first.cardId]
  return (
    <Screen name="Повернення" cls="eve">
      <h2 data-first tabIndex={-1}>Аркуш чистий</h2>
      <p>Нічого не загубилось, усе чекає у воді. Почати можна з одного.</p>
      {card && first && <button type="button" className="one-card" onClick={() => { app.acceptPicks([first]); close() }}><b>{card.title}</b><small>{first.portionMin ? `шматок на ${dur(first.portionMin)}` : dur(first.costMin)}</small></button>}
      {passed.length > 0 && !dates && <div className="morrow"><p>{passed.length === 1 ? `Строк «${passed[0]!.title}» за цей час минув.` : 'Деякі строки за цей час минули.'}</p>
        <div className="chips"><button type="button" className="chip" onClick={() => { app.act(dropDates(view, passed.map(c => c.id)), 'Дати знято'); setDates(true) }}>Зняти дати</button><button type="button" className="chip" onClick={() => setDates(true)}>Лишити</button></div></div>}
      <div className="acts"><Act onClick={close}>{card ? 'Подивлюсь аркуш' : 'До аркуша'}</Act><Act onClick={() => { app.act(cleanStart(view), 'Вода чиста, старе спить'); close() }} note="старе засне, строки лишаться">Почати з чистої води</Act></div>
    </Screen>
  )
}

export function useRest(): string {
  const { view } = useApp(), until = restUntil(view)
  return until ? new Intl.DateTimeFormat('uk', { hour: '2-digit', minute: '2-digit' }).format(until) : ''
}
