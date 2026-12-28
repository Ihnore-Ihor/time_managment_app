import type { Day, Min, Ms, Now, World } from './types.ts'

const DAY_MS = 86_400_000
const formats = new Map<string, Intl.DateTimeFormat>()

function format(zone: string): Intl.DateTimeFormat {
  let f = formats.get(zone)
  if (!f) {
    const make = (timeZone: string) => new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23',
      year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric',
    })
    try { f = make(zone) } catch { f = make('UTC') } // невідомий пояс не має ламати день
    formats.set(zone, f)
  }
  return f
}

/** Скільки місцевий час випереджає UTC у цю мить, мс. */
function offset(at: Ms, zone: string): Ms {
  const p: Record<string, number> = {}
  for (const { type, value } of format(zone).formatToParts(at)) p[type] = Number(value)
  const local = Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!)
  return local - Math.floor(at / 1000) * 1000
}

const nums = new Map<Day, number>()
const num = (day: Day): number => {
  let n = nums.get(day)
  if (n === undefined) {
    const [y, m, d] = day.split('-').map(Number)
    n = Date.UTC(y!, m! - 1, d!) / DAY_MS
    if (nums.size > 5000) nums.clear()
    nums.set(day, n)
  }
  return n
}
const str = (n: number): Day => new Date(n * DAY_MS).toISOString().slice(0, 10)

export const addDays = (day: Day, n: number): Day => str(num(day) + n)
/** Скільки днів від a до b. Рахується за календарем, тому доба на 23 чи 25 годин не заважає. */
export const daysBetween = (a: Day, b: Day): number => num(b) - num(a)
/** 0 понеділок … 6 неділя. */
export const weekday = (day: Day): number => (((num(day) + 3) % 7) + 7) % 7
export const weekOf = (day: Day): Day => addDays(day, -weekday(day))

/** Логічний день для миті: усе до dayStartMin належить учорашньому дню. */
export function dayAt(at: Ms, zone: string, dayStartMin: Min): Day {
  return str(Math.floor((at + offset(at, zone) - dayStartMin * 60_000) / DAY_MS))
}

/** Мить, коли в логічному дні настає місцевий час min. Час до dayStartMin належить уже наступній добі. */
export function instantOf(day: Day, min: Min, zone: string, dayStartMin: Min): Ms {
  const local = num(day) * DAY_MS + (min < dayStartMin ? min + 1440 : min) * 60_000
  const a = local - offset(local, zone)
  const b = local - offset(a, zone) // друга спроба потрібна біля переведення годинника
  // Часу, який навесні перестрибнули, не існує: беремо мить перед стрибком, щоб не потрапити в наступний день.
  return b + offset(b, zone) === local ? b : Math.min(a, b)
}

/** «Закінчую о третій», «о шостій ранку»: до цієї години це ніч після дня, а не його ранок. */
export const NIGHT_TILL = 600
/** Сказана година завершення в хвилинах від півночі, з якої день почався: третя ночі це 1620. */
export const endMin = (min: Min): Min => (min < NIGHT_TILL ? min + 1440 : min)

/** До котрого дня належить мить. Хто після початку нової доби ще не лягав, у того триває попередній день: DayRec.up. */
export function livedDay(world: World, at: Ms, zone: string): Day {
  const day = dayAt(at, zone, world.me.dayStartMin), before = addDays(day, -1), up = world.days[before]?.up
  return up && at < up.by ? before : day
}

/**
 * Сьогодні. Уже початий день не відступає: ні тоді, коли людина перелетіла на захід і календар відступив на день, ні тоді,
 * коли вона сама почала новий день посеред безсонної ночі. Прожити день двічі не можна.
 */
export function today(world: World, now: Now): Day {
  const day = dayAt(now.at, now.zone, world.me.dayStartMin), next = addDays(day, 1)
  return world.days[next]?.seen ? next : world.days[day]?.seen ? day : livedDay(world, now.at, now.zone)
}

/** Місцевий час дня в хвилинах від опівночі. */
export function minuteOfDay(now: Now): Min {
  const local = now.at + offset(now.at, now.zone)
  return Math.floor((((local % DAY_MS) + DAY_MS) % DAY_MS) / 60_000)
}
