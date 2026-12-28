/** «Повернути, як у файлі»: спершу видно, що саме зміниться, і лише тоді воно міняється. */
import { useMemo, useState } from 'react'
import { apply, backTo, clockOf, eventEnd, look, type Card, type Day, type Goal, type Id, type Ms, type View, type World } from '@app/rules'
import { app, useApp } from '../data/app.ts'
import { and, atTime, count, date, dueWord, dur, eventWhen, guess, onDay, paceWords, repeatWords, whenWords } from '../text.ts'
import { Act, Dialog } from '../ui/bits.tsx'
import { named } from '../data/home.ts'
import { saveCopy } from './Settings.tsx'
import { t } from '@app/lang'

interface Row { key: string; name: string; what: string[] }
const differ = (a: unknown, b: unknown) => JSON.stringify(a ?? null) !== JSON.stringify(b ?? null)

/** Чим стане стан: словами про те, що людина побачить. */
function stateWord(was: Card['state'], will: Card['state']): string {
  if (will === 'done') return t('знову зроблена', 'done again')
  if (will === 'released') return t('буде відпущена', 'will be let go')
  if (will === 'split') return t('знову розділена на частини', 'cut into parts again')
  if (was === 'done') return t('знову не зроблена', 'not done again')
  if (was === 'released') return t('повернеться', 'comes back')
  if (was === 'split') return t('знову одна', 'in one piece again')
  return will === 'sleeping' ? t('спатиме', 'will be asleep') : will === 'waiting' ? t('чекатиме', 'will be waiting') : t('знову відкрита', 'open again')
}

const planned = (view: View, id: Id): Day[] => (view.byCard.get(id) ?? []).filter(p => p.offAt === null && p.day >= view.day).map(p => p.day).sort()

function cardWords(was: View, will: View, a: Card, b: Card): string[] {
  const out: string[] = [], day = will.day, open = b.state !== 'done' && b.state !== 'released' && b.state !== 'split'
  if (a.state !== b.state) out.push(stateWord(a.state, b.state))
  if (a.title !== b.title) out.push(t(`назва «${b.title}»`, `named “${b.title}”`))
  if (a.directionId !== b.directionId) { const d = b.directionId ? will.world.directions[b.directionId] : null, g = d && will.world.goals[d.goalId]; out.push(g ? t(`у цілі «${named(g).title}»`, `in the goal “${named(g).title}”`) : t('без цілі', 'no goal')) }
  if (differ(guess(a), guess(b))) out.push(guess(b) ? t(`оцінка ${guess(b)}`, `guess: ${guess(b)}`) : t('без оцінки', 'no guess'))
  if (a.due !== b.due && !b.repeat) out.push(b.due ? dueWord(b.due, day) : t('без строку', 'no deadline'))
  if (differ(a.at, b.at)) out.push(b.at ? eventEnd(will.world, b.at) < day ? t('подія, що вже минула', 'an event that has passed') : t(`подія ${eventWhen(b.at, day)}`, `event ${eventWhen(b.at, day)}`) : t('без години', 'no set time'))
  const days = planned(will, b.id)
  if (open && !b.at && differ(planned(was, a.id), days)) out.push(days.length ? t(`на аркуші ${and(days.map(d => onDay(d, day)))}`, `on the sheet ${and(days.map(d => onDay(d, day)))}`) : t('не на аркуші', 'off the sheet'))
  if (open && differ(a.when, b.when)) out.push(b.when ? whenWords(will.world, b, day) : t('без приблизного часу', 'no rough time'))
  if (differ(a.repeat, b.repeat)) out.push(b.repeat ? repeatWords(b.repeat) : t('без ритму', 'no rhythm'))
  if (differ(a.pace, b.pace)) out.push(b.pace ? t(`потроху, ${paceWords(b.pace)}`, `little by little, ${paceWords(b.pace)}`) : t('не потроху', 'not little by little'))
  if (differ(a.checks, b.checks)) out.push(b.checks.length ? t(`кроків ${b.checks.length}, зроблено ${b.checks.filter(c => c.done).length}`, `steps: ${b.checks.length}, done: ${b.checks.filter(c => c.done).length}`) : t('без кроків', 'no steps'))
  if (a.firstStep !== b.firstStep) out.push(b.firstStep ? t(`перший крок «${b.firstStep}»`, `first step “${b.firstStep}”`) : t('без першого кроку', 'no first step'))
  if (a.doneWhen !== b.doneWhen) out.push(b.doneWhen ? t(`готово, коли «${b.doneWhen}»`, `done when “${b.doneWhen}”`) : t('без «готово, коли»', 'no “done when”'))
  if (differ(a.remind, b.remind) || differ(a.bell, b.bell)) out.push(t('нагадування', 'reminders'))
  if (differ([a.type, a.energy, a.pull, a.timebox], [b.type, b.energy, b.pull, b.timebox])) out.push(t('вид роботи й сили', 'kind of work and energy'))
  if (b.state === 'done' && a.state === 'done' && a.actualMin !== b.actualMin) out.push(t('скільки забрала', 'how long it took'))
  return out
}

const GOAL = (s: Goal['state']) => (s === 'active' ? t('знову на стапелі', 'on the slipway again') : s === 'asleep' ? t('спатиме', 'will be asleep') : s === 'done' ? t('знову завершена', 'complete again') : t('буде відпущена', 'will be let go'))
function goalWords(was: View, will: View, a: Goal, b: Goal): string[] {
  const out: string[] = [], dirs = (w: World) => Object.values(w.directions).filter(d => d.goalId === b.id && d.state !== 'done').map(d => named(d).title).sort()
  if (a.state !== b.state) out.push(GOAL(b.state))
  if (a.title !== b.title) out.push(t(`назва «${named(b).title}»`, `named “${named(b).title}”`))
  if (a.due !== b.due) out.push(b.due ? dueWord(b.due, will.day) : t('без строку', 'no deadline'))
  if (a.doneWhen !== b.doneWhen) out.push(b.doneWhen ? t(`готово, коли «${b.doneWhen}»`, `done when “${b.doneWhen}”`) : t('без «готово, коли»', 'no “done when”'))
  if (a.why !== b.why) out.push(b.why ? t(`навіщо: «${b.why}»`, `why: “${b.why}”`) : t('без «навіщо»', 'no “why”'))
  if (differ(dirs(was.world), dirs(will.world))) out.push(dirs(will.world).length ? t(`відсіки: ${dirs(will.world).join(', ')}`, `sections: ${dirs(will.world).join(', ')}`) : t('без відсіків', 'no sections'))
  return out
}

/** Рядок на кожну ціль і справу, які людина побачить іншими. Дрібне, чого на екрані немає, не називаємо. */
export function rowsOf(was: View, will: View): Row[] {
  const goals: Row[] = [], cards: Row[] = [], rest: Row[] = [], a = was.world, b = will.world
  for (const g of Object.values(b.goals)) { const old = a.goals[g.id], what = old ? goalWords(was, will, old, g) : [t('зʼявиться', 'appears')]; if (what.length) goals.push({ key: g.id, name: named(old ?? g).title, what }) }
  for (const c of Object.values(b.cards)) { const old = a.cards[c.id], what = old ? cardWords(was, will, old, c) : c.state === 'released' ? [] : [t('зʼявиться', 'appears')]; if (what.length) cards.push({ key: c.id, name: (old ?? c).title, what }) }
  const days = Object.values(b.days).filter(d => d.id >= will.day && (['free', 'kind', 'low', 'outside', 'endsAt', 'upTo'] as const).some(k => differ(a.days[d.id]?.[k], d[k])) || d.id === will.day && !!a.days[d.id]?.closedAt !== !!d.closedAt).map(d => onDay(d.id, will.day))
  if (days.length) rest.push({ key: 'days', name: t('Час окремих днів', 'Time on single days'), what: days })
  const me: string[] = []
  const week = b.me.free?.reduce((sum, min) => sum + min, 0)
  if (differ(a.me.free, b.me.free) && week) me.push(t(`час на справи ${dur(week)} на тиждень`, `time for tasks: ${dur(week)} a week`))
  else if (differ(a.me.free, b.me.free) || (['outside', 'auto', 'shifts', 'dayStartMin', 'endsAt', 'aimEnd'] as const).some(k => differ(a.me[k], b.me[k]))) me.push(t('час на справи', 'time for tasks'))
  if (differ(a.me.notices, b.me.notices)) me.push(t('сповіщення', 'notifications'))
  if (a.me.mute !== b.me.mute || differ(a.me.tune, b.me.tune)) me.push(t('слова й міра Майстра', `the Shipwright's words and measure`))
  if (me.length) rest.push({ key: 'me', name: t('Налаштування', 'Settings'), what: me })
  const order = (x: Row, y: Row) => (x.name < y.name ? -1 : x.name > y.name ? 1 : 0)
  return [...goals.sort(order), ...cards.sort(order), ...rest]
}

export const copyWhen = (at: Ms, view: View): string => { const c = clockOf(at, view.now.zone); return `${date(c.day)} ${atTime(c.min)}` }

const FIRST = 12
export function Back({ at, file, stale }: { at: Ms | null; file: World; stale: boolean }) {
  const { view } = useApp(), [all, setAll] = useState(false)
  const rows = useMemo(() => rowsOf(view, look(apply(view.world, backTo(view, file)), view.now)), [view, file])
  const fresh = Object.values(view.world.cards).filter(c => !file.cards[c.id] && !c.repeat && c.state !== 'released' && c.state !== 'split').length
  const close = () => app.over({ k: 'settings' }), shown = all ? rows : rows.slice(0, FIRST)
  return (
    <Dialog title={t('Повернути, як у файлі', 'Make it match the file')} onClose={close} wide scroll foot={rows.length > 0
      ? <><Act main onClick={() => app.backTo(file)}>{t('Повернути, як у файлі', 'Make it match')}</Act><Act onClick={close}>{t('Лишити, як є', 'Leave as is')}</Act></>
      : <Act main onClick={close}>{t('Добре', 'OK')}</Act>}>
      {at !== null && <p>{t(`Копію зроблено ${copyWhen(at, view)}.`, `The backup was made ${copyWhen(at, view)}.`)}</p>}
      {rows.length === 0 ? <p>{t('Твої справи вже такі самі, як у файлі.', 'Your tasks already match the file.')}</p> : <>
        <p className="but">{t('Ось що стане іншим на всіх твоїх пристроях:', 'This is what will change on all your devices:')}</p>
        <ul className="awake back">{shown.map(r => <li key={r.key}><b>{r.name}</b><span>{r.what.join(', ')}</span></li>)}</ul>
        {rows.length > shown.length && <button type="button" className="txt" onClick={() => setAll(true)}>{t(`Показати ще ${rows.length - shown.length}`, `Show ${rows.length - shown.length} more`)}</button>}
        <p className="hint">{t('Записаний час і минулі дні лишаться.', 'Recorded time and past days stay.')}{fresh ? t(` Лишиться й те, що записано після копії: ${count(fresh, ['справа', 'справи', 'справ'], ['task', 'tasks'])}.`, ` So does what you added after the backup: ${count(fresh, ['справа', 'справи', 'справ'], ['task', 'tasks'])}.`) : ''}</p>
        <p className="hint">{t('Передумаєш, повернеш усе назад у налаштуваннях, у розділі «Копія», на цьому самому пристрої.', `If you change your mind, you can undo it in Settings, under Backup, on this same device.`)} <button type="button" className="txt" onClick={() => saveCopy()}>{t('Зберегти нинішнє у файл', 'Save the current state to a file')}</button></p>
      </>}
      {stale && <p className="trouble" role="status">{t('Зараз немає звʼязку із сервером. Те, що змінено на інших пристроях і ще не дійшло сюди, може змінити результат.', `There's no connection to the server right now. Changes from your other devices that haven't arrived yet may alter the result.`)}</p>}
    </Dialog>
  )
}
