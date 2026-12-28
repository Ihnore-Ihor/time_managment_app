import { addDays, dayAt, daysBetween, endMin, instantOf, minuteOfDay } from './time.ts'
import { apply, dayRec } from './world.ts'
import { isLong } from './event.ts'
import { isForgotten, look, type View } from './view.ts'
import type { Change, Day, Min, Ms } from './types.ts'

/**
 * Коли людина лягає. Програма дізнається це сама з того, коли до неї востаннє торкались, і нічого не питає щодня.
 * Пізно не означає багато: тут лише вечір, а скільки на день відміряно, рахує capacity.ts. Звідки правила: research/nights.md.
 */

const MIN = 60_000, HOUR = 60
/** Вечір, про який щось відомо, починається о цій годині: хто востаннє заходив удень, міг лягти будь-коли. */
const FROM = 20 * HOUR
/** Дотики від цієї години вже записуємо. */
const NOTE_FROM = 18 * HOUR
/** Пізніше за це довга тиша є сном, раніше вона буває й тоді, коли вечір пройшов без програми. */
const ASLEEP_FROM = 25 * HOUR
/** Хто вперше озвався аж у таку годину, той, може, вже виспався: пекарі встають о третій. */
const EARLY_BIRD = 26 * HOUR
const DAWN = 28 * HOUR
const DAYS = 28
/** Записувати кожен дотик нема потреби. */
const EVERY = 10
/** Після сну в цю пору людина не ляже знову раніше, ніж за стільки годин. */
const AWAKE = 18 * HOUR
/** Довше, ніж на стільки після звичного кінця, день на себе ніч і ранок не бере. */
const HOLD = 8 * HOUR
/** Ранок того, хто лягає пізно: через стільки годин після кінця дня. */
const SLEEP = 8 * HOUR

/** Мить у хвилинах за годинником від півночі, з якої почався день: третя ночі це 1620. */
const minIn = (view: View, day: Day, at: Ms): Min => daysBetween(day, dayAt(at, view.now.zone, 0)) * 1440 + minuteOfDay({ at, zone: view.now.zone })
const atMin = (view: View, day: Day, min: Min): Ms => instantOf(day, min, view.now.zone, 0)

/** Усі сліди того, що людина не спала. Зроблене самою програмою (наступний раз ритму, закрита поїздка) слідом не є. */
function traces(view: View): Ms[] {
  const { world } = view, from = atMin(view, addDays(view.day, -DAYS), 0), out: Ms[] = []
  const add = (at: Ms | null | undefined) => { if (at && at >= from && at <= view.now.at) out.push(at) }
  for (const id in world.sessions) { const s = world.sessions[id]!; add(s.start); if (!isForgotten(view, s)) add(s.end) }
  for (const id in world.cards) {
    const c = world.cards[id]!
    if (!id.includes('~')) add(c.createdAt)
    if (c.actualFrom || !isLong(world, c.at)) add(c.doneAt)
  }
  for (const id in world.days) { const d = world.days[id]!; add(d.closedAt); add(d.up?.at) }
  return out.sort((a, b) => a - b)
}

/** О котрій кінчався кожен з останніх вечорів, у хвилинах від його півночі. Вечора, про який нічого не відомо, тут немає. */
export function nights(view: View): Map<Day, Min> {
  if (view.memo.nights) return view.memo.nights
  const L = view.limits, all = traces(view), out = new Map<Day, Min>()
  for (let n = 1, i = all.length; n <= DAYS; n++) {
    const day = addDays(view.day, -n), start = atMin(view, day, FROM), end = atMin(view, day, L.nightMax), up = dayRec(view.world, day).up
    while (i > 0 && all[i - 1]! >= start) i--
    let k = i, last = all[k]
    if (last === undefined || last >= end) continue
    if (minIn(view, day, last) >= EARLY_BIRD && up?.at !== last) continue
    for (;;) {
      const next = all[++k]
      if (next === undefined || next >= end) break
      const quiet = (next - last) / MIN
      if (quiet >= (minIn(view, day, next) < DAWN ? L.asleepAfterLate : L.asleepAfter)) break
      last = next
    }
    out.set(day, minIn(view, day, up ? Math.max(last, up.at) : last))
  }
  return view.memo.nights = out
}

/** Хто ліг сьогодні вже вдень, той не ляже знову о десятій вечора. */
function soonest(view: View): Min {
  const last = nights(view).get(addDays(view.day, -1))
  return last !== undefined && last > DAWN ? last - 1440 + AWAKE : 0
}
const step = (view: View, min: Min): Min => Math.round(min / view.limits.freeStep) * view.limits.freeStep

/**
 * Звичний кінець дня за останніми вечорами. Доки їх мало, переважає десята вечора; давніше важить менше, тож режим, який
 * змінився, програма помічає за тиждень-півтора. Береться не середина, а трохи пізніше: останній дотик буває раніше за сон.
 */
export function usualEnd(view: View): Min {
  if (view.memo.evening !== null) return view.memo.evening
  const L = view.limits, list = [{ min: L.nightAt, w: L.nightPrior }]
  for (let i = 1; i <= DAYS; i++) { const min = nights(view).get(addDays(view.day, -i)); if (min !== undefined) list.push({ min: Math.max(L.nightAt, min), w: L.nightFade ** i }) }
  list.sort((a, b) => a.min - b.min)
  let left = list.reduce((sum, x) => sum + x.w, 0) * 0.75, min = L.nightAt
  for (const x of list) { min = x.min; left -= x.w; if (left <= 1e-9) break }
  return view.memo.evening = Math.min(L.nightMax, Math.max(L.nightAt, step(view, min), step(view, soonest(view))))
}

/** Кінець, який назвала людина: на цей день або на всі. */
export const saidEnd = (view: View): Min | null => {
  const min = dayRec(view.world, view.day).endsAt ?? view.world.me.endsAt
  return min === null ? null : endMin(min)
}

/**
 * «Лягати раніше»: сьогоднішній кінець. Рахується від того, як справді виходило останніми ночами, і лише на крок раніше.
 * Тому пізня ніч нічого не зриває: відлік просто йде звідти. null: людина цього не просила.
 */
export function aimedEnd(view: View): Min | null {
  const { aimEnd } = view.world.me, L = view.limits
  if (aimEnd === null) return null
  const last: Min[] = []
  for (let i = 1; i <= 7 && last.length < 5; i++) { const min = nights(view).get(addDays(view.day, -i)); if (min !== undefined) last.push(min) }
  last.sort((a, b) => a - b)
  const usual = last.length > 1 ? last[Math.floor(last.length / 2)]! : saidEnd(view) ?? usualEnd(view)
  return Math.max(endMin(aimEnd), Math.min(L.nightMax, Math.max(step(view, usual) - L.aimStep, step(view, soonest(view)))))
}

/** Котрої сьогодні кінчиться день для справ, у хвилинах від півночі, з якої він почався. Слово людини головніше за здогад. */
export function eveningOf(view: View): Min {
  const said = saidEnd(view), aim = aimedEnd(view)
  return dayRec(view.world, view.day).upTo ?? (aim !== null ? Math.min(said ?? Infinity, aim) : said ?? usualEnd(view))
}
/** Мить, коли в сьогоднішньому дні настає така хвилина. */
export const tonightAt = (view: View, min: Min): Ms => atMin(view, view.day, min)

/**
 * Людина торкнулась програми. Увечері й уночі записуємо коли: доки після цього не мине довга тиша, день не міняється,
 * навіть якщо вже світає. Хто ж прокинувся серед ночі, у того день почнеться як завжди.
 */
export function noteUp(view: View): Change[] {
  const L = view.limits, { at } = view.now, now = minIn(view, view.day, at), { up, upTo } = dayRec(view.world, view.day)
  if (now < NOTE_FROM) return []
  const usual = eveningOf(view), last = Math.max(L.nightMax, usualEnd(view) + HOLD)
  if (now >= last || now >= (upTo ?? 0) && (up ? at >= up.by && now >= ASLEEP_FROM : now >= EARLY_BIRD && now >= usual)) return []
  if (up && at - up.at < EVERY * MIN) return []
  const by = Math.max(at + L.asleepAfter * MIN, Math.min(at + L.asleepAfterLate * MIN, atMin(view, view.day, usual + HOUR)))
  return [{ table: 'days', id: view.day, set: { up: { at, by: Math.min(by, atMin(view, view.day, last)) } } }]
}

/** Нова доба вже настала, а день ще триває, бо людина не лягала. Це той день, який вона може почати. null: усе як завжди. */
export function nextUp(view: View): Day | null {
  const day = dayAt(view.now.at, view.now.zone, view.world.me.dayStartMin)
  return day > view.day ? day : null
}
/**
 * Новий день на цьому пристрої ще не починали, а людина лягає так пізно, що, може, досі й не лягла. Чи це так, знає пристрій,
 * якого вона торкалась останнім, тож спершу варто спитати сервер.
 */
export const mayBeUp = (view: View): boolean =>
  !dayRec(view.world, view.day).seen && minuteOfDay(view.now) + 1440 < view.limits.nightMax && Math.max(usualEnd(view), saidEnd(view) ?? 0) > 1440

/** «Почати вівторок»: я вже поспав або не лягатиму зовсім. */
export function startDay(view: View): Change[] {
  const day = nextUp(view), up = dayRec(view.world, view.day).up
  if (!day) return []
  return [{ table: 'days', id: view.day, set: { up: up && { at: up.at, by: Math.min(up.by, view.now.at) } } }, { table: 'days', id: day, set: { seen: true } }]
}

/** «Ще не лягаю»: до котрої можна сказати. Кожна друга година від наступної, щоб вибрати одним дотиком. */
export function upTos(view: View): Min[] {
  const now = minIn(view, view.day, view.now.at), out: Min[] = []
  if (now < NOTE_FROM || saidEnd(view) !== null) return out // названу годину міняють у налаштуваннях, а не серед ночі
  for (let min = Math.ceil((now + 45) / HOUR) * HOUR; out.length < 4 && min <= view.limits.nightMax; min += min === 23 * HOUR ? HOUR : 2 * HOUR) out.push(min)
  return out
}
/** null: хай знову рахує програма. Хто таке каже, той точно не спить. */
export function setUpTo(view: View, min: Min | null): Change[] {
  const said: Change[] = [{ table: 'days', id: view.day, set: { upTo: min } }]
  return min === null ? said : [...said, ...noteUp(look(apply(view.world, said), view.now))]
}

/** Коли в людини тихо й коли ранок, якщо вона лягає за північ і сама цього не вибирала. null: як у всіх. */
export function lateHours(view: View): { quietFrom: Min; quietTo: Min; morningMin: Min } | null {
  const end = saidEnd(view) ?? usualEnd(view)
  return end <= 1440 ? null : { quietFrom: end - 1440, quietTo: end - 1440 + SLEEP, morningMin: end - 1440 + SLEEP + HOUR }
}
/** Раніше за цю мить ранковий список не потрібен: людина щойно лягла. */
export const sleepsTill = (view: View): Ms => (dayRec(view.world, addDays(view.day, -1)).up?.at ?? 0) + SLEEP * MIN
