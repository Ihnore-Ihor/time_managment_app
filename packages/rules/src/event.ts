import { addDays, dayAt, daysBetween, instantOf, minuteOfDay } from './time.ts'
import type { Card, Change, Clock, Day, Happening, Ms, World } from './types.ts'

/**
 * Події з годиною. Подія є фактом, а не планом: її не можна зробити наперед, посунути, бо день повний,
 * чи обміняти на іншу справу. Місце для неї звільняє решта дня.
 */

/** Логічний день події: о другій ночі ще триває вчорашній. */
export const eventDay = (world: World, at: Clock): Day => (at.min < world.me.dayStartMin ? addDays(at.day, -1) : at.day)

/** День календаря для години min у цьому логічному дні. */
export const calendarDay = (world: World, day: Day, min: number): Day => (min < world.me.dayStartMin ? addDays(day, 1) : day)

/** Мить на годиннику людини. */
export const instantAt = (world: World, clock: Clock, zone: string): Ms => instantOf(eventDay(world, clock), clock.min, zone, world.me.dayStartMin)

/** Котра година в цю мить там, де людина. */
export const clockOf = (at: Ms, zone: string): Clock => ({ day: dayAt(at, zone, 0), min: minuteOfDay({ at, zone }) })

export const isEventOn = (world: World, card: Card, day: Day): boolean => !!card.at && eventDay(world, card.at) === day
/** Подія попереду, після цього дня: робити її ще рано. */
export const isAhead = (world: World, card: Card, day: Day): boolean => !!card.at && eventDay(world, card.at) > day

/** Наступний раз події, що повторюється: перший не раніше за день from. */
export function nextTurn(world: World, card: Card, from: Day): Happening | null {
  if (!card.at || !card.repeat) return null
  const every = Math.max(1, Math.round(card.repeat.everyDays))
  const missed = Math.max(0, Math.ceil(daysBetween(eventDay(world, card.at), from) / every))
  return { ...card.at, day: addDays(card.at.day, every * missed) }
}

/**
 * Урок, який забули відмітити, не має мовчати наступного тижня: подія, що повторюється, після свого дня сама
 * переходить на наступний раз. Скільки разів минуло, стільки й забуто.
 */
export function rollEvents(world: World, day: Day): Change[] {
  const out: Change[] = []
  for (const id in world.cards) {
    const c = world.cards[id]!
    if (!c.repeat || !c.at || eventDay(world, c.at) >= day || !(c.state === 'open' || c.state === 'waiting' || c.state === 'sleeping')) continue
    out.push({ table: 'cards', id, set: { at: nextTurn(world, c, day), ...(c.checks.some(x => x.done) && { checks: c.checks.map(x => ({ ...x, done: false })) }) } })
  }
  return out
}
