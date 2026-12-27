import { addDays, dayAt, daysBetween, instantOf, minuteOfDay } from './time.ts'
import { turnFrom } from './turns.ts'
import { linksOf } from './when.ts'
import type { Card, Change, Clock, Day, Happening, Id, Ms, When, World } from './types.ts'

/**
 * Події з годиною. Подія є фактом, а не планом: її не можна зробити наперед, посунути, бо день повний,
 * чи обміняти на іншу справу. Місце для неї звільняє решта дня.
 */

/** Логічний день події: о другій ночі ще триває вчорашній. */
export const eventDay = (world: World, at: Clock): Day => (at.min < world.me.dayStartMin ? addDays(at.day, -1) : at.day)

/** Довших подій програма не знає: рік у відпустці є вже не подією. */
const LONGEST = 92
/** Останній день події. У звичайної він той самий, що й перший. */
export const eventEnd = (world: World, at: Happening): Day => {
  const from = eventDay(world, at)
  return at.to && at.to > from ? (daysBetween(from, at.to) < LONGEST ? at.to : addDays(from, LONGEST - 1)) : from
}
export const isLong = (world: World, at: Happening | null): at is Happening => !!at && eventEnd(world, at) > eventDay(world, at)
/** Усі дні події, від першого. */
export function eventDays(world: World, at: Happening): Day[] {
  const out: Day[] = [], end = eventEnd(world, at)
  for (let d = eventDay(world, at); d <= end; d = addDays(d, 1)) out.push(d)
  return out
}
/** Та сама подія, перенесена так, щоб починалась цього дня календаря. */
export const moveEvent = (at: Happening, day: Day): Happening => ({ ...at, day, ...(at.to && { to: addDays(at.to, daysBetween(at.day, day)) }) })

/** День календаря для години min у цьому логічному дні. */
export const calendarDay = (world: World, day: Day, min: number): Day => (min < world.me.dayStartMin ? addDays(day, 1) : day)

/** Мить на годиннику людини. */
export const instantAt = (world: World, clock: Clock, zone: string): Ms => instantOf(eventDay(world, clock), clock.min, zone, world.me.dayStartMin)

/** Котра година в цю мить там, де людина. */
export const clockOf = (at: Ms, zone: string): Clock => ({ day: dayAt(at, zone, 0), min: minuteOfDay({ at, zone }) })

export const isEventOn = (world: World, card: Card, day: Day): boolean => !!card.at && eventDay(world, card.at) <= day && eventEnd(world, card.at) >= day
/** Подія попереду, після цього дня: робити її ще рано. */
export const isAhead = (world: World, card: Card, day: Day): boolean => !!card.at && eventDay(world, card.at) > day

/** Подія вже минула, а її так і не відмітили. Братися за неї знову нема чого: лікар учора був або його вже не буде. Про неї питає огляд тижня. */
export const isPast = (world: World, card: Card, day: Day): boolean => !!card.at && !card.repeat && eventEnd(world, card.at) < day && !(card.due && card.due >= day)

/** Наступний раз події, що повторюється: перший не раніше за день from. */
export function nextTurn(world: World, card: Card, from: Day): Happening | null {
  if (!card.at || !card.repeat) return null
  const shift = daysBetween(card.at.day, eventDay(world, card.at)) // о другій ночі триває вчорашній день
  return moveEvent(card.at, addDays(turnFrom(card.repeat, eventDay(world, card.at), from), -shift))
}

/**
 * Урок, який забули відмітити, не має мовчати наступного тижня: подія, що повторюється, після свого дня сама
 * переходить на наступний раз. Скільки разів минуло, стільки й забуто.
 */
export function rollEvents(world: World, day: Day): Change[] {
  const out: Change[] = []
  for (const id in world.cards) {
    const c = world.cards[id]!
    if (!c.repeat || !c.at || eventEnd(world, c.at) >= day || !(c.state === 'open' || c.state === 'waiting' || c.state === 'sleeping')) continue
    out.push({ table: 'cards', id, set: { at: nextTurn(world, c, day), ...(c.checks.some(x => x.done) && { checks: c.checks.map(x => ({ ...x, done: false })) }) } })
    // Хто чекав на цей урок, дочекався: інакше його дата щотижня тікала б далі й не настала б ніколи.
    for (const w in world.cards) {
      const x = world.cards[w]!
      if (!(x.state === 'open' || x.state === 'waiting' || x.state === 'sleeping')) continue
      if (linksOf(x.when).includes(id)) out.push({ table: 'cards', id: w, set: { when: past(x.when!, id, c.title, eventEnd(world, c.at)) } })
      // Готувались саме до цього разу: строк лишається за ним, а не перескакує на наступний.
      if (x.before?.id === id) out.push({ table: 'cards', id: w, set: { before: null, due: addDays(eventDay(world, c.at), -x.before.days) } })
    }
  }
  return out
}

/** Одне з того, на що чекали, вже було. Решта лишається, а як це було останнє, далі пам'ятаємо його словами. */
function past(w: When, id: Id, what: string, day: Day): When {
  const [first, ...also] = linksOf(w).filter(x => x !== id)
  return first ? { ...w, id: first, also } : { ...w, id: null, also: [], gap: 0, what, day: w.gap ? addDays(day, w.gap - 1) : day }
}

/** Поїздка скінчилась: робити з нею більше нічого, тож вона закривається сама останнім своїм днем. */
export function endTrips(world: World, day: Day, now: Ms): Change[] {
  const out: Change[] = []
  for (const id in world.cards) {
    const c = world.cards[id]!
    if (c.repeat || !isLong(world, c.at) || eventEnd(world, c.at) >= day || !(c.state === 'open' || c.state === 'waiting' || c.state === 'sleeping')) continue
    out.push({ table: 'cards', id, set: { state: 'done', until: null, doneAt: now, doneDay: eventEnd(world, c.at), actualMin: null, actualFrom: null } })
  }
  return out
}

/**
 * Поїздку продовжили на одному пристрої, а інший цього ще не бачив і закрив її сам, за старим кінцем. Така
 * відкривається знову. Закриту людиною не чіпаємо: у неї день «зроблено» той самий, що й день натискання.
 */
export function resumeTrips(world: World, day: Day, zone: string): Change[] {
  const out: Change[] = []
  for (const id in world.cards) {
    const c = world.cards[id]!
    if (c.state !== 'done' || c.repeat || c.actualFrom || !c.doneAt || !c.doneDay || !isLong(world, c.at) || eventEnd(world, c.at) < day) continue
    if (c.doneDay < eventEnd(world, c.at) && c.doneDay < dayAt(c.doneAt, zone, world.me.dayStartMin)) out.push({ table: 'cards', id, set: { state: 'open', doneAt: null, doneDay: null } })
  }
  return out
}
