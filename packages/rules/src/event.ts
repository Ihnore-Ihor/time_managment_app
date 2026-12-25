import { addDays, dayAt, instantOf, minuteOfDay } from './time.ts'
import type { Card, Clock, Day, Ms, World } from './types.ts'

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
