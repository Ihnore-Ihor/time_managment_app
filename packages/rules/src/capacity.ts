import { addDays, daysBetween, weekday, weekOf } from './time.ts'
import { dayRec, energyOf, isHome, weekRec } from './world.ts'
import { isLong } from './event.ts'
import { guessOn, isAuto, savedFree, tillEvening } from './guess.ts'
import { saidEnd, tonightAt } from './night.ts'
import { leftOf, running, spentOn, workedOn, type View } from './view.ts'
import type { Card, Day, Id, Min } from './types.ts'

const r5 = (m: Min): Min => Math.max(0, Math.round(m / 5) * 5)

export type DayKind = 'work' | 'rest' | 'off'
/** Чому сьогодні саме стільки. Програма має вміти це пояснити. */
export type CapWhy = 'usual' | 'guess' | 'moved' | 'today' | 'outside' | 'max' | 'run' | 'fire' | 'borrowed' | 'rest' | 'off' | 'quiet' | 'yesterday' | 'low' | 'evening'

export interface Capacity {
  day: Day
  kind: DayKind
  /** Межа дня. */
  min: Min
  /** Стеля: далі програма не допомагає. */
  ceil: Min
  /** Окреме місце лише для побуту понад межу: 10 годин на день і 48 на тиждень стосуються роботи, а не миття посуду. */
  homeMin: Min
  /** Скільки разів цього тижня ще можна взяти понад межу. */
  pushesLeft: number
  /** Перша частина є початком, решта поправками зі знаком. from: який день узяв понад межу, коли метр коротший через нього. */
  parts: { why: CapWhy; min: Min; from?: Day }[]
}

export function kindOf(view: View, day: Day): DayKind {
  const rec = dayRec(view.world, day)
  if (rec.kind) return rec.kind
  if (rec.free !== null) return rec.free > 0 ? 'work' : 'rest'
  if (view.away.has(day)) return 'off'
  if (usualFree(view, day) <= 0) return 'rest'
  return tooLongRun(view, day) ? 'rest' : 'work'
}

/** Хвороба, відпустка або поїздка: того дня немає ні справ, ні роботи поза програмою. */
function isOff(view: View, day: Day): boolean {
  const rec = dayRec(view.world, day)
  return rec.kind ? rec.kind === 'off' : rec.free === null && view.away.has(day)
}

/** Шість робочих днів поспіль: сьомий є вихідним, навіть якщо в налаштуваннях їх немає. */
export function tooLongRun(view: View, day: Day): boolean {
  if (day > addDays(view.day, 1)) return false
  for (let i = 1; i <= view.limits.workRun; i++) {
    const d = addDays(day, -i)
    const rec = dayRec(view.world, d)
    if (rec.kind === 'rest' || isOff(view, d)) return false
    if (rec.borrowed && rec.paidOn && rec.paidOn >= day) return false // відпочинок уже призначено
    // Хто не знає свого часу наперед, той і вихідних не назве: там відпочинком є день, легкий, як вихідний.
    const light = isAuto(view, d) || rec.kind === null && usualFree(view, d) <= 0
    if (workedOn(view, d) - homeOn(view, d) <= (light ? view.limits.restMin : 15)) return false
  }
  return true
}

/** Скільки цього дня забирає робота, якої в програмі немає. */
export function outsideOf(view: View, day: Day): Min {
  const rec = dayRec(view.world, day)
  if (rec.outside !== null) return rec.outside
  return isOff(view, day) ? 0 : usualOutside(view, day)
}

function shiftOf(view: View, day: Day): { free: Min; outside: Min } | null {
  const s = view.world.me.shifts
  if (!s || !s.days.length) return null
  const n = s.days.length
  return s.days[((daysBetween(s.from, day) % n) + n) % n]!
}

const usualOutside = (view: View, day: Day): Min =>
  shiftOf(view, day)?.outside ?? view.world.me.outside?.[weekday(day)] ?? 0

/**
 * Скільки з бажаного плану лишити, щоб разом із роботою поза програмою вийшло до 10 годин на день і 48 на тиждень.
 * У тижні (або циклі змін) підрізаємо найдовші дні до спільного рівня; короткі дні не чіпаємо.
 */
function squeeze(view: View, day: Day, own: Min): Min {
  const L = view.limits
  const span = view.world.me.shifts?.days.length || 7
  const fit = (want: Min, out: Min) => Math.max(0, Math.min(want, L.dayAll - out))
  let left = L.weekAll * span / 7
  const wants: Min[] = []
  for (let i = 0; i < span; i++) {
    const d = addDays(weekOf(day), i)
    left -= usualOutside(view, d)
    if (usualFree(view, d) > 0) wants.push(fit(usualFree(view, d) * L.share, usualOutside(view, d)))
  }
  wants.sort((a, b) => a - b)
  // Сьомий день поспіль однаково вихідний, тож найдовші дні рахуємо не повністю.
  let days = Math.min(wants.length, L.workRun * span / 7)
  let level = Infinity
  for (const want of wants) {
    if (days <= 0) break
    if (want > Math.max(0, left) / days) { level = Math.max(0, left) / days; break }
    left -= want
    days--
  }
  const today = outsideOf(view, day)
  // Побут мусить кудись лягти. У день без роботи поза програмою лишається не менше, ніж у вихідний.
  return Math.min(own, Math.max(today > 0 ? L.crumbs : L.restMin, Math.min(level, fit(own, today))))
}

/** Години роботи за сім днів до цього дня включно, разом із роботою поза програмою, без побуту. */
export function weekHours(view: View, day: Day = view.day): { min: Min; level: 'ok' | 'high' | 'red' } {
  let min = 0
  for (let i = 0; i < 7; i++) { const d = addDays(day, -i); min += workedOn(view, d) - homeOn(view, d) + outsideOf(view, d) }
  return { min, level: min > view.limits.weekRed ? 'red' : min > view.limits.weekAll ? 'high' : 'ok' }
}

/** Вільний час такого дня: зі слів людини, за зміною або за оцінкою програми. */
export function usualFree(view: View, day: Day): Min {
  const shift = shiftOf(view, day)
  if (shift) return shift.free
  return isAuto(view, day) ? guessOn(view, day) : savedFree(view, weekday(day))
}

/**
 * Вільний час саме цього дня. Скасовані пари чи зміна додаються до нього самі: день від цього не довшає, зайнятого
 * стає рівно на стільки менше. Довшим за guessMax такий день не робимо, більше може сказати лише людина.
 */
export function freeOn(view: View, day: Day): Min {
  return dayRec(view.world, day).free ?? unsaidFree(view, day)
}

/** Те саме, якби про цей день людина нічого не казала. */
export function unsaidFree(view: View, day: Day): Min {
  const usual = usualFree(view, day)
  if (usual <= 0) return view.limits.freeWork
  return Math.max(view.limits.freeStep, Math.min(usual + movedOn(view, day), Math.max(usual, view.limits.guessMax)))
}

/** На скільки менше того дня пар і роботи, ніж завжди. Від'ємне: більше. */
const movedOn = (view: View, day: Day): Min => (isOff(view, day) ? 0 : usualOutside(view, day) - outsideOf(view, day))

/** Межа без поправок на вчора, втому й вечір. */
function base(view: View, day: Day): { min: Min; why: CapWhy; home: Min } {
  const L = view.limits
  const rec = dayRec(view.world, day)
  const kind = kindOf(view, day)
  // У вихідний побуту вміщається стільки ж, скільки в звичайний день; роботи лише restMin.
  // Коли того дня все ж є робота поза програмою, разом із нею він не довший за звичайний день.
  if (kind !== 'work') return { min: Math.max(L.crumbs, Math.min(L.restMin, L.dayAll - outsideOf(view, day))), why: kind, home: kind === 'rest' ? Math.max(0, r5(L.freeWork * L.share) - L.restMin) : 0 }
  if (rec.borrowed) return { min: r5(borrowedMax(view, day) * L.share), why: 'borrowed', home: 0 }
  const own = freeOn(view, day) * L.share
  const room = squeeze(view, day, own)
  if (r5(room) < r5(own)) return { min: r5(room), why: outsideOf(view, day) > 0 ? 'outside' : 'max', home: r5(own) - r5(room) }
  return { min: r5(own), why: rec.free !== null ? 'today' : movedOn(view, day) ? 'moved' : isAuto(view, day) ? 'guess' : 'usual', home: 0 }
}

/** Позичений день не довший за 8 годин і за 11 разом із роботою поза програмою. */
function borrowedMax(view: View, day: Day): Min {
  const free = dayRec(view.world, day).free ?? view.limits.freeWork
  return Math.max(view.limits.crumbs, Math.min(free, view.limits.borrowMax, view.limits.dayAllMax - outsideOf(view, day)))
}

/** Хвилини побуту того дня. */
export function homeOn(view: View, day: Day): Min {
  let min = 0
  for (const [id, m] of view.spentDay.get(day) ?? []) { const c = view.world.cards[id]; if (c && isHome(view.world, c)) min += m }
  return Math.round(min)
}

const homeRoom = (view: View, day: Day): Min => {
  const home = base(view, day).home
  return dayRec(view.world, day).low ? r5(home * view.limits.lowShare) : home
}

/** Зроблене, що йде в межу: робота й той побут, який не вмістився в окреме місце. */
export function countedOn(view: View, day: Day): Min {
  return workedOn(view, day) - Math.min(homeOn(view, day), homeRoom(view, day))
}

/** Перепрацьоване того дня: лише справжня робота, а не сміливий план. */
export function overOf(view: View, day: Day): Min {
  if (dayRec(view.world, day).borrowed) return 0 // за позичений день платить окремий відпочинок
  return Math.max(0, countedOn(view, day) - base(view, day).min)
}

/** Чи пішов на цей день один із двох дозволених переборів. Узяте понад метр і зняте рукою перебором не стало. */
function pushed(view: View, day: Day): boolean {
  if (dayRec(view.world, day).borrowed) return false
  if (overOf(view, day) > 10) return true
  return (view.byDay.get(day) ?? []).some(p => p.over && p.offWhy !== 'back' && p.offWhy !== 'swap')
}

/** Перебір повертає звичайний робочий день: вихідний і так короткий, а за позичений платить окремий відпочинок. */
const pays = (view: View, day: Day): boolean => kindOf(view, day) === 'work' && !dayRec(view.world, day).borrowed

/** Котрий день поверне перебір цього: перший робочий після нього. null: перерва така довга, що сама є відпочинком. */
export function payDayOf(view: View, day: Day): Day | null {
  for (let i = 1; i <= view.limits.awayDays; i++) if (pays(view, addDays(day, i))) return addDays(day, i)
  return null
}

interface Debt { over: Min; fire: boolean; from: Day | null }

/**
 * Що повертає цей день: перебір за вчора, а після вихідних ще й за останній робочий день перед ними.
 * Кожен перебір повертають один раз. skip: рахувати, ніби того дня зайвого не було.
 */
function debtOf(view: View, day: Day, skip?: Day): Debt {
  const debt: Debt = { over: 0, fire: false, from: null }
  let most = 0
  for (let i = 1; i <= view.limits.awayDays; i++) {
    const d = addDays(day, -i)
    if (d !== skip) {
      // Для днів попереду вважаємо, що сьогоднішній план збудеться.
      const over = d === view.day && !dayRec(view.world, d).borrowed ? Math.max(overOf(view, d), loadOf(view, d).loadMin - base(view, d).min) : overOf(view, d)
      const fire = !!dayRec(view.world, d).fireId
      if (over > 0) debt.over += over
      if (fire && !debt.fire || over > most && !debt.fire) debt.from = d
      most = Math.max(most, over)
      debt.fire ||= fire
    }
    if (pays(view, d)) break
  }
  return debt
}

/** Межа після боргу: не менше половини, а після «горить» рівно половина. */
const afterDebt = (view: View, min: Min, d: Debt): Min =>
  Math.min(min, d.fire ? min * view.limits.carryFloor : Math.max(min * view.limits.carryFloor, min - d.over))

/** На скільки коротшим стане день, що поверне перебір (`payDayOf`), якщо цього зробити стільки. 0: повертати нема чого або нема коли. */
export function nextLess(view: View, day: Day, loadMin: Min): Min {
  const pay = payDayOf(view, day), over = Math.max(overOf(view, day), loadMin - base(view, day).min)
  if (over <= 0 || !pay || dayRec(view.world, day).borrowed) return 0
  const min = weekRec(view.world, weekOf(pay)).quiet ? r5(base(view, pay).min * 0.5) : base(view, pay).min, rest = debtOf(view, pay, day)
  return Math.max(0, r5(afterDebt(view, min, rest)) - r5(afterDebt(view, min, { ...rest, over: rest.over + over })))
}

export function pushesLeft(view: View, day: Day): number {
  let used = 0
  if (kindOf(view, day) !== 'work') return 0
  for (let i = 1; i < 7; i++) if (pushed(view, addDays(day, -i))) used++
  return Math.max(0, view.limits.pushesPer7 - used)
}

export function capacityOf(view: View, day: Day = view.day): Capacity {
  const L = view.limits
  const rec = dayRec(view.world, day)
  const kind = kindOf(view, day)
  const b = base(view, day)
  const parts: Capacity['parts'] = [{ why: kind === 'rest' && rec.kind === null && rec.free === null && usualFree(view, day) > 0 ? 'run' : b.why, min: b.min }]
  let min = b.min
  const cutTo = (why: CapWhy, to: Min, from?: Day) => {
    const t = r5(to)
    if (t < min) { parts.push({ why, min: t - min, ...(from && { from }) }); min = t }
  }
  if (kind === 'work' && !rec.borrowed && weekRec(view.world, weekOf(day)).quiet) cutTo('quiet', min * 0.5)
  if (pays(view, day)) {
    const debt = debtOf(view, day)
    if (debt.from) cutTo(debt.fire ? 'fire' : 'yesterday', afterDebt(view, min, debt), debt.from)
  }
  if (rec.low) cutTo('low', b.min * L.lowShare)
  const endsAt = saidEnd(view)
  let last = Infinity // скільки всього вийде, якщо працювати до названої години без перерви
  if (day === view.day && endsAt !== null) {
    const left = Math.max(0, (tonightAt(view, endsAt) - view.now.at) / 60_000), done = countedOn(view, day)
    last = Math.floor((done + left) / 5) * 5
    cutTo('evening', left > 0 ? done + left * L.share : last)
  }
  if (day === view.day && (endsAt === null && isAuto(view, day) || view.world.me.aimEnd !== null)) {
    // Цієї години ніхто не наказував, тож вечір лише вкорочує план і нічого не замикає: пів години лишається завжди.
    cutTo('evening', countedOn(view, day) + Math.max(L.freeStep, tillEvening(view) * L.share))
  }
  const left = pushesLeft(view, day)
  const ceil = rec.borrowed ? Math.max(min, r5(borrowedMax(view, day)))
    // Поки число лише здогад, перебирати нема чого: замість «понад метр» людина каже, що часу більше.
    : kind === 'work' && !rec.low && left > 0 && (rec.free !== null || !isAuto(view, day))
      // Названа година кінчає день: інакше чверть понад метр росла б разом із зробленим, і день тягнувся б до ночі.
      ? Math.max(min, Math.min(r5(min * L.ceil), last, Math.max(L.crumbs, L.dayAllMax - outsideOf(view, day)))) : min
  return { day, kind, min, ceil, homeMin: homeRoom(view, day), pushesLeft: left, parts }
}

export interface OnDay {
  cardId: Id
  /** Скільки місця займає, разом із вагою третьої важкої. */
  costMin: Min
  /** Додаток за те, що важких уже дві. */
  heavyMin: Min
  workedMin: Min
  done: boolean
  portionMin: Min | null
  over: boolean
}

export interface Load {
  cards: OnDay[]
  /** Що займає межу: робота й побут, який не вмістився в окреме місце. */
  loadMin: Min
  /** Зроблене, що йде в межу. */
  workedMin: Min
  /** Скільки ще побуту лягає, не займаючи межі. */
  homeLeft: Min
}

/** Що займає день. extra: «а якби покласти ще оце». without: «а якби зняти ось ці». */
export function loadOf(
  view: View, day: Day = view.day,
  extra?: { card: Card; portionMin: Min | null }, without?: ReadonlySet<Id>,
): Load {
  const rows = new Map<Id, OnDay>()
  for (const p of view.byDay.get(day) ?? []) {
    if (p.offAt !== null || without?.has(p.cardId)) continue
    const card = view.world.cards[p.cardId]
    if (!card || card.state === 'released' || card.state === 'split') continue
    if (card.state === 'done' && card.doneDay !== day && spentOn(view, card.id, day) <= 0) continue // зроблено раніше, ніж планувалось
    rows.set(card.id, row(view, card, day, p.portionMin, p.over))
  }
  if (extra) rows.set(extra.card.id, row(view, extra.card, day, extra.portionMin, false))
  // Робота поза планом займає день так само.
  for (const [cardId, min] of view.spentDay.get(day) ?? []) {
    if (min <= 0 || rows.has(cardId)) continue
    const c = view.world.cards[cardId]
    rows.set(cardId, {
      cardId, costMin: r5(min), heavyMin: 0, workedMin: min, portionMin: null, over: false,
      done: c?.state === 'done' && c.doneDay === day,
    })
  }
  const cards = [...rows.values()]
  const heavy = cards.filter(c => { const k = view.world.cards[c.cardId]; return k && energyOf(k) === 'heavy' })
    .sort((a, b) => b.costMin - a.costMin || (a.cardId < b.cardId ? -1 : 1))
  heavy.slice(view.limits.heavyFree).forEach(c => {
    if (c.done || c.costMin <= r5(c.workedMin)) return // зроблене вже не робиться важчим
    c.heavyMin = r5(c.costMin * (view.limits.heavyFactor - 1))
    c.costMin += c.heavyMin
  })
  const room = homeRoom(view, day)
  let home = 0
  if (room > 0) for (const c of cards) { const k = view.world.cards[c.cardId]; if (k && isHome(view.world, k)) home += c.costMin }
  return {
    cards, loadMin: cards.reduce((t, c) => t + c.costMin, 0) - Math.min(home, room), workedMin: countedOn(view, day), homeLeft: Math.max(0, room - home),
  }
}

/**
 * Скільки ще забере ціла справа цього дня. Подія на кілька днів бере своє щодня, а не раз на всі дні, тож зроблене вчора
 * сьогоднішнього не зменшує. Поїздка, що звільняє дні від справ, є тлом дня, а не роботою.
 */
export const needOn = (view: View, card: Card, day: Day = view.day): Min =>
  isLong(view.world, card.at) ? Math.max(0, (card.at.along ? card.estimateMin ?? 0 : 0) - spentOn(view, card.id, day)) : leftOf(view, card)

function row(view: View, card: Card, day: Day, portionMin: Min | null, over: boolean): OnDay {
  const w = spentOn(view, card.id, day)
  // Шматок на сьогодні зроблено, хоч сама справа ще триває.
  const done = card.state === 'done' || portionMin !== null && w > 0 && w >= portionMin - 1 && running(view.world)?.cardId !== card.id
  const plan = done ? 0 : portionMin ?? needOn(view, card, day) + w
  return { cardId: card.id, costMin: r5(Math.max(w, plan)), heavyMin: 0, workedMin: w, done, portionMin, over }
}

/** empty, calm, near (від 85 %), over (понад межу), broken (план більший за стелю), shut (зроблено до стелі). */
export type Level = 'empty' | 'calm' | 'near' | 'over' | 'broken' | 'shut'

export interface DayState extends Load {
  day: Day
  capacity: Capacity
  freeMin: Min
  level: Level
  closed: boolean
}

export function dayState(view: View, day: Day = view.day): DayState {
  const capacity = capacityOf(view, day)
  const load = loadOf(view, day)
  return {
    ...load, day, capacity,
    freeMin: Math.max(0, capacity.min - load.loadMin),
    level: levelOf(load, capacity, view.limits.nearAt),
    closed: dayRec(view.world, day).closedAt !== null,
  }
}

export function levelOf(load: Load, cap: Capacity, nearAt: number): Level {
  if (load.workedMin > 0 && load.workedMin >= cap.ceil) return 'shut'
  if (load.loadMin > cap.ceil + 5) return 'broken'
  if (load.loadMin > cap.min + 5) return 'over'
  if (load.loadMin === 0) return 'empty'
  return load.loadMin >= cap.min * nearAt ? 'near' : 'calm'
}
