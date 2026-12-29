import { forecast, historyOf, type Forecast, type History } from './forecast.ts'
import { limitsOf, type Limits } from './limits.ts'
import { eventDays, eventEnd, isLong } from './event.ts'
import { isOpen, openLeft } from './pace.ts'
import { daysBetween, instantOf, today } from './time.ts'
import { anchorOf, ripe, tied, waits } from './when.ts'
import { goalAwake, isLive, speaks } from './world.ts'
import type { Card, Change, Day, Id, Min, Now, Placement, Session, World } from './types.ts'

/** Світ, побачений в одну мить. Рахується один раз на показ, усі правила читають звідси. */
export interface View {
  world: World
  now: Now
  day: Day
  limits: Limits
  history: History
  /** Хвилини роботи: разом по картці, за день по картках, за день разом. */
  spent: Map<Id, Min>
  spentDay: Map<Day, Map<Id, Min>>
  worked: Map<Day, Min>
  /** Усі розкладання по днях, разом зі знятими. */
  byDay: Map<Day, Placement[]>
  byCard: Map<Id, Placement[]>
  /** Дні, які забирає подія на кілька днів: поїздка, конференція. Решта справ на них не лягає. */
  away: Map<Day, Id>
  /** Дні, коли людина була тут, за порядком. */
  seen: Day[]
  /** Накопичений «вік присутності» до кожного з цих днів. */
  presence: number[]
  /** Те, що рахується раз на показ і лише тоді, коли знадобилось. Числа тут залежать тільки від минулих днів. */
  memo: { guess: Map<number, { min: Min; days: number }>; here: Map<boolean, number>; evening: Min | null; nights: Map<Day, Min> | null }
}

const push = <K, V>(m: Map<K, V[]>, k: K, v: V) => { const a = m.get(k); if (a) a.push(v); else m.set(k, [v]) }
const add = <K>(m: Map<K, number>, k: K, v: number) => m.set(k, (m.get(k) ?? 0) + v)

function addDay(view: View, day: Day, id: Id, min: Min): void {
  let m = view.spentDay.get(day)
  if (!m) view.spentDay.set(day, m = new Map())
  add(m, id, min)
}

export function look(raw: World, now: Now): View {
  const day = today(raw, now), world = tied(raw, day)
  const limits = limitsOf(world)
  const view: View = {
    world, now, day, limits, history: historyOf(world, now),
    spent: new Map(), spentDay: new Map(), worked: new Map(), byDay: new Map(), byCard: new Map(), away: new Map(),
    seen: [], presence: [], memo: { guess: new Map(), here: new Map(), evening: null, nights: null },
  }
  for (const id in world.placements) {
    const p = world.placements[id]!
    push(view.byDay, p.day, p)
    push(view.byCard, p.cardId, p)
  }
  for (const id in world.sessions) {
    const s = world.sessions[id]!
    const min = sessionMin(view, s)
    add(view.spent, s.cardId, min)
    addDay(view, s.day, s.cardId, min)
    add(view.worked, s.day, min)
  }
  for (const id in world.cards) {
    const c = world.cards[id]!
    if (!isLong(world, c.at) || c.at.along || c.state === 'released' || c.state === 'split') continue
    // Повернулись раніше: решта днів знову звичайна, зайнятим лишається тільки прожите.
    const till = c.state === 'done' && c.doneDay && c.doneDay < eventEnd(world, c.at) ? c.doneDay : null
    for (const d of eventDays(world, c.at)) if (!till || d < till) view.away.set(d, id)
  }
  // Закриті без таймера теж зайняли час того дня.
  for (const id in world.cards) {
    const c = world.cards[id]!
    if (c.state !== 'done' || !c.doneDay) continue
    // Скільки насправді, невідомо: вважаємо, що решту прогнозу зроблено того дня.
    const extra = (c.actualMin ?? c.shownMin ?? 0) - (view.spent.get(id) ?? 0)
    if (extra <= 0) continue
    add(view.spent, id, extra)
    addDay(view, c.doneDay, id, extra)
    add(view.worked, c.doneDay, extra)
  }
  view.seen = Object.values(world.days).filter(d => d.seen).map(d => d.id).sort()
  let acc = 0
  view.seen.forEach((d, i) => {
    if (i > 0) acc += Math.min(daysBetween(view.seen[i - 1]!, d), limits.gapCounts)
    view.presence.push(acc)
  })
  return view
}

/** Таймер, що йде зараз. Якщо після злиття пристроїв їх два, іде той, що почався пізніше. */
export function running(world: World): Session | null {
  let best: Session | null = null
  for (const id in world.sessions) {
    const s = world.sessions[id]!
    if (s.end === null && s.fixedMin === null && (!best || s.start > best.start || (s.start === best.start && s.id > best.id))) best = s
  }
  return best
}

/** Справу відклали, а годинник ішов саме на ній: далі йому нема чого міряти, і завтра він питав би про забуте. */
export const stopFor = (view: View, cardId: Id): Change[] => (running(view.world)?.cardId === cardId ? stop(view) : [])

export function stop(view: View): Change[] {
  const out: Change[] = []
  const live = running(view.world)
  for (const id in view.world.sessions) {
    const s = view.world.sessions[id]!
    if (s.end !== null || s.fixedMin !== null) continue
    // Зайвий таймер з іншого пристрою закінчився тоді, коли почався наступний.
    out.push({ table: 'sessions', id, set: { end: Math.max(s.start, s.id === live!.id ? view.now.at : live!.start) } })
  }
  return out
}

/** Тривалість відрізка. Ніколи не від'ємна, навіть якщо годинник перевели назад. */
export function sessionMin(view: Pick<View, 'world' | 'now' | 'day' | 'limits' | 'history'>, s: Session): Min {
  if (s.fixedMin !== null) return s.fixedMin
  let end = s.end
  if (end === null) {
    const live = running(view.world)
    end = live && live.id !== s.id ? live.start : view.now.at
  }
  const min = Math.max(0, (end - s.start) / 60_000)
  // Поки людина не сказала, скільки було насправді, забутий таймер не з'їдає день.
  return isForgotten(view, s, min) ? Math.min(min, view.world.placements[`${s.cardId}@${s.day}`]?.portionMin ?? plannedFor(view, s.cardId)) : min
}

const plannedFor = (view: Pick<View, 'world' | 'history'>, cardId: Id): Min => {
  const card = view.world.cards[cardId]
  return !card ? 30 : isOpen(card) ? card.pace!.min! : forecast(card, view.history).min
}

/** Таймер, мабуть, забули: втричі довше за прогноз (не менше години), понад 5 годин або минула ніч. */
export function isForgotten(
  view: Pick<View, 'world' | 'now' | 'day' | 'limits' | 'history'>, s: Session, min?: Min,
): boolean {
  if (s.fixedMin !== null) return false
  const L = view.limits
  const m = min ?? Math.max(0, ((s.end ?? view.now.at) - s.start) / 60_000)
  if (m > L.forgotMax) return true
  if (m <= L.forgotMin) return false
  if (s.end === null && s.day < view.day && m > L.hardBreak) return true
  return m > Math.max(L.forgotMin, L.forgotFactor * plannedFor(view, s.cardId))
}

export const spentOn = (view: View, cardId: Id, day: Day): Min => view.spentDay.get(day)?.get(cardId) ?? 0
export const workedOn = (view: View, day: Day): Min => Math.round(view.worked.get(day) ?? 0)

export function forecastOf(view: View, card: Card): Forecast {
  if (!isOpen(card)) return forecast(card, view.history)
  const min = Math.max(5, Math.round((view.spent.get(card.id) ?? 0) + openLeft(view, card)))
  return { min, low: min, high: min, basis: 'pace', unsure: false }
}

/**
 * Скільки ще лишилось: прогноз мінус зроблене, але не менше чверті години, поки не закрито. Що ближче міра до кінця, то менше їй
 * віри: справа, яка вийшла за прогноз і не скінчилась, у середньому ще на таку саму його частку й затягнеться.
 * Коли людина сама сказала «ще десять хвилин», то це й лишилось.
 */
export function leftOf(view: View, card: Card): Min {
  const f = forecastOf(view, card)
  const spent = view.spent.get(card.id) ?? 0, from = card.left?.spent ?? 0
  const tail = Math.min(1, Math.max(0, spent - from) / Math.max(1, f.min - from)) * (f.high - f.min)
  return Math.max(Math.min(15, f.min, card.left?.min ?? 15), Math.round(Math.max(f.min - spent, tail) / 5) * 5)
}

/** Картки, з якими можна щось робити сьогодні. */
export function liveCards(view: View): Card[] {
  const out: Card[] = []
  for (const id in view.world.cards) {
    const c = view.world.cards[id]!
    if (isLive(view.world, c, view.day) && goalAwake(view.world, c)) out.push(c)
  }
  return out
}

/** Те саме разом із датованими справами цілей, які сплять: про концерт і строк треба знати завжди. */
export const spokenCards = (view: View): Card[] => Object.values(view.world.cards).filter(c => isLive(view.world, c, view.day) && speaks(view.world, c))

function presenceAt(view: View, day: Day): number {
  const s = view.seen
  let lo = 0
  let hi = s.length
  while (lo < hi) { const mid = (lo + hi) >> 1; if (s[mid]! <= day) lo = mid + 1; else hi = mid }
  const i = lo - 1
  if (i < 0) return 0
  return view.presence[i]! + Math.min(daysBetween(s[i]!, day), view.limits.gapCounts)
}

/**
 * Вік картки в днях, коли людина була тут. Перерва будь-якої довжини додає щонайбільше 3 дні,
 * тому ні хвороба, ні відпустка нічого не псують.
 */
export function ageOf(view: View, card: Card): number {
  const open = card.when && card.state !== 'open' && waits(card.when) && ripe(view.world, card, view.day) ? anchorOf(view.world, card.when, view.day, card).day : null
  // Доки справа чекала на іншу, вона не лежала без діла: вік іде від дня, коли за неї стало можна взятись.
  return Math.max(0, presenceAt(view, view.day) - presenceAt(view, open && open <= view.day && open > card.touchedDay ? open : card.touchedDay))
}

export type Stage = 'fresh' | 'faded' | 'stale'

/** Строк ще щось значить: він попереду або минув не більше двох тижнів тому. */
export const dueMatters = (view: View, card: Card): boolean =>
  card.due !== null && daysBetween(card.due, view.day) <= 14

export function stageOf(view: View, card: Card): Stage {
  if (!isLive(view.world, card, view.day) || dueMatters(view, card) || !goalAwake(view.world, card)) return 'fresh'
  if (card.at && eventEnd(view.world, card.at) >= view.day) return 'fresh' // подія попереду не старіє
  // Справа, яку попросили не загубити, не тоне: ні до запитання, ні два тижні після нього.
  if (card.when && (card.when.ask !== null && daysBetween(card.when.ask, view.day) <= 14 || card.when.to !== null && card.when.to >= view.day)) return 'fresh'
  const age = ageOf(view, card)
  return age >= view.limits.staleDays ? 'stale' : age >= view.limits.fadeDays ? 'faded' : 'fresh'
}

/** Скільки разів картка поверталась із дня незайманою, відколи про це востаннє питали. */
export function returnsOf(view: View, card: Card): number {
  let n = 0
  for (const p of view.byCard.get(card.id) ?? []) {
    if (p.offWhy !== 'night' && p.offWhy !== 'back' && p.offWhy !== 'later') continue
    if (card.stuckDay && p.day < card.stuckDay) continue
    if (spentOn(view, card.id, p.day) > 0) continue
    // Переставити справу ще до того дня є плануванням, а не поверненням.
    if (p.offWhy !== 'night' && p.offAt! < instantOf(p.day, view.world.me.dayStartMin, view.now.zone, view.world.me.dayStartMin)) continue
    n++
  }
  return n
}
