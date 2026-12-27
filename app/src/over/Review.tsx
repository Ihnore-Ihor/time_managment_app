/** Огляд тижня: що вийшло, кілька старих справ, важливе на новий тиждень. Кожен крок можна проминути. */
import { useMemo, useState } from 'react'
import {
  addDays, deadlines, dropDates, keep, reviewList, setFocus, setFree, smaller, stuckMap, suggestTune, weekHours, weekOf, weekState, weekRec,
  type Day, type Id, type Tune,
} from '@app/rules'
import { app, dirsOf, goalsOf, named, reviewWeek, useApp } from '../data/app.ts'
import { about, cap, count, date, dur, hours, tillDay, where } from '../text.ts'
import { Hull } from '@app/cards'
import { Act, Dialog } from '../ui/bits.tsx'
import { causes } from '../yard/Yard.tsx'
import { t } from '@app/lang'

/** Одна порада про самі правила. Нічого не міняє, доки людина не погодиться. */
function Advice({ tune, week, done }: { tune: Tune; week: Day; done: () => void }) {
  const { view } = useApp(), quiet = tune.kind === 'quiet' || tune.kind === 'overrun'
  const text = tune.kind === 'lower' ? t(`Зазвичай виходить близько ${dur(tune.typicalMin)} на день. Метр можна вкоротити, щоб він не дражнив.`, `You usually get through about ${dur(tune.typicalMin)} a day. The ruler could be shorter, so it doesn't taunt you.`)
    : tune.kind === 'raise' ? t('Метр щодня повний і без перебору. Його можна трохи подовжити.', 'The ruler is full every day and never over. It could get a little longer.')
      : tune.kind === 'reserve' ? t(`Щодня прилітає щось несподіване, приблизно на ${dur(tune.unplannedMin)}. Лишити під нього місце?`, `Something unexpected turns up every day, about ${dur(tune.unplannedMin)}. Leave room for it?`)
        : tune.kind === 'quiet' ? t(`Уже ${count(tune.weeks, ['тиждень', 'тижні', 'тижнів'], ['week', 'weeks'])} без перепочинку. Зробити цей тихим, з половинним метром?`, `${count(tune.weeks, ['тиждень', 'тижні', 'тижнів'], ['week', 'weeks'])} without a breather. Make this one quiet, with half a ruler?`)
          : t('Кілька тижнів поспіль дні виходять довші за метр. Можна зробити цей тиждень тихим або переглянути свій час у налаштуваннях.', 'For several weeks your days have run past the ruler. You can make this week a quiet one or revisit your hours in the settings.')
  const yes = () => { app.act('free' in tune ? setFree(view, tune.free) : [{ table: 'weeks', id: week, set: { quiet: true } }], quiet ? t('Тиждень буде тихий', 'This week will be quiet') : t('Метр змінено', 'Ruler changed')); done() }
  return <div className="ask"><p>{text}</p><div className="acts"><Act onClick={yes}>{quiet ? t('Тихий тиждень', 'Quiet week') : tune.kind === 'raise' ? t('Подовжити', 'Lengthen') : tune.kind === 'reserve' ? t('Лишити місце', 'Leave room') : t('Вкоротити', 'Shorten')}</Act><Act onClick={done}>{t('Лишити, як є', 'Leave as is')}</Act></div></div>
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
  const main = map.main ? causes().find(c => c.id === map.main)! : null

  return (
    <Dialog title={at === 'sum' ? t(`Тиждень від ${date(past)}`, `Week of ${date(past)}`) : at === 'old' ? t('Що з цим робити?', 'What to do with these?') : t('Важливе цього тижня', 'What matters this week')} wide onClose={() => app.over(null)}
      foot={<><Act main onClick={next}>{step < steps.length - 1 ? t('Далі', 'Next') : t('Огляд закінчено', 'Finish review')}</Act>{step > 0 && <Act onClick={() => setStep(step - 1)}>{t('Назад', 'Back')}</Act>}</>}>
      {at === 'sum' && <>
        {st.doneIds.length ? <><p className="lead">{t(`Зроблено ${count(st.doneIds.length, ['справу', 'справи', 'справ'], ['task', 'tasks'])} за ${hours(st.workedMin)}. ${st.calmDays === st.activeDays ? 'Усі дні в межах метра.' : `У межах метра ${count(st.calmDays, ['день', 'дні', 'днів'], ['day', 'days'])} з ${st.activeDays}.`}`, `${count(st.doneIds.length, ['справу', 'справи', 'справ'], ['task', 'tasks'])} done in ${hours(st.workedMin)}. ${st.calmDays === st.activeDays ? 'Every day stayed within the ruler.' : `${count(st.calmDays, ['день', 'дні', 'днів'], ['day', 'days'])} of ${st.activeDays} stayed within the ruler.`}`)}</p>
          <ul className="shares">{shares.map(([id, m]) => <li key={id || 'free'}><span>{id ? world.goals[id] && named(world.goals[id]).title : t('Вільні справи', 'Loose tasks')}</span><i style={{ width: `${(m / top) * 100}%` }} /><b>{about(m)}</b></li>)}</ul>
          <ul className="wood-list">{st.doneIds.slice(-12).map(id => <li key={id}>{world.cards[id]!.title}</li>)}</ul></>
          : <p className="lead">{t('Тиждень без дощок. Таке буває, новий починається з чистого аркуша.', 'A week without planks. It happens, and the new one starts with a clean sheet.')}</p>}
        {load.level !== 'ok' && <p>{t(`За сім днів разом із парами й роботою вийшло ${hours(load.min)}. Після 48 годин на тиждень стає важче відновитись за ніч.`, `With classes and your job, the last seven days add up to ${hours(load.min)}. Past 48 hours a week it gets harder to recover overnight.`)}</p>}
        {main && <p>{t(`Найчастіше справи зупиняє «${main.name.toLowerCase()}». Тут допомагає: ${main.act.toLowerCase()}.`, `What stops your tasks most often: “${main.name.toLowerCase()}”. What helps: ${main.act.toLowerCase()}.`)}</p>}
        {risks.length > 0 && <div className="ask"><p>{risks.map(r => t(`${cap(tillDay(r.due, view.day))} роботи на ${about(r.needMin)}, місця ${about(r.haveMin)}.`, `${cap(tillDay(r.due, view.day))} there's ${about(r.needMin)} of work and ${about(r.haveMin)} of room.`)).join(' ')}</p><div className="acts"><Act onClick={() => { app.over(null); app.bar({ k: 'risk', cardIds: risks.flatMap(r => r.cardIds) }) }}>{t('Показати ці справи', 'Show these tasks')}</Act></div></div>}
        {tune && !gone.has('tune') && <Advice tune={tune} week={week} done={() => hide('tune')} />}
      </>}
      {at === 'old' && <>
        <p className="lead">{left.length ? t('Кілька справ, які давно лежать. Будь-яка відповідь добра.', 'A few tasks that have been lying around. Any answer is fine.') : t('Тут чисто.', 'All clear here.')}</p>
        <ul className="old">{left.map(({ cardId, why }) => { const c = world.cards[cardId]!; return <li key={cardId}>
          <p><b>{c.title}</b><small>{[where(world, c), why === 'passed' ? t('строк минув', 'overdue') : why === 'returned' ? t('поверталась тричі', 'came back three times') : why === 'dream' ? t('колись', 'someday') : t('давно лежить', 'lying here a while')].filter(Boolean).join(', ')}</small></p>
          <div className="acts">
            {why === 'dream' ? <><Act onClick={() => { app.restore(cardId); app.over({ k: 'review' }); hide(cardId) }}>{t('Уже на часі', 'Its time has come')}</Act><Act onClick={() => { app.act(keep(view, cardId)); hide(cardId) }}>{t('Хай лежить', 'Let it lie')}</Act></> : <>
            {why === 'passed' ? <Act onClick={() => { app.act(dropDates(view, [cardId]), t('Дату знято', 'Date cleared')); hide(cardId) }}>{t('Без дати', 'No date')}</Act> : <Act onClick={() => { app.act(keep(view, cardId)); hide(cardId) }}>{t('Лишити', 'Keep')}</Act>}
            {why === 'returned' ? <Act onClick={() => app.over({ k: 'stuck', id: cardId })}>{t('Що тримає?', `What's holding it?`)}</Act> : <Act onClick={() => { app.act(smaller(view, cardId), t('Справу зменшено', 'Task made smaller')); hide(cardId) }}>{t('Зменшити', 'Make smaller')}</Act>}
            <Act onClick={() => { app.rest(cardId, addDays(view.day, 30)); app.over({ k: 'review' }); hide(cardId) }}>{t('За місяць', 'In a month')}</Act></>}
            <Act onClick={() => { app.letGo(cardId); hide(cardId) }}>{t('Відпустити', 'Let go')}</Act>
          </div></li> })}</ul>
      </>}
      {at === 'focus' && <>
        <p className="lead">{t('Вибери до трьох напрямків. Їхні справи проситимуться на аркуш першими.', 'Pick up to three sections. Their tasks will be first in line for the sheet.')}</p>
        {goalsOf(world).map(g => { const dirs = dirsOf(world, g.id); return dirs.length > 0 && <fieldset key={g.id} className="choice where"><legend>{g.title}</legend><div className="dirs"><Hull className="hull mid" of={dirs.length} fill={dirs.map(d => Number(focus.includes(d.id)))} /><div>{dirs.map(d => { const on = focus.includes(d.id); return <button key={d.id} type="button" className="chip" aria-pressed={on} disabled={!on && focus.length >= 3} onClick={() => app.act(setFocus(view, on ? focus.filter(x => x !== d.id) : [...focus, d.id], week))}>{d.title}</button> })}</div></div></fieldset> })}
        {!goalsOf(world).length && <p className="hint">{t('Цілей ще немає. Їх закладають на верфі.', `No goals yet. They're laid down at the shipyard.`)}</p>}
      </>}
    </Dialog>
  )
}
