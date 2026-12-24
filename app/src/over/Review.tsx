/** Огляд тижня: що вийшло, кілька старих справ, важливе на новий тиждень. Кожен крок можна проминути. */
import { useMemo, useState } from 'react'
import {
  addDays, deadlines, dropDates, keep, reviewList, setFocus, setFree, smaller, stuckMap, suggestTune, weekHours, weekOf, weekState, weekRec,
  type Day, type Id, type Tune,
} from '@app/rules'
import { app, dirsOf, goalsOf, reviewWeek, useApp } from '../data/app.ts'
import { about, cap, count, date, dur, hours, tillDay, where } from '../text.ts'
import { Hull } from '@app/cards'
import { Act, Dialog } from '../ui/bits.tsx'
import { CAUSES } from '../yard/Yard.tsx'

/** Одна порада про самі правила. Нічого не міняє, доки людина не погодиться. */
function Advice({ tune, week, done }: { tune: Tune; week: Day; done: () => void }) {
  const { view } = useApp(), quiet = tune.kind === 'quiet' || tune.kind === 'overrun'
  const text = tune.kind === 'lower' ? `Зазвичай виходить близько ${dur(tune.typicalMin)} на день. Метр можна вкоротити, щоб він не дражнив.`
    : tune.kind === 'raise' ? 'Метр щодня повний і без перебору. Його можна трохи подовжити.'
      : tune.kind === 'reserve' ? `Щодня прилітає щось несподіване, приблизно на ${dur(tune.unplannedMin)}. Лишити під нього місце?`
        : tune.kind === 'quiet' ? `Уже ${count(tune.weeks, 'тиждень', 'тижні', 'тижнів')} без перепочинку. Зробити цей тихим, з половинним метром?`
          : 'Кілька тижнів поспіль дні виходять довші за метр. Можна зробити цей тиждень тихим або переглянути свій час у налаштуваннях.'
  const yes = () => { app.act('free' in tune ? setFree(view, tune.free) : [{ table: 'weeks', id: week, set: { quiet: true } }], quiet ? 'Тиждень буде тихий' : 'Метр змінено'); done() }
  return <div className="ask"><p>{text}</p><div className="acts"><Act onClick={yes}>{quiet ? 'Тихий тиждень' : tune.kind === 'raise' ? 'Подовжити' : tune.kind === 'reserve' ? 'Лишити місце' : 'Вкоротити'}</Act><Act onClick={done}>Лишити, як є</Act></div></div>
}

export function Review() {
  const { view, world } = useApp()
  const [past] = useState<Day>(() => reviewWeek(view) ?? weekOf(view.day))
  const [items] = useState(() => reviewList(view)), [step, setStep] = useState(0), [gone, setGone] = useState<ReadonlySet<Id>>(new Set())
  const st = useMemo(() => weekState(view, past), [view, past]), week = weekOf(view.day), focus = weekRec(world, week).focusIds
  const [tune] = useState(() => suggestTune(view)), map = stuckMap(view), risks = deadlines(view, 21).filter(r => r.state !== 'ok'), load = weekHours(view)
  const left = items.filter(i => !gone.has(i.cardId) && world.cards[i.cardId]?.state !== 'released')
  const steps = ['sum', ...(items.length ? ['old'] : []), 'focus'] as const, at = steps[step]
  const close = () => { app.act([{ table: 'weeks', id: past, set: { reviewed: true } }]); app.over(null) }
  const next = () => (step < steps.length - 1 ? setStep(step + 1) : close())
  const hide = (id: Id) => setGone(new Set([...gone, id]))
  const shares = [...st.shares.entries()].filter(([, m]) => m >= 5).sort((a, b) => b[1] - a[1]), top = shares[0]?.[1] ?? 1
  const main = map.main ? CAUSES.find(c => c.id === map.main)! : null

  return (
    <Dialog title={at === 'sum' ? `Тиждень від ${date(past)}` : at === 'old' ? 'Що з цим робити?' : 'Важливе цього тижня'} wide onClose={() => app.over(null)}
      foot={<><Act main onClick={next}>{step < steps.length - 1 ? 'Далі' : 'Огляд закінчено'}</Act>{step > 0 && <Act onClick={() => setStep(step - 1)}>Назад</Act>}</>}>
      {at === 'sum' && <>
        {st.doneIds.length ? <><p className="lead">Зроблено {count(st.doneIds.length, 'справу', 'справи', 'справ')} за {hours(st.workedMin)}. {st.calmDays === st.activeDays ? 'Усі дні в межах метра.' : `У межах метра ${count(st.calmDays, 'день', 'дні', 'днів')} з ${st.activeDays}.`}</p>
          <ul className="shares">{shares.map(([id, m]) => <li key={id || 'free'}><span>{id ? world.goals[id]?.title : 'Вільні справи'}</span><i style={{ width: `${(m / top) * 100}%` }} /><b>{about(m)}</b></li>)}</ul>
          <ul className="wood-list">{st.doneIds.slice(-12).map(id => <li key={id}>{world.cards[id]!.title}</li>)}</ul></>
          : <p className="lead">Тиждень без дощок. Таке буває, новий починається з чистого аркуша.</p>}
        {load.level !== 'ok' && <p>За сім днів разом з іншою роботою вийшло {hours(load.min)}. Після 48 годин на тиждень стає важче відновитись за ніч.</p>}
        {main && <p>Найчастіше справи зупиняє «{main.name.toLowerCase()}». Тут допомагає: {main.act.toLowerCase()}.</p>}
        {risks.length > 0 && <div className="ask"><p>{risks.map(r => `${cap(tillDay(r.due, view.day))} роботи на ${about(r.needMin)}, місця ${about(r.haveMin)}.`).join(' ')}</p><div className="acts"><Act onClick={() => { app.over(null); app.bar({ k: 'risk', cardIds: risks.flatMap(r => r.cardIds) }) }}>Показати ці справи</Act></div></div>}
        {tune && !gone.has('tune') && <Advice tune={tune} week={week} done={() => hide('tune')} />}
      </>}
      {at === 'old' && <>
        <p className="lead">{left.length ? 'Кілька справ, які давно лежать. Будь-яка відповідь добра.' : 'Тут чисто.'}</p>
        <ul className="old">{left.map(({ cardId, why }) => { const c = world.cards[cardId]!; return <li key={cardId}>
          <p><b>{c.title}</b><small>{[where(world, c), why === 'passed' ? 'строк минув' : why === 'returned' ? 'поверталась тричі' : 'давно лежить'].filter(Boolean).join(', ')}</small></p>
          <div className="acts">
            {why === 'passed' ? <Act onClick={() => { app.act(dropDates(view, [cardId]), 'Дату знято'); hide(cardId) }}>Без дати</Act> : <Act onClick={() => { app.act(keep(view, cardId)); hide(cardId) }}>Лишити</Act>}
            {why === 'returned' ? <Act onClick={() => app.over({ k: 'stuck', id: cardId })}>Що тримає?</Act> : <Act onClick={() => { app.act(smaller(view, cardId), 'Справу зменшено'); hide(cardId) }}>Зменшити</Act>}
            <Act onClick={() => { app.rest(cardId, addDays(view.day, 30)); app.over({ k: 'review' }); hide(cardId) }}>За місяць</Act>
            <Act onClick={() => { app.letGo(cardId); hide(cardId) }}>Відпустити</Act>
          </div></li> })}</ul>
      </>}
      {at === 'focus' && <>
        <p className="lead">Вибери до трьох напрямків. Їхні справи проситимуться на аркуш першими.</p>
        {goalsOf(world).map(g => { const dirs = dirsOf(world, g.id); return dirs.length > 0 && <fieldset key={g.id} className="choice where"><legend>{g.title}</legend><div className="dirs"><Hull className="hull mid" of={dirs.length} fill={dirs.map(d => Number(focus.includes(d.id)))} /><div>{dirs.map(d => { const on = focus.includes(d.id); return <button key={d.id} type="button" className="chip" aria-pressed={on} disabled={!on && focus.length >= 3} onClick={() => app.act(setFocus(view, on ? focus.filter(x => x !== d.id) : [...focus, d.id], week))}>{d.title}</button> })}</div></div></fieldset> })}
        {!goalsOf(world).length && <p className="hint">Цілей ще немає. Їх закладають на верфі.</p>}
      </>}
    </Dialog>
  )
}
