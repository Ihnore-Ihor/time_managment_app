/** Що програма зрозуміла з рядка думки, словами для людини: «Завтра», «14:00», «40 хв». Дотик по слову знімає його або вмикає. */
import { daysBetween, type Clock, type Day } from '@app/rules'
import { t } from '@app/lang'
import { cap, date, dayTitle, daysWords, dur, durRange, eventWhen, fromTo, hhmm, paceWords, plainDay, repeatWords, spanWords, tillDay } from '../text.ts'
import { parseThoughts, type Choice, type Mark, type Thought } from './parse.ts'

/** on: діє. from: слова, з яких це взято. */
export interface Heard { key: string; on: boolean; label: string; from: string }
export const NO_CHOICE: Choice = { no: new Set(), yes: new Set() }

/** Дотик: зняти прочитане, повернути зняте або прийняти пропозицію. */
export function touched({ no, yes }: Choice, m: Pick<Mark, 'key' | 'on'>): Choice {
  const n = new Set(no), y = new Set(yes)
  if (y.delete(m.key) || n.delete(m.key)) return { no: n, yes: y }
  if (m.on) n.add(m.key); else y.add(m.key)
  return { no: n, yes: y }
}

/** «Завтра», «Пʼятниця, 25 грудня», «3 березня 2028»: дату видно завжди, коли є в чому помилитись. */
function dayLabel(day: Day, now: Day): string {
  const n = daysBetween(now, day)
  return n >= 0 && n < 2 ? cap(plainDay(day, now)) : n > 330 ? `${date(day)}${t(' ', ', ')}${day.slice(0, 4)}` : dayTitle(day)
}
function dueLabel(day: Day, now: Day): string {
  const n = daysBetween(now, day)
  return `${cap(tillDay(day, now))}${n > 1 && n < 7 ? `, ${date(day)}` : n > 330 ? `${t(' ', ', ')}${day.slice(0, 4)}` : ''}`
}
/** Слова одного прочитаного місця. x: думка, у якій воно діє. */
function labelOf(m: Mark, x: Thought, today: Day, clock: Clock): string {
  const dated = x.marks.some(k => k.on && k.kind === 'day') || !!x.repeat
  switch (m.kind) {
    case 'day': return x.due === m.day && !x.on && !x.at && !x.repeat ? dueLabel(m.day!, today) : dayLabel(m.day!, today)
    case 'due': return dueLabel(m.day!, today)
    case 'clock': {
      const at = x.bell ?? x.at
      if (!at) return m.min === undefined ? cap(m.words) : hhmm(m.min)
      // Довжину дала сама година: «з 10 до 12». Вона має бути видна тут, бо окремого слова про неї немає.
      const till = x.at && !x.at.to && x.estimateMin && !x.marks.some(k => k.on && k.kind === 'size') ? `–${hhmm(at.min + x.estimateMin)}` : '', at_ = x.at?.to ? { day: at.day, min: at.min } : at
      const when = dated || x.at?.to ? hhmm(at.min) : eventWhen(at_, clock.day)
      return (x.bell ? t(`Нагадаю ${dated ? `о ${when}` : when}`, `Remind ${dated ? `at ${when}` : when}`) : cap(when)) + till
    }
    case 'alt': return t(`Або ${hhmm(m.min!)}`, `Or ${hhmm(m.min!)}`)
    case 'repeat': return cap(x.repeat ? repeatWords(x.repeat) : daysWords(x.pace?.days ?? [0, 1, 2, 3, 4, 5, 6]))
    case 'pace': return x.pace?.min && !x.pace.days ? cap(paceWords(x.pace)) : x.pace?.min ? dur(x.pace.min) : x.pace ? t('Потроху', 'Little by little') : cap(m.words)
    case 'size': return x.rough ? durRange(x.rough.from, x.rough.to) : x.estimateMin ? dur(x.estimateMin) : x.pace?.min ? (x.pace.days ? t(`По ${dur(x.pace.min)}`, `${dur(x.pace.min)} each`) : cap(paceWords(x.pace))) : cap(m.words)
    case 'trip': return x.at?.to ? cap(fromTo(x.at.day, x.at.to)) : cap(m.words)
    case 'span': return x.vague?.span ? cap(spanWords(x.vague.span.from, x.vague.span.to, today)) : cap(m.words)
    case 'after': return cap(m.words)
    case 'someday': return t('Колись', 'Someday')
  }
}

/** Ряд завжди в одному порядку: спершу коли, потім скільки. Місце слова не залежить від того, чи воно діє. */
const ORDER: Mark['kind'][] = ['trip', 'day', 'span', 'after', 'someday', 'repeat', 'clock', 'alt', 'size', 'pace', 'due']

/** Порожньо, коли читати нема чого або думок одразу кілька: тоді ряд слів лише плутав би. */
export function heard(text: string, today: Day, clock: Clock, choice: Choice = NO_CHOICE): Heard[] {
  const read = (c: Choice) => parseThoughts(text, today, clock, c), list = read(choice)
  if (list.length !== 1) return []
  const x = list[0]!
  return [...x.marks].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)).map(m => {
    // Те, що не діє, підписуємо так, як воно виглядало б, якби діяло.
    const y = m.on || m.kind === 'alt' ? x : read(touched(choice, m))[0]!, own = m.on ? m : y.marks.find(k => k.key === m.key) ?? m
    return { key: m.key, on: m.on, label: labelOf(own, y, today, clock), from: m.words }
  })
}
