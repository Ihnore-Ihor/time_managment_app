import { addDays, daysBetween, weekday, weekOf } from './time.ts'
import type { Change, Day, Repeat, World } from './types.ts'

/**
 * Ритми. Скільки разів пропустили, стільки й забуто: у ланцюжку завжди одна справа, і вона про найближчий раз.
 */

const parts = (day: Day) => ({ y: Number(day.slice(0, 4)), m: Number(day.slice(5, 7)) - 1 })
/** Число місяця. 31 лютого стає останнім днем лютого. */
function dateIn(y: number, m: number, date: number): Day {
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m, Math.min(Math.max(1, date), last))).toISOString().slice(0, 10)
}

export const every = (r: Repeat): number => Math.max(1, Math.round(r.everyDays) || 1)
/** Дні тижня, якщо ритм тримається них. Порожній перелік нічого не означає. */
export const onDays = (r: Repeat): number[] | null => {
  const days = [...new Set(r.days ?? [])].filter(d => d >= 0 && d < 7).sort((a, b) => a - b)
  return days.length ? days : null
}
export const perWeek = (r: Repeat): number | null => (!onDays(r) && r.times && r.times > 0 ? Math.min(7, Math.round(r.times)) : null)
export const byDate = (r: Repeat): boolean => !onDays(r) && !perWeek(r) && !!r.date
/** Ритм прив'язаний до календаря, а не до того, коли зробили востаннє. */
export const fixedTurns = (r: Repeat): boolean => onDays(r) !== null || byDate(r) || !perWeek(r) && r.from === 'calendar'

/**
 * Ритм із того, що сказала людина. everyDays у ритмах, прив'язаних до тижня чи числа, лишається приблизним: давніша програма
 * на іншому пристрої решти полів не знає, а чекати наступного разу має.
 */
export function repeatOf(r: Partial<Repeat>): Repeat {
  const days = [...new Set(r.days ?? [])].filter(d => d >= 0 && d < 7).sort((a, b) => a - b)
  if (days.length && days.length < 7) return { everyDays: Math.max(1, Math.round(7 / days.length)), from: 'calendar', days }
  if (!days.length && r.times) { const times = Math.min(7, Math.max(1, Math.round(r.times))); return { everyDays: Math.max(1, Math.round(7 / times)), from: 'done', times } }
  if (!days.length && r.date) return { everyDays: r.month === undefined ? 30 : 365, from: 'calendar', date: Math.min(31, Math.max(1, Math.round(r.date))), ...(r.month !== undefined && { month: r.month }) }
  return { everyDays: days.length ? 1 : Math.max(1, Math.round(r.everyDays ?? 1)), from: r.from ?? 'done' }
}
/** Найближчий день, якого цей ритм чекає сам. null: чекати нема чого, справу беруть, коли зручно. */
export const firstTurn = (r: Repeat, day: Day): Day | null => (onDays(r) || byDate(r) ? turnFrom(r, day, day) : null)

/** Перший раз не раніше за день from. base: день, на який чекали досі. */
export function turnFrom(r: Repeat, base: Day, from: Day): Day {
  const days = onDays(r)
  if (days) {
    for (let i = 0; i < 7; i++) { const d = addDays(from, i); if (days.includes(weekday(d))) return d }
  }
  if (byDate(r)) {
    const { y, m } = parts(from)
    for (let i = 0; i < 14; i++) {
      if (r.month !== undefined && (m + i) % 12 !== r.month) continue
      const d = dateIn(y + Math.floor((m + i) / 12), (m + i) % 12, r.date!)
      if (d >= from) return d
    }
  }
  const step = every(r)
  return addDays(base, step * Math.max(0, Math.ceil(daysBetween(base, from) / step)))
}

/** Останній раз, що припав між base і цим днем включно. */
function lastTurn(r: Repeat, base: Day, day: Day): Day {
  let at = base
  for (let i = 0; i < 400; i++) { const next = turnFrom(r, at, addDays(at, 1)); if (next > day) break; at = next }
  return at
}

/**
 * Коли братися знову, якщо це «кілька разів на тиждень». done: скільки разів цього тижня вже було, разом із щойно зробленим.
 * Рази самі розходяться по днях, що лишились; тиждень, у якому вдалося менше, боргу не лишає.
 */
export function nextInWeek(times: number, done: number, day: Day): Day {
  const monday = addDays(weekOf(day), 7), rest = times - done, daysLeft = 6 - weekday(day)
  if (rest <= 0 || daysLeft <= 0) return monday
  return addDays(day, Math.max(1, Math.floor(daysLeft / (rest + 1))))
}

/**
 * Настав наступний раз, а попередній так і стоїть: далі йдеться лише про новий. Доки не настав, пропущене лежить собі далі:
 * сміття, яке не винесли у вівторок, можна винести й у середу.
 */
export function rollRepeats(world: World, day: Day): Change[] {
  const out: Change[] = []
  for (const id in world.cards) {
    const c = world.cards[id]!, r = c.repeat
    if (!r || c.at || !c.due || c.due >= day || !fixedTurns(r) || !(c.state === 'open' || c.state === 'waiting' || c.state === 'sleeping')) continue
    const due = lastTurn(r, c.due, day)
    if (due > c.due) out.push({ table: 'cards', id, set: { due } })
  }
  return out
}
