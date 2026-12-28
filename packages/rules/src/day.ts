import { roundMin } from './forecast.ts'
import {
  capacityOf, countedOn, dayState, freeOn, kindOf, levelOf, loadOf, needOn, nextLess, outsideOf, payDayOf, usualFree, type Level,
} from './capacity.ts'
import { guessOf, isAuto, mostFree } from './guess.ts'
import { calendarDay, endTrips, eventDay, eventDays, eventEnd, isAhead, isEventOn, isLong, isPast, moveEvent, resumeTrips, rollEvents } from './event.ts'
import { firstPace, isPaceDay, metToday, paceState, PIECE, portionOf, sizeOn } from './pace.ts'
import { setUpTo, upTos } from './night.ts'
import { fixedTurns, onDays, perWeek, rollRepeats } from './turns.ts'
import { addDays, daysBetween, instantOf, weekday, weekOf } from './time.ts'
import { dueBehind, taken, waits } from './when.ts'
import { apply, dayRec, energyOf, goalOf, isHome, isLive, repeatRoot, speaks, weekRec } from './world.ts'
import {
  dueMatters, forecastOf, leftOf, liveCards, look, returnsOf, running, spentOn, spokenCards, stageOf, stopFor, workedOn, type View,
} from './view.ts'
import type { Card, Change, Day, Happening, Id, Min, Ms, Now, OffWhy, Placement, World } from './types.ts'

/** Вихід, який можна натиснути одразу. Відмови без жодного виходу не буває. */
export type Option =
  /** Зняти ці картки, тоді влізе. */
  | { kind: 'swap'; cardIds: Id[]; freesMin: Min }
  /** Узяти сьогодні лише шматок. */
  | { kind: 'bite'; portionMin: Min }
  | { kind: 'cut' }
  /** Робити потроху: сьогодні стільки, решта розійдеться по днях до строку. */
  | { kind: 'pace'; portionMin: Min; days: number }
  /** Вільний час дня був лише здогадом програми, а його більше: стільки. upTo: бо людина ще не лягає, рахувати до цієї години. */
  | { kind: 'more'; freeMin: Min; upTo?: Min }
  /** Все одно взяти; завтра межа менша на стільки. 0: завтра й так вихідний або борг уже враховано. */
  /** lessMin: на стільки коротшим стане день payDay, що поверне взяте. */
  | { kind: 'push'; lessMin: Min; payDay: Day | null }
  /** Покласти на найближчий день, де є місце. */
  /** portionMin: ціла справа не вміститься в жоден день, а такий шматок того дня вміститься. */
  | { kind: 'later'; day: Day; portionMin?: Min }
  /** Позичити день у відпочинку й віддати його в один із цих днів. */
  | { kind: 'borrow'; payDays: Day[] }
  /** «Щось горить»: відкрити саме цю справу понад стелю. Завтра половина межі. */
  | { kind: 'fire' }

export type Refusal = 'over' | 'shut' | 'rest' | 'gone'
export type Outcome =
  | { ok: true; changes: Change[]; level: Level; loadMin: Min; capMin: Min }
  | { ok: false; why: Refusal; options: Option[] }

const TOLERANCE = 5

const touch = (view: View, id: Id, set: Partial<Card> = {}): Change =>
  ({ table: 'cards', id, set: { touchedAt: view.now.at, touchedDay: view.day, ...set } })

export const placementId = (cardId: Id, day: Day): Id => `${cardId}@${day}`

export function activeOn(view: View, day: Day): Placement[] {
  return (view.byDay.get(day) ?? []).filter(p => p.offAt === null)
}

/** Ціла справа живе в одному дні: нове місце звільняє старе. Шматок інших днів не чіпає, почате того дня теж лишається. */
function leaveOthers(view: View, card: Card, day: Day): Change[] {
  const live = running(view.world)
  return (view.byCard.get(card.id) ?? [])
    .filter(p => p.offAt === null && p.day !== day && p.day >= view.day && !isEventOn(view.world, card, p.day) && spentOn(view, card.id, p.day) <= 0 && !(live?.cardId === card.id && p.day === view.day))
    .map(p => ({ table: 'placements', id: p.id, set: { offAt: view.now.at, offWhy: 'later' } }))
}

/** Ціла справа вже стоїть на іншому дні попереду. */
const activeElsewhere = (view: View, card: Card, day: Day): boolean => (view.byCard.get(card.id) ?? [])
  .some(p => p.offAt === null && p.portionMin === null && p.day !== day && p.day >= view.day && !isEventOn(view.world, card, p.day))

/** nth: котра в пачці. Порядок на аркуші тримає мить, тож у кожної вона своя. */
function put(view: View, card: Card, day: Day, portionMin: Min | null, over: boolean, nth = 0): Change[] {
  const id = placementId(card.id, day)
  // Наперед можна поставити й те, що ще чекає: зв'язок лишається, і якщо дата пересунеться, про це буде що сказати.
  const held = card.state === 'waiting' && day > view.day && !isLive(view.world, card, view.day) && card.when !== null
  return [
    ...(portionMin === null ? leaveOthers(view, card, day) : []),
    {
      table: 'placements', id, set: {
        id, cardId: card.id, day, at: view.now.at + nth, forecastMin: forecastOf(view, card).min,
        portionMin, over, offAt: null, offWhy: null,
      },
    },
    touch(view, card.id, held ? {} : taken(view.world, card, view.day)),
  ]
}

/** Події стоять на аркуші першими, одна за одною за годинником. */
const eventOrder = (view: View, at: Happening): Ms => {
  const { dayStartMin } = view.world.me
  if (at.noHour) return instantOf(eventDay(view.world, at), dayStartMin, view.now.zone, dayStartMin)
  return instantOf(eventDay(view.world, at), dayStartMin, view.now.zone, dayStartMin) + (at.min < dayStartMin ? at.min + 1440 : at.min) * 1000
}

function putEvent(view: View, card: Card, at: Happening, day: Day = eventDay(view.world, at)): Change[] {
  const order = eventOrder(view, { ...at, day: calendarDay(view.world, day, at.min) })
  return put(view, { ...card, at }, day, null, false).map(c => (c.table === 'placements' && c.id === placementId(card.id, day)
    ? { ...c, set: { ...c.set, at: order } } as Change : c))
}

/** Подія на кілька днів стоїть на кожному своєму дні, а справи з цих днів повертаються: їх там не зробити. */
function putLong(view: View, card: Card, at: Happening): Change[] {
  const days = eventDays(view.world, at).filter(d => d >= view.day)
  return [...days.flatMap(d => putEvent(view, card, at, d)), ...(at.along ? [] : days.flatMap(d => inTheWay(view, card.id, d).flatMap(id => takeOff(view, id, 'broke', d))))]
}

const inTheWay = (view: View, eventId: Id, day: Day): Id[] => activeOn(view, day).map(p => p.cardId)
  .filter(id => { const c = view.world.cards[id]; return id !== eventId && c && c.state !== 'done' && !isEventOn(view.world, c, day) && spentOn(view, id, day) <= 0 && running(view.world)?.cardId !== id })

/** Що зачепить подія на кілька днів: які справи повернуться з її днів і чий строк припадає на ці дні або одразу по них. */
export function awayHits(view: View, cardId: Id, at: Happening): { back: Id[]; due: Id[] } {
  if (!isLong(view.world, at) || at.along) return { back: [], due: [] }
  const days = eventDays(view.world, at).filter(d => d >= view.day), end = eventEnd(view.world, at)
  return {
    back: [...new Set(days.flatMap(d => inTheWay(view, cardId, d)))],
    due: days.length ? spokenCards(view).filter(c => c.id !== cardId && c.due && c.due >= days[0]! && c.due <= addDays(end, 1)).map(c => c.id) : [],
  }
}

/** Призначити подію або зняти годину (null). Подія одразу займає місце у своєму дні, навіть якщо він повний. */
export function setEvent(view: View, cardId: Id, at: Happening | null): Change[] {
  const card = view.world.cards[cardId]
  if (!card || card.state === 'done' || card.state === 'released' || card.state === 'split') return []
  const set = touch(view, cardId, { at })
  // Поїздка, що стала звичайною справою, не має стояти на всіх своїх колишніх днях.
  const off = isLong(view.world, card.at) && !isLong(view.world, at) ? (view.byCard.get(cardId) ?? [])
    .filter(p => p.offAt === null && p.day > (at ? eventDay(view.world, at) : view.day)).flatMap(p => takeOff(view, cardId, 'later', p.day)) : []
  return at && eventEnd(view.world, at) >= view.day ? [...off, ...isLong(view.world, at) ? putLong(view, card, at) : putEvent(view, card, at), set] : [...off, set]
}

export function takeOff(view: View, cardId: Id, why: OffWhy, day: Day = view.day): Change[] {
  const p = view.world.placements[placementId(cardId, day)]
  if (!p || p.offAt !== null) return []
  return [{ table: 'placements', id: p.id, set: { offAt: view.now.at, offWhy: why } }, ...(day === view.day ? stopFor(view, cardId) : [])]
}

export interface PlaceAsk {
  day?: Day
  portionMin?: Min | null
  /** Людина вже бачила вибір і відповіла «все одно взяти». */
  push?: boolean
  /** Котра в пачці, щоб кілька покладених разом стали за порядком. */
  nth?: number
}

/** Покласти картку на день. Справа, яку роблять потроху, без уточнень лягає своєю часткою на цей день. */
export function place(view: View, cardId: Id, ask: PlaceAsk = {}): Outcome {
  const day = ask.day ?? view.day
  const card = view.world.cards[cardId]
  if (!card || day < view.day || !(isLive(view.world, card, day) || card.state === 'waiting' || card.state === 'sleeping')) {
    return { ok: false, why: 'gone', options: [] }
  }
  const portionMin = ask.portionMin === undefined ? sizeOn(view, card, day) : ask.portionMin
  const cap = capacityOf(view, day)
  if (card.at && portionMin === null && eventEnd(view.world, card.at) >= view.day) {
    // Перекласти подію на інший день означає перенести її; почати раніше лише таймером не переносить.
    const at = ask.day === undefined || isEventOn(view.world, card, day) ? card.at : moveEvent(card.at, calendarDay(view.world, day, card.at.min))
    if (isEventOn(view.world, { ...card, at }, day)) {
      const { loadMin } = loadOf(view, day, { card: { ...card, at }, portionMin })
      const changes = at === card.at ? putEvent(view, card, at, day) : setEvent(view, cardId, at)
      return { ok: true, changes, level: levelOf({ ...loadOf(view, day), loadMin }, cap, view.limits.nearAt), loadMin, capMin: cap.min }
    }
  }
  const load = loadOf(view, day, { card, portionMin })
  const yes = (over: boolean): Outcome => ({
    ok: true, changes: put(view, card, day, portionMin, over, ask.nth),
    level: levelOf(load, cap, view.limits.nearAt), loadMin: load.loadMin, capMin: cap.min,
  })
  // Перекласти вже покладене (наприклад, зменшити шматок) можна завжди, якщо день від цього не важчає.
  const now = loadOf(view, day)
  if (load.loadMin <= now.loadMin && now.cards.some(c => c.cardId === cardId)) return yes(false)
  if (load.loadMin <= cap.min + TOLERANCE) return yes(false)
  if (ask.push && load.loadMin <= cap.ceil + TOLERANCE && cap.ceil > cap.min) return yes(true)
  return {
    ok: false, why: cap.kind === 'work' ? 'over' : 'rest',
    options: optionsFor(view, card, day, portionMin),
  }
}

/**
 * Покласти багато одразу: лягає те, що влазить, спершу найважливіше. Решта лишається на своїх місцях без жодного запитання.
 */
export function placeMany(view: View, cardIds: readonly Id[], day: Day = view.day): { changes: Change[]; placed: Id[]; rest: Id[] } {
  let v = view
  const changes: Change[] = []
  const placed: Id[] = []
  const rest: Id[] = []
  const rank = (id: Id) => { const c = view.world.cards[id]; return c ? scoreOf(view, c, day).score : -1 }
  for (const id of [...new Set(cardIds)].sort((a, b) => rank(b) - rank(a))) {
    const r = place(v, id, { day, nth: placed.length })
    if (!r.ok) { rest.push(id); continue }
    changes.push(...r.changes); placed.push(id)
    v = look(apply(v.world, r.changes), v.now)
  }
  return { changes, placed, rest }
}

/** Що запропонувати, коли не влазить. Перший варіант є найлегшим. */
export function optionsFor(view: View, card: Card, day: Day, portionMin: Min | null): Option[] {
  const cap = capacityOf(view, day)
  const load = loadOf(view, day, { card, portionMin })
  const out: Option[] = []
  const urgent = dueMatters(view, card) && card.due! <= addDays(day, 1)
  const swap = swapFor(view, card, day, portionMin)
  if (swap) out.push(swap)
  const bite = biteFor(view, card, day)
  if (bite) out.push({ kind: 'bite', portionMin: bite })
  const later = laterFor(view, card, day)
  if (later) out.push({ kind: 'later', ...later })
  const more = moreFor(view, day, load.loadMin)
  if (more && fitsIn(after(view, sayMore(view, more, day)), card, day, portionMin)) out.push(more)
  if (cap.ceil > cap.min && load.loadMin <= cap.ceil + TOLERANCE) {
    out.push({ kind: 'push', lessMin: nextLess(view, day, load.loadMin), payDay: payDayOf(view, day) })
  }
  const pay = borrowGain(view, day, cap.ceil)
  if (pay.length) out.push({ kind: 'borrow', payDays: pay })
  const slow = paceFor(view, card, day)
  if (slow) out.splice(Math.min(out.length, 2), 0, slow)
  if (leftOf(view, card) > view.limits.cutFrom || !out.length) out.push({ kind: 'cut' })
  // Строк сьогодні чи завтра: «потім» не є виходом, тож іде останнім.
  if (urgent) out.sort((a, b) => Number(a.kind === 'later') - Number(b.kind === 'later'))
  return out
}

/**
 * «Сьогодні часу більше»: лише для дня, чий вільний час рахувала програма. Не більше, ніж лишилось до вечора, і лише якщо
 * цього справді вистачить: борг за вчора чи тихий тиждень такою відповіддю не обійти.
 */
export function moreFor(view: View, day: Day, needMin: Min): More | null {
  if (kindOf(view, day) !== 'work') return null
  const fits = (o: More): boolean => capacityOf(after(view, sayMore(view, o, day)), day).min + TOLERANCE >= needMin
  if (isAuto(view, day)) {
    const step = view.limits.freeStep, freeMin = Math.max(freeOn(view, day) + step, Math.ceil(needMin / view.limits.share / step - 0.2) * step), more: More = { kind: 'more', freeMin }
    if (freeMin <= mostFree(view, day) && setToday(view, freeMin, day).length && fits(more)) return more
  }
  // Вечір уже близько або минув, а людина не лягає: досить сказати, до котрої.
  if (day === view.day && capacityOf(view, day).parts.some(p => p.why === 'evening')) for (const upTo of upTos(view)) {
    const more: More = { kind: 'more', freeMin: freeOn(view, day), upTo }
    if (fits(more)) return more
  }
  return null
}
/** Що записати, коли людина вибрала «часу більше» або «ще не лягаю». */
export const sayMore = (view: View, o: More, day: Day = view.day): Change[] => (o.upTo === undefined ? setToday(view, o.freeMin, day) : setUpTo(view, o.upTo))
type More = Extract<Option, { kind: 'more' }>
const after = (view: View, changes: Change[]): View => look(apply(view.world, changes), view.now)

const fitsIn = (view: View, card: Card, day: Day, portionMin: Min | null): boolean =>
  loadOf(view, day, { card, portionMin: card.pace ? sizeOn(view, card, day) : portionMin }).loadMin <= capacityOf(view, day).min + TOLERANCE

/** Найбільший шматок, який справді влізе: третя важка займає в півтора раза більше. 0: не варто. */
function biteFor(view: View, card: Card, day: Day): Min {
  const room = roomFor(view, card, day), most = capacityOf(view, day).min + TOLERANCE
  for (const weight of [1, view.limits.heavyFactor]) {
    const portionMin = Math.floor(room / weight / 5) * 5
    if (portionMin >= 15 && leftOf(view, card) > portionMin && loadOf(view, day, { card, portionMin }).loadMin <= most) return portionMin
  }
  return 0
}

/** «Потроху» як вихід: велика справа, до строку якої є ще хоч два робочі дні, а сьогоднішня частка влазить. */
function paceFor(view: View, card: Card, day: Day): Option | null {
  if (card.pace || card.at || card.repeat || leftOf(view, card) < 60 || card.due && card.due <= addDays(day, 1)) return null
  const as: Card = { ...card, pace: firstPace(card) }
  const portionMin = sizeOn(view, as, day)
  if (portionMin === null || loadOf(view, day, { card: as, portionMin }).loadMin > capacityOf(view, day).min + TOLERANCE) return null
  const days = paceState(view, as)!.days.filter(d => d.min > 0).length
  // На два дні досить «шматка»: другий такий самий вихід лише додає вибору. Інша річ, коли в один день справа не вміститься ніяк.
  if (days < 3 && leftOf(view, card) <= capacityOf(view, day).min) return null
  return { kind: 'pace', portionMin, days }
}

/** Скільки місця є саме для цієї справи: побут має ще й своє окреме. */
function roomFor(view: View, card: Card, day: Day): Min {
  const load = loadOf(view, day)
  return capacityOf(view, day).min - load.loadMin + (isHome(view.world, card) ? load.homeLeft : 0)
}

function swapFor(view: View, card: Card, day: Day, portionMin: Min | null): Option | null {
  const cap = capacityOf(view, day)
  const live = running(view.world)
  const can = loadOf(view, day).cards.filter(c => {
    const k = view.world.cards[c.cardId]!
    return !c.done && c.workedMin === 0 && c.cardId !== card.id && c.cardId !== live?.cardId && !isEventOn(view.world, k, day)
      && !(k.due !== null && k.due <= day && dueMatters(view, k))
      && view.world.placements[placementId(c.cardId, day)]?.offAt === null
  })
  const fits = (ids: Id[]) =>
    loadOf(view, day, { card, portionMin }, new Set(ids)).loadMin <= cap.min + TOLERANCE
  const cost = (id: Id) => can.find(c => c.cardId === id)!.costMin
  // Спершу те, що відштовхує, далі найменше, якого вистачає.
  const rank = (id: Id) => view.world.cards[id]!.pull * 1000 + cost(id) + scoreOf(view, view.world.cards[id]!, day).score * 10
  const singles = can.map(c => c.cardId).filter(id => fits([id])).sort((a, b) => rank(a) - rank(b))
  if (singles[0]) return { kind: 'swap', cardIds: [singles[0]], freesMin: cost(singles[0]) }
  let best: Id[] | null = null
  for (let i = 0; i < can.length; i++) {
    for (let j = i + 1; j < can.length; j++) {
      const pair = [can[i]!.cardId, can[j]!.cardId]
      if (fits(pair) && (!best || rank(pair[0]!) + rank(pair[1]!) < rank(best[0]!) + rank(best[1]!))) best = pair
    }
  }
  return best ? { kind: 'swap', cardIds: best, freesMin: cost(best[0]!) + cost(best[1]!) } : null
}

/** Обміняти: зняти одні, покласти іншу. */
export function swap(view: View, cardId: Id, offIds: Id[], day: Day = view.day): Change[] {
  const card = view.world.cards[cardId]!
  return [...offIds.flatMap(id => takeOff(view, id, 'swap', day)), ...put(view, card, day, sizeOn(view, card, day), false)]
}

/** Найближчий день, де картка (або година її) вміститься, не пізніше строку. */
export const laterDay = (view: View, card: Card, from: Day): Day | null => laterFor(view, card, from)?.day ?? null
/** Спершу день, куди справа ляже вся. Немає такого, то найближчий, де є місце хоч на годину, і скільки саме туди ввійде. */
export function laterFor(view: View, card: Card, from: Day): { day: Day; portionMin?: Min } | null {
  let part: { day: Day; portionMin: Min } | null = null
  for (let i = 1; i <= 14; i++) {
    const day = addDays(from, i)
    if (card.due && card.due >= from && day > card.due) break
    if (kindOf(view, day) !== 'work' || card.pace && !isPaceDay(view, card.pace, day)) continue
    const portionMin = sizeOn(view, card, day)
    if (loadOf(view, day, { card, portionMin }).loadMin <= capacityOf(view, day).min + TOLERANCE) return { day }
    const bite = biteFor(view, card, day)
    if (!part && bite >= Math.min(portionMin ?? leftOf(view, card), 60)) part = { day, portionMin: bite }
  }
  return part
}

/** Дні, якими можна віддати позичений. Порожньо: зараз позичати не можна. */
export function borrowDays(view: View, day: Day = view.day): Day[] {
  const L = view.limits
  if (L.borrowPer <= 0 || dayRec(view.world, day).borrowed || kindOf(view, day) === 'off') return []
  for (const id in view.world.days) {
    const r = view.world.days[id]!
    if (!r.borrowed) continue
    if (Math.abs(daysBetween(r.id, day)) < L.borrowPer) return []
    if (r.paidOn && r.paidOn >= day) return [] // спершу віддати попередній
  }
  const out: Day[] = []
  for (let i = 1; i <= L.borrowPayWithin; i++) {
    const d = addDays(day, i)
    if (kindOf(view, d) === 'work') out.push(d)
  }
  const busy = (d: Day) => Number(Object.values(view.world.cards).some(c => c.due === d && isLive(view.world, c, d)))
  return out.sort((a, b) => busy(a) - busy(b) || (a < b ? -1 : 1))
}

/** Те саме, але лише коли з позиченим днем справді можна більше, ніж стільки: віддати відпочинок і не дістати нічого не можна. */
export function borrowGain(view: View, day: Day, min: Min): Day[] {
  const pay = borrowDays(view, day)
  if (!pay.length) return []
  // Позичений день окремого місця для дому не має, тож і зроблене в ньому рахується інакше.
  const as = look(apply(view.world, borrow(view, null, pay[0]!, day)), view.now)
  return capacityOf(as, day).ceil >= Math.max(min, countedOn(as, day)) + PIECE ? pay : []
}

/**
 * Позичити день у відпочинку: сьогодні можна більше (до всього вільного часу, але не понад 8 годин),
 * натомість інший день цього тижня стає вихідним.
 */
export function borrow(view: View, freeMin: Min | null, payDay: Day, day: Day = view.day): Change[] {
  if (!borrowDays(view, day).includes(payDay)) return []
  const free = Math.min(freeMin ?? (usualFree(view, day) || view.limits.freeWork), view.limits.borrowMax)
  return [
    { table: 'days', id: day, set: { kind: 'work', free, borrowed: true, paidOn: payDay, seen: day === view.day || dayRec(view.world, day).seen } },
    { table: 'days', id: payDay, set: { kind: 'rest' } },
    ...activeOn(view, payDay).flatMap(p => takeOff(view, p.cardId, 'broke', payDay)),
  ]
}

/** Чи можна сьогодні відкрити одну справу понад стелю. */
export function canFire(view: View): boolean {
  if (kindOf(view, view.day) !== 'work' || dayRec(view.world, view.day).fireId) return false
  let used = 0
  for (let i = 1; i < 7; i++) if (dayRec(view.world, addDays(view.day, -i)).fireId) used++
  return used < view.limits.firesPer7
}

/** Вільний час саме цього дня (типово сьогодні): сказаний, інакше звичний чи порахований. У вихідний 0. */
export const freeToday = (view: View, day: Day = view.day): Min => (kindOf(view, day) !== 'work' ? 0 : freeOn(view, day))

/**
 * Чи можна тепер сказати, що того дня вільно стільки. Наперед можна що завгодно, після початку роботи лише менше.
 * Вихідним почате теж не стане: його дві години бувають довші за короткий день.
 * Виняток: день, чий час рахувала програма. Він не обіцянка людини, а здогад, тож поправити його можна й у більший бік,
 * але не далі за вечір і не з найсуворішою межею.
 */
export function canSetToday(view: View, freeMin: Min, day: Day = view.day): boolean {
  if (day !== view.day) return day > view.day
  const now = freeToday(view)
  if (workedOn(view, day) <= 0 || freeMin === now || (freeMin < now && freeMin > 0)) return true
  return freeMin > now && isAuto(view, day) && now > 0 && view.limits.pushesPer7 > 0 && freeMin <= mostFree(view, day)
}

/** Скільки вільних хвилин є саме цього дня. null: забути сказане, хай буде як завжди чи як порахує програма. */
export function setToday(view: View, freeMin: Min | null, day: Day = view.day): Change[] {
  const free = freeMin === null ? null : Math.max(0, freeMin), said: Change[] = [{ table: 'days', id: day, set: { free } }]
  return canSetToday(view, free ?? freeToday(look(apply(view.world, said), view.now), day), day) ? said : []
}

/** Після початку роботи пар може стати лише менше, якщо вільний час уже назвали: інакше туди й назад додавало б годин. */
export const canSetOutside = (view: View, min: Min, day: Day = view.day): boolean =>
  day > view.day || day === view.day && (workedOn(view, day) <= 0 || min <= outsideOf(view, day) || dayRec(view.world, day).free === null)

/**
 * Пар чи роботи саме цього дня стільки. Різниця переходить у вільний час, тож день разом не довшає, і це можна сказати
 * й посеред дня: час справді звільнився, а не «хочу ще».
 */
export function setOutside(view: View, min: Min, day: Day = view.day): Change[] {
  if (!canSetOutside(view, min, day)) return []
  const { free, freeWas } = dayRec(view.world, day), now = outsideOf(view, day), L = view.limits, to = Math.max(0, min)
  if (!free) return [{ table: 'days', id: day, set: { outside: to } }]
  const shift = (x: { free: Min; outside: Min }, out: Min) => Math.max(L.freeStep, Math.min(x.free + x.outside - out, Math.max(x.free, L.guessMax)))
  // Зсув має межі з обох боків, тож рахуємо щоразу від сказаного людиною, а не від попереднього зсуву.
  const said = freeWas && shift(freeWas, now) === free ? freeWas : { free, outside: now }
  return [{ table: 'days', id: day, set: { outside: to, free: shift(said, to), freeWas: said } }]
}

export type Reason = 'event' | 'due' | 'opens' | 'pace' | 'rhythm' | 'leftover' | 'started' | 'focus' | 'freed' | 'span' | 'soon' | 'goal' | 'pull' | 'old' | 'any'

/** Наскільки справа проситься на цей день і головна причина словами. */
export function scoreOf(view: View, card: Card, day: Day = view.day): { score: number; why: Reason } {
  let score = 0
  let why: Reason = 'any'
  let top = 0
  const plus = (n: number, r: Reason) => { score += n; if (n > top) { top = n; why = r } }
  if (isEventOn(view.world, card, day)) plus(120, 'event')
  const slow = card.pace && !card.at ? portionOf(view, card, day) : 0
  // Велика справа зі строком має проситись раніше за дрібну.
  const sits = Math.ceil(leftOf(view, card) / Math.max(60, capacityOf(view, day).min * 0.6))
  const press = (d: number, days: number) => (d <= 0 ? 100 : d <= days ? 90 : d <= days + 2 ? 60 : d <= 7 ? 25 : 5)
  const r = card.repeat && !card.at ? card.repeat : null, weekly = r && perWeek(r)
  if (weekly) {
    // Скільки разів на тиждень, сказано, а коли саме, байдуже: проситься лише тоді, коли днів уже впритул.
    const rest = weekly - doneInWeek(view, card, weekOf(day))
    plus(rest > 6 - weekday(day) ? 60 : rest > 0 ? 30 : 0, 'rhythm')
  } else if (r && card.due && card.due < day && fixedTurns(r) && (onDays(r) || r.everyDays <= 7)) {
    plus(30, 'rhythm') // пропущений раз можна надолужити до наступного, але боргом він не є
  } else if (slow && !(card.due && card.due <= addDays(day, 1))) {
    plus(card.due ? 50 : 30, 'pace') // частку на сьогодні вже пораховано так, щоб устигнути: пекти тут нема чому
  } else if (dueMatters(view, card)) {
    const d = daysBetween(day, card.due!)
    // День ритму, а не строк: у вівторок виносять сміття, бо вівторок.
    plus(press(d, sits), d <= 0 && r && fixedTurns(r) && (onDays(r) || r.everyDays <= 7) ? 'rhythm' : 'due')
  }
  // За нею стоїть справа зі строком: той день її не чекатиме, хоч сама вона строку не має. Ще день лишаємо тій, що далі.
  const behind = isEventOn(view.world, card, day) ? null : dueBehind(view.world, card.id)
  if (behind && daysBetween(behind, day) <= 14 && !(dueMatters(view, card) && card.due! < behind)) {
    const n = press(daysBetween(day, behind), sits + 1)
    if (n > top) { score -= top; top = 0; plus(n, 'opens') }
  }
  const last = lastDay(view)
  if (last && !card.pace) {
    const p = view.world.placements[placementId(card.id, last)]
    if (p && p.offAt !== null && p.offWhy !== 'swap' && p.offWhy !== 'back') plus(40, 'leftover')
  }
  if ((view.spent.get(card.id) ?? 0) > 0) plus(20, 'started')
  const week = weekRec(view.world, weekOf(day))
  if (card.directionId && week.focusIds.includes(card.directionId)) plus(35, 'focus')
  else if (goalOf(view.world, card)) plus(10, 'goal')
  if (card.pull) plus(card.pull * 8, 'pull')
  // Приблизний час проситься щодалі дужче, але ніколи так, як справжній строк.
  const w = card.when
  if (w && !dueMatters(view, card) && !card.at) {
    if (waits(w)) plus(25, 'freed')
    else if (w.from && w.from <= day && w.to! >= day) plus(daysBetween(day, w.to!) <= 7 ? 45 : 15, 'span')
    else if (!w.from) plus(w.ask !== null && w.ask <= day ? 30 : 8, 'soon')
  }
  if (stageOf(view, card) === 'faded') plus(4, 'old')
  return { score, why }
}

/** Скільки разів повторювану справу зроблено цього тижня. */
export function doneInWeek(view: View, card: Card, week: Day): number {
  const root = repeatRoot(card.id), days = new Set<Day>()
  for (const id in view.world.cards) {
    const c = view.world.cards[id]!
    if (c.state === 'done' && c.doneDay && c.doneDay >= week && c.doneDay <= addDays(week, 6) && repeatRoot(id) === root) days.add(c.doneDay)
  }
  return days.size
}

/** Попередній день, коли людина була тут. */
export function lastDay(view: View): Day | null {
  for (let i = view.seen.length - 1; i >= 0; i--) if (view.seen[i]! < view.day) return view.seen[i]!
  return null
}

export interface Pick { cardId: Id; portionMin: Min | null; costMin: Min; why: Reason }

/**
 * Готовий день на вибір. Людина прибирає зайве й каже «годиться».
 * У вихідний, у хворобу й після «досить» програма не пропонує нічого. Те, що вже стоїть на іншому дні, лишається там.
 */
export function proposeDay(view: View, max = view.limits.proposeCards, skip: readonly Id[] = [], day: Day = view.day): Pick[] {
  const L = view.limits
  const cap = capacityOf(view, day)
  if (day < view.day || cap.kind !== 'work' || dayRec(view.world, day).closedAt !== null) return []
  const onDay = new Set(activeOn(view, day).map(p => p.cardId))
  const low = dayRec(view.world, day).low
  const now = loadOf(view, day)
  let work = cap.min * L.proposeFill - now.loadMin
  let home = now.homeLeft
  // Повітря, яке пропозиція лишає в дні. Частка до строку рахувалась від повної межі, тож лише їй воно й доступне: інакше бракувало б щодня.
  const air = cap.min * (1 - L.proposeFill)
  const list = liveCards(view)
    .filter(c => !onDay.has(c.id) && !skip.includes(c.id) && !isAhead(view.world, c, day) && !isPast(view.world, c, day) && stageOf(view, c) !== 'stale' && !settled(view, c, day) && !resting(view, c, day))
    .map(card => ({ card, ...scoreOf(view, card, day) }))
    .filter(x => x.score >= 90 || x.card.pace && x.card.due || returnsOf(view, x.card) < L.returnsToAsk)
    .sort((a, b) => b.score - a.score || b.card.touchedAt - a.card.touchedAt || (a.card.id < b.card.id ? -1 : 1))
  if (day === view.day && coldStart(view)) return onDay.size ? [] : smallDay(view, list, cap.min).slice(0, max)
  const out: Pick[] = []
  let heavy = now.cards.filter(c => energyOf(view.world.cards[c.cardId]!) === 'heavy').length
  const strong = list.some(x => x.score >= 20)
  for (const x of list) {
    const atHome = isHome(view.world, x.card)
    if (out.length >= max || work + home + air < 10) break
    const room = work + (atHome ? home : 0) + (x.card.pace && x.card.due ? air : 0)
    if (room < 10) continue
    if (strong && x.score < 5 && out.length >= 3) break // порожнє місце є нормою
    const size = sizeOn(view, x.card, day), left = size ?? needOn(view, x.card, day)
    if (low && !isEasy(view, x.card)) continue
    const isHeavy = energyOf(x.card) === 'heavy'
    // Третя важка лише заради строку, що вже пече, і займає вона в півтора раза більше.
    if (isHeavy && heavy >= L.heavyFree && x.score < 90) continue
    const weight = isHeavy && heavy >= L.heavyFree ? L.heavyFactor : 1
    // Частка справи «потроху» вже порахована до строку: коли вся не влазить, беремо скільки є місця, а не звичайний шматок.
    // Повторювану на шматки не ріжемо: пів тренування чи пів прибирання людина не планує.
    const slice = Math.floor(room / weight / 5) * 5
    const portion = left * weight <= room + TOLERANCE ? size : x.card.pace ? (slice >= PIECE ? slice : 0) : x.card.repeat ? 0 : biteOf(room / weight, left, x.score >= 60)
    if (portion === 0) continue
    out.push({ cardId: x.card.id, portionMin: portion, costMin: portion ?? left, why: x.why })
    const cost = (portion ?? left) * weight
    const own = atHome ? Math.min(home, cost) : 0
    home -= own; work -= cost - own
    if (isHeavy) heavy++
  }
  return out
}

/** Справа, яку роблять потроху, сьогодні не просить нічого: не її день або сьогоднішнє вже зроблено. */
const resting = (view: View, card: Card, day: Day): boolean => !!card.pace && !card.at && (portionOf(view, card, day) <= 0 || metToday(view, card, day))

/**
 * Що має свою частку саме сьогодні й ще не лежить на аркуші: справи «потроху» і повторювані, чий день настав.
 * Лише показати й дати взяти одним дотиком: день складає людина. Не більше трьох.
 */
export function todayParts(view: View, max = 3): Pick[] {
  const rec = dayRec(view.world, view.day), kind = kindOf(view, view.day)
  if (kind === 'off' || rec.low || rec.closedAt !== null) return []
  const on = new Set(activeOn(view, view.day).map(p => p.cardId)), now = loadOf(view, view.day)
  let room = capacityOf(view).min - now.loadMin + now.homeLeft
  return liveCards(view)
    .filter(c => !on.has(c.id) && !c.at && spentOn(view, c.id, view.day) <= 0 && returnsOf(view, c) < view.limits.returnsToAsk + (c.pace && c.due ? 99 : 0) && !settled(view, c, view.day)
      && (c.pace ? !resting(view, c, view.day) : kind === 'work' && !!c.repeat && c.due === view.day))
    .map(c => ({ c, ...scoreOf(view, c) })).sort((a, b) => b.score - a.score || (a.c.id < b.c.id ? -1 : 1))
    .map(({ c, why }) => { const portionMin = sizeOn(view, c); return { cardId: c.id, portionMin, costMin: portionMin ?? needOn(view, c), why } })
    // Кликати покласти те, що вже не влізе, означало б кликати перебрати.
    .filter(p => { if (p.costMin > room + TOLERANCE) return false; room -= p.costMin; return true }).slice(0, max)
}

/** Ціла справа вже має свій день, і строк йому не суперечить. Удруге її не пропонуємо. */
function settled(view: View, card: Card, day: Day): boolean {
  return (view.byCard.get(card.id) ?? []).some(p => p.offAt === null && p.portionMin === null && p.day !== day && p.day >= view.day && !(dueMatters(view, card) && card.due! < p.day))
}

/**
 * Що має строк цього дня чи завтра й не має свого місця. Вихідний лишається вихідним,
 * але мовчати про завтрашній строк було б нечесно.
 */
export function pressing(view: View, day: Day = view.day): Card[] {
  const till = addDays(day, 1), held = Object.values(view.world.cards).filter(c => c.state === 'waiting' && c.when && c.due && !isLive(view.world, c, view.day) && speaks(view.world, c))
  return [...spokenCards(view), ...held] // чекає на щось, а строк уже поруч: про це теж треба знати
    .filter(c => c.due !== null && c.due >= day && c.due <= till && !(view.byCard.get(c.id) ?? []).some(p => p.offAt === null && p.day >= view.day && p.day <= c.due!))
    .sort((a, b) => (a.due! < b.due! ? -1 : a.due! > b.due! ? 1 : 0) || scoreOf(view, b, day).score - scoreOf(view, a, day).score || (a.id < b.id ? -1 : 1))
}

/** Кілька днів поспіль людина приходила, а зробити нічого не вдалось. Повний план був би стіною. */
export function coldStart(view: View): boolean {
  const last = lastDay(view)
  if (!last || daysBetween(last, view.day) > view.limits.awayDays) return false // після перерви діє екран повернення
  let n = 0
  for (let i = view.seen.length - 1; i >= 0 && n < view.limits.coldDays; i--) {
    const d = view.seen[i]!
    if (d >= view.day || kindOf(view, d) !== 'work') continue
    if (workedOn(view, d) > 0) return false
    n++
  }
  return n >= view.limits.coldDays && workedOn(view, view.day) === 0
}

/** Найменша легка справа, щоб зрушити, і пів години головної. Що пече, те перше. */
function smallDay(view: View, list: { card: Card; score: number; why: Reason }[], room: Min): Pick[] {
  const left = (x: { card: Card }) => sizeOn(view, x.card) ?? needOn(view, x.card)
  const easy = list.filter(x => isEasy(view, x.card) && left(x) <= room).sort((a, b) => left(a) - left(b) || b.score - a.score)[0]
  const main = list.find(x => x !== easy)
  const out: Pick[] = easy ? [{ cardId: easy.card.id, portionMin: sizeOn(view, easy.card), costMin: left(easy), why: easy.why }] : []
  if (main) {
    const bite = Math.min(view.limits.coldBite, room - (easy ? left(easy) : 0))
    const whole = left(main) <= bite
    if (whole || bite >= 10) out.push({ cardId: main.card.id, portionMin: whole ? sizeOn(view, main.card) : bite, costMin: whole ? left(main) : bite, why: main.why })
  }
  return main && main.score >= 90 ? out.reverse() : out
}

/** Шматок великої справи: для строку все вільне місце, інакше година. 0: не варто. */
function biteOf(room: Min, left: Min, pressing: boolean): Min {
  const size = Math.floor(Math.min(room, pressing ? left : 60) / 5) * 5
  return size >= 30 || (pressing && size >= 15) ? size : 0
}

/**
 * «Не цю, дай іншу»: знімає картку й повертає наступну, що влізе на її місце. Пояснювати нічого не треба.
 * ask: від справи відмовились уже втретє. Найкраща мить показати п'ять причин: людина й так думає про неї.
 */
export function another(view: View, cardId: Id): { changes: Change[]; next: Pick | null; ask: boolean } {
  const off = takeOff(view, cardId, 'back')
  const freed = look(apply(view.world, off), view.now)
  const shown = activeOn(view, view.day).map(p => p.cardId)
  const card = view.world.cards[cardId]
  return {
    changes: off, next: proposeDay(freed, 1, [cardId, ...shown])[0] ?? null,
    ask: !!card && off.length > 0 && !dayRec(view.world, view.day).low && card.stuckDay !== view.day
      && returnsOf(freed, card) >= view.limits.returnsToAsk,
  }
}

/** Під силу втомленому: легка або невідома й коротка. */
export function isEasy(view: View, card: Card): boolean {
  const e = energyOf(card)
  const left = sizeOn(view, card) ?? needOn(view, card)
  return e === 'light' ? left <= 60 : e === null ? left <= 45 : false
}

/** Прийняти запропоноване (або його частину) одним дотиком, у тому ж порядку. */
export function accept(view: View, picks: readonly Pick[], day: Day = view.day): Change[] {
  return picks.flatMap((p, i) => put(view, view.world.cards[p.cardId]!, day, p.portionMin, false, i))
}

/** «Дай мені одну»: до трьох справ, що влізуть у решту дня й під силу. Порожньо означає «досить». */
export function pickOne(view: View): Pick[] {
  const st = dayState(view)
  if (st.closed || st.level === 'shut' || st.capacity.kind !== 'work') return []
  const low = dayRec(view.world, view.day).low
  const placed = st.cards.filter(c => !c.done && c.cardId !== running(view.world)?.cardId)
    .map(c => ({ c: view.world.cards[c.cardId]!, cost: c.costMin, portion: c.portionMin }))
    .filter(x => !isEventOn(view.world, x.c, view.day)) // у події своя година
    .filter(x => !low || isEasy(view, x.c) || x.portion !== null && x.portion <= 15)
    .map(x => ({ cardId: x.c.id, portionMin: x.portion, costMin: x.cost, ...scoreOf(view, x.c) }))
    .sort((a, b) => b.score - a.score)
    .map(({ score: _, ...p }) => p)
  return [...placed, ...proposeDay(view, 3)].slice(0, 3)
}

/**
 * «Мало сил». На столі лишається щонайбільше три легкі, решта тихо йде назад і не рахується поверненням.
 * Якщо легкого немає, найпекучіше пропонується шматком на 10 хвилин. «Досить» завжди поруч.
 */
export function lowPower(view: View): { changes: Change[]; picks: Pick[]; bite: Pick | null } {
  const changes: Change[] = [{ table: 'days', id: view.day, set: { low: true, seen: true } }]
  const open = loadOf(view).cards.filter(c => !c.done)
    .map(c => view.world.cards[c.cardId]!)
    .filter(c => !isEventOn(view.world, c, view.day)) // подія від утоми не скасується: це вирішує людина
  const easy = open.filter(c => isEasy(view, c))
    .sort((a, b) => scoreOf(view, b).score + b.pull * 20 - scoreOf(view, a).score - a.pull * 20)
  // Метр від утоми коротшає вдвічі, тож і легких лишається стільки, скільки в нього влізе: інакше «мало сил» одразу давало б перебір.
  const tired = look(apply(view.world, changes), view.now), most = capacityOf(tired).min + TOLERANCE
  const keep: Card[] = []
  const fits = (c: Card) => { const on = new Set([...keep, c]); return loadOf(tired, view.day, undefined, new Set(open.filter(x => !on.has(x)).map(x => x.id))).loadMin <= most }
  for (const c of easy) if (keep.length < 3 && fits(c)) keep.push(c)
  if (!keep.length && easy[0]) keep.push(easy[0]) // одна легка лишається завжди
  for (const c of open) if (!keep.includes(c)) changes.push(...takeOff(view, c.id, 'low'))
  const asPick = (c: Card): Pick => { const p = sizeOn(view, c); return { cardId: c.id, portionMin: p, costMin: p ?? needOn(view, c), why: scoreOf(view, c).why } }
  const picks = keep.map(asPick)
  if (!picks.length) {
    const more = liveCards(view).filter(c => isEasy(view, c) && stageOf(view, c) !== 'stale' && !c.at)
      .sort((a, b) => scoreOf(view, b).score + b.pull * 20 - scoreOf(view, a).score - a.pull * 20 || leftOf(view, a) - leftOf(view, b))
    picks.push(...more.slice(0, 3).map(asPick))
  }
  const pressing = liveCards(view).filter(c => !isEasy(view, c) && !c.at)
    .map(c => ({ c, ...scoreOf(view, c) })).filter(x => x.score >= 60).sort((a, b) => b.score - a.score)[0]
  const bite = pressing ? { cardId: pressing.c.id, portionMin: 10, costMin: 10, why: pressing.why } : null
  return { changes, picks, bite }
}

/** Сили повернулись: зняте через втому вертається, крім того, що тим часом закрили, приспали чи переклали на інший день. */
export function powerBack(view: View): Change[] {
  const changes: Change[] = [{ table: 'days', id: view.day, set: { low: false } }]
  for (const p of view.byDay.get(view.day) ?? []) {
    const c = view.world.cards[p.cardId]
    const moved = !c || !isLive(view.world, c, view.day) || p.portionMin === null && activeElsewhere(view, c, view.day)
    if (p.offWhy === 'low' && !moved) changes.push({ table: 'placements', id: p.id, set: { offAt: null, offWhy: null } })
  }
  return changes
}

/**
 * «День пішов не так». Лишається те, що справді влізе в решту дня: спершу строк, далі найважливіше.
 * Решта йде назад і не рахується поверненням: справи не винні.
 */
export function dayBroke(view: View, most = 2): { changes: Change[]; keep: Id[]; back: Id[]; stillDue: Id[] } {
  const cap = capacityOf(view)
  let room = cap.min - countedOn(view, view.day)
  const live = running(view.world)
  const open = loadOf(view).cards.filter(c => !c.done && view.world.placements[placementId(c.cardId, view.day)]?.offAt === null)
    .map(c => ({ ...c, s: c.cardId === live?.cardId ? 1000 : scoreOf(view, view.world.cards[c.cardId]!).score }))
    .sort((a, b) => b.s - a.s || a.costMin - b.costMin)
  const keep: Id[] = []
  const back: Id[] = []
  for (const c of open) {
    const need = Math.max(0, c.costMin - c.workedMin)
    if (isEventOn(view.world, view.world.cards[c.cardId]!, view.day)) { keep.push(c.cardId); room -= need; continue }
    if ((need <= room + TOLERANCE || c.s >= 1000) && keep.length < most) { keep.push(c.cardId); room -= need } else back.push(c.cardId)
  }
  const stillDue = back.filter(id => { const c = view.world.cards[id]!; return dueMatters(view, c) && c.due! <= view.day })
  return { changes: back.flatMap(id => takeOff(view, id, 'broke')), keep, back, stillDue }
}

export interface DayEnd {
  day: Day
  doneIds: Id[]
  /** Повертаються на свої місця; зранку перші серед пропозицій. */
  leftIds: Id[]
  workedMin: Min
  overMin: Min
  /** Спокійний день: у межах дозволеного. */
  calm: boolean
}

/** Закрити день. Жодна картка не стає «простроченою». */
export function closeDay(view: View): { changes: Change[]; end: DayEnd } {
  const st = dayState(view)
  const left = st.cards.filter(c => !c.done).map(c => c.cardId)
  const changes: Change[] = [{ table: 'days', id: view.day, set: { closedAt: view.now.at, seen: true } }]
  for (const id of left) changes.push(...takeOff(view, id, whyNight(view, view.day)))
  const live = running(view.world)
  if (live) changes.push({ table: 'sessions', id: live.id, set: { end: view.now.at } })
  return { changes, end: endOf(view, view.day, left) }
}

export function endOf(view: View, day: Day, leftIds: Id[] = []): DayEnd {
  const st = dayState(view, day)
  const over = Math.max(0, st.workedMin - st.capacity.min)
  return {
    day, doneIds: st.cards.filter(c => c.done).map(c => c.cardId), leftIds,
    workedMin: st.workedMin, overMin: over, calm: over <= 10,
  }
}

/** Якщо того дня не зроблено нічого або людина мала мало сил, винен день, а не картка. */
function whyNight(view: View, day: Day): OffWhy {
  const rec = dayRec(view.world, day)
  if (rec.low) return 'low'
  if (rec.kind === 'off' || workedOn(view, day) === 0) return 'broke'
  return 'night'
}

/** Що змінюється саме від того, що настав цей день: уроки й ритми переходять на наступний раз, минулі поїздки закриваються. */
export const rollDay = (world: World, day: Day, now: Now): Change[] => [...rollEvents(world, day), ...endTrips(world, day, now.at), ...resumeTrips(world, day, now.zone), ...rollRepeats(world, day)]

/**
 * Прибрати після минулих днів. Викликати щоразу, коли програму відкрили; повторний виклик нічого не міняє.
 * Незакриті картки тихо повертаються на свої місця.
 */
export function openDay(view: View): Change[] {
  const changes: Change[] = []
  const rec = dayRec(view.world, view.day), guess = isAuto(view, view.day) && rec.guess === null ? guessOf(view, weekday(view.day)).min : null
  if (!rec.seen || guess !== null) changes.push({ table: 'days', id: view.day, set: { seen: true, ...(guess !== null && { guess }) } })
  for (const [day, list] of view.byDay) {
    if (day >= view.day) continue
    for (const p of list) {
      if (p.offAt !== null) continue
      const c = view.world.cards[p.cardId]
      if (!c || c.state === 'done') continue
      changes.push({ table: 'placements', id: p.id, set: { offAt: view.now.at, offWhy: spentOn(view, c.id, day) > 0 ? 'later' : whyNight(view, day) } })
    }
  }
  // Подія цього дня лягає на аркуш сама. Знята рукою вдруге не вертається.
  const moved = rollDay(view.world, view.day, view.now)
  changes.push(...moved)
  const world = apply(view.world, moved)
  for (const { id } of spokenCards(view)) {
    const c = world.cards[id]!
    if (c.at && isEventOn(world, c, view.day) && !world.placements[placementId(id, view.day)]) changes.push(...putEvent(view, c, c.at, view.day))
  }
  // Повторювану закрили без мережі на двох пристроях у різні дні: лишається пізніша.
  const last = new Map<Id, Card>()
  for (const id in view.world.cards) {
    const c = view.world.cards[id]!
    if (!c.repeat || c.state === 'done' || c.state === 'released' || c.state === 'split') continue
    const root = repeatRoot(id)
    const old = last.get(root)
    const day = (x: Card) => world.cards[x.id]!.due ?? world.cards[x.id]!.at?.day ?? x.id.split('~')[1] ?? ''
    const [keep, drop] = !old || day(c) > day(old) ? [c, old] : [old, c]
    last.set(root, keep)
    if (drop) changes.push({ table: 'cards', id: drop.id, set: { state: 'released' } })
  }
  return changes
}

export { dayState, capacityOf, roundMin, weekday }
