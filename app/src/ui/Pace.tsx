/** «Потроху»: як справа розійдеться по днях і скільки на день. Те саме в смужці дій і в картці справи. */
import { useState } from 'react'
import { isOpen, paceState, weekday, type Card, type PaceState, type View } from '@app/rules'
import { app, useApp } from '../data/app.ts'
import { count, date, dur, onDay, shortDay, tillDay } from '../text.ts'
import { sound } from './sound.ts'
import { cx } from './bits.tsx'
import { t } from '@app/lang'

const AMOUNTS = [15, 30, 60, 90, 120]
const SHOWN = 7
/** «1:15». Сім стовпчиків у ряд не лишають місця на «1 год 15 хв»; читачеві екрана кажемо повністю. */
const clockLike = (min: number) => `${Math.floor(min / 60)}:${String(Math.round(min) % 60).padStart(2, '0')}`

/** Дні попереду стовпчиками. Порожніх не показуємо: того дня просто нічого. */
export function Strip({ state }: { state: PaceState }) {
  const { view } = useApp(), all = state.days.filter(d => d.min > 0), days = all.slice(0, SHOWN), top = Math.max(60, ...days.map(d => d.min))
  if (!days.length) return null
  return <ol className="spread" aria-label={t('Як це розійдеться по днях', 'How it spreads over the days')}>
    {days.map(d => <li key={d.day} className={cx(d.day === view.day && 'now')}>
      <span aria-hidden="true">{clockLike(d.min)}</span><i aria-hidden="true" style={{ height: `${Math.round(8 + 34 * d.min / top)}px` }} /><b aria-hidden="true">{shortDay(weekday(d.day))}</b>
      <span className="sr">{onDay(d.day, view.day)}: {dur(d.min)}</span>
    </li>)}
    {all.length > SHOWN && <li className="rest"><span className="sr">{t('і далі', 'and so on')}</span><b aria-hidden="true">…</b></li>}
  </ol>
}

/** Одне речення про те, чим це скінчиться. Нестачу видно одразу, а не напередодні. */
export function paceSay(view: View, card: Card, s: PaceState): string {
  const days = s.days.filter(d => d.min > 0), n = days.length, last = days[n - 1], left = dur(s.leftMin), till = card.due ? tillDay(card.due, view.day) : ''
  if (s.shortMin > 0) return card.pace!.min && s.needMin && s.needMin > card.pace!.min
    ? t(`Так ${till} не вистачить ${dur(s.shortMin)}. Порівну вийде по ${dur(s.needMin)}.`, `At this rate you'd be ${dur(s.shortMin)} short ${till}. Split evenly it's ${dur(s.needMin)} a day.`)
    : t(`Навіть порівну не вистачить ${dur(s.shortMin)}: у днях немає більше місця. Краще зменшити справу або зрушити строк.`, `Even split evenly you'd be ${dur(s.shortMin)} short: the days have no more room. Better to trim the task or move the deadline.`)
  if (isOpen(card)) return card.due ? t(`${till[0]!.toUpperCase()}${till.slice(1)} це ${count(n, ['раз', 'рази', 'разів'], ['time', 'times'])}.`, `That's ${count(n, ['раз', 'рази', 'разів'], ['time', 'times'])} ${till}.`) : t('Кінця в неї немає. Пропустити день можна, він не накопичиться.', `It has no end. You can skip a day, it won't pile up.`)
  if (!last) return t('Лишилось зовсім трохи.', 'Only a little left.')
  const skip = t('Пропустиш день, решту поділю наново.', `Skip a day and I'll split the rest again.`)
  return card.due ? t(`Ще ${left} на ${count(n, ['день', 'дні', 'днів'], ['day', 'days'])}. ${skip}`, `${left} to go over ${count(n, ['день', 'дні', 'днів'], ['day', 'days'])}. ${skip}`)
    : days.reduce((sum, d) => sum + d.min, 0) >= s.leftMin - 1 ? t(`Ще ${left}, вийде десь до ${date(last.day)}. ${skip}`, `${left} to go, done around ${date(last.day)}. ${skip}`) : t(`Ще ${left}. ${skip}`, `${left} to go. ${skip}`)
}

/** Скільки на день і в які дні. Кожен дотик одразу показує, що з того вийде. */
export function PaceEdit({ card, wide }: { card: Card; wide?: boolean }) {
  const { view } = useApp(), p = card.pace, [some, setSome] = useState(!!p?.days), s = paceState(view, card)
  if (!p || !s) return null
  const can = !!card.due && !isOpenIf(card), set = (min: number | null, days: number[] | null) => { sound.play('pick'); app.setPace(card.id, { min, days }) }
  const toggle = (d: number) => { const on = p.days ?? [], next = on.includes(d) ? on.filter(x => x !== d) : [...on, d]; set(p.min, next.length ? next : null) }
  // «По 45 хв на день» пишуть словами: такого числа серед кнопок немає, а видно його має бути.
  const amounts = p.min && !AMOUNTS.includes(p.min) ? [...AMOUNTS, p.min].sort((a, b) => a - b) : AMOUNTS
  return <div className="pace">
    <Strip state={s} />
    <p className={cx('bar-s', s.shortMin > 0 && 'warn')} role="status">{paceSay(view, card, s)}</p>
    <div className="sizes six" role="group" aria-label={t('Скільки на день', 'How much a day')}>
      {can && <button type="button" aria-pressed={!p.min} onClick={() => set(null, p.days)}>{t('Порівну', 'Evenly')}</button>}
      {amounts.map(m => <button key={m} type="button" aria-pressed={p.min === m} onClick={() => set(m, p.days)}>{dur(m)}</button>)}
    </div>
    {some || wide ? <div className="week-row" role="group" aria-label={t('У які дні', 'On which days')}>{[0, 1, 2, 3, 4, 5, 6].map(d => <button key={d} type="button" aria-pressed={!!p.days?.includes(d)} onClick={() => toggle(d)}>{shortDay(d)}</button>)}</div>
      : <button type="button" className="txt" onClick={() => setSome(true)}>{t('Лише в певні дні тижня', 'Only on certain days of the week')}</button>}
  </div>
}
/** Без оцінки ділити порівну нема чого. */
const isOpenIf = (card: Card) => !card.estimateMin && !card.left
