/**
 * Вигадані люди, що живуть на справжніх правилах packages/rules.
 * Це перевірка правил, а не доказ про справжніх людей: поведінку людей придумано.
 */
import {
  accept, another, apply, borrow, borrowDays, capacityOf, closeDay, dayBroke, dayState, emptyWorld, finish, forecastOf, instantOf, addDays,
  letGo, limitsOf, look, lowPower, newCard, noteDone, openDay, overOf, place, proposeDay, returnsOf, reviewList, start, stop, stuckBecause,
  stuckToAsk, waitFor, weekday, workedOn, keep, STUCK_NEXT,
  type Card, type Change, type Day, type Me, type StuckWhy, type View, type World,
} from '../../packages/rules/src/index.ts'
import type { Limits } from '../../packages/rules/src/limits.ts'

export function rng(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r())
export function pick<T>(r: () => number, items: readonly (readonly [T, number])[]): T {
  let x = r() * items.reduce((t, i) => t + i[1], 0)
  for (const [v, w] of items) if ((x -= w) < 0) return v
  return items[items.length - 1]![0]
}

/** Вільний час вигаданих людей: їхній метр рівно 4 години, хоч би яке початкове число мала програма. Тож таблиці й історії відтворюються. */
export const FOUR = [345, 345, 345, 345, 345, 0, 0]

export interface Person {
  /** У скільки разів справи довші за оцінку. */
  bias: number
  /** Розкид однієї справи (логарифм). */
  noise: number
  /** Нових справ на день. */
  inflow: number
  /** Справді вільних хвилин у будень: середнє й розкид. */
  free: number
  freeSd: number
  /** Частка справ, які закривають таймером; інакше дотик-відповідь (tap) або нічого. */
  timer: number
  tap: number
  /** Ледачий: завжди тисне «близько». */
  lazyTap: boolean
  /** Частка справ із прихованою перешкодою. */
  stuck: number
  /** Чи відповідає на «чому не йде?» і чи робить після відповіді названий хід. */
  answers: number
  acts: number
  /** Імовірність дня без сил і чи скаже він про це програмі. */
  tired: number
  tellsTired: boolean
  /** Несподівані справи: імовірність на день і хвилини. */
  fires: number
  fireMin: number
  /** Ходить на тижневий огляд. */
  reviews: boolean
  me: Partial<Me>
  tune: Partial<Limits>
}
export const AVERAGE: Person = {
  bias: 1.4, noise: 0.45, inflow: 3, free: 345, freeSd: 60, timer: 0.4, tap: 0.4, lazyTap: false,
  stuck: 0.2, answers: 0.8, acts: 0.7, tired: 0.1, tellsTired: true, fires: 0.25, fireMin: 60, reviews: true, me: {}, tune: {},
}

const WHY: readonly (readonly [StuckWhy, number])[] = [['big', 3], ['unclear', 3], ['waiting', 2], ['unwanted', 2], ['needless', 1]]

export interface Tally {
  days: number; touches: number; typed: number; asks: number; falseAsks: number; stuckDone: number; stuckAll: number; stuckDays: number[]
  overfull: number; workMin: number; done: number; made: number; backs: number; overDays: number; over2h: number
  maxTouches: number; lowTouches: number[]; emptyPlans: number; dueMissed: number; dueAll: number; causes: Record<string, number>; mapMain: number
  loads: number[]; caps: number[]; skips: number; cleared: number
}

/** Прожити n днів. */
export function live(p: Person, n: number, seed: number, from: Day = '2026-01-05'): { world: World; tally: Tally; at: View } {
  const r = rng(seed)
  let w = emptyWorld({ free: FOUR, ...p.me, tune: p.tune })
  const zone = 'Europe/Kyiv'
  let ids = 0
  const newId = () => `i${++ids}`
  let now = { at: instantOf(from, 540, zone, 240), zone }
  const v = () => look(w, now)
  const go = (c: Change[]) => { w = apply(w, c) }
  const wall = new Map<string, StuckWhy>()
  const real = new Map<string, number>()
  const born = new Map<string, number>()
  const t: Tally = {
    days: n, touches: 0, typed: 0, asks: 0, falseAsks: 0, stuckDone: 0, stuckAll: 0, stuckDays: [], overfull: 0, workMin: 0, done: 0, made: 0,
    backs: 0, overDays: 0, over2h: 0, maxTouches: 0, lowTouches: [], emptyPlans: 0, dueMissed: 0, dueAll: 0, causes: {}, mapMain: 0, loads: [], caps: [], skips: 0, cleared: 0,
  }
  const make = (d: number) => {
    const id = newId()
    const est = pick(r, [[15, 25], [30, 30], [60, 25], [120, 13], [240, 7]] as const)
    const type = pick(r, [['routine', 30], ['talk', 15], ['assembly', 8], ['scout', 8], ['repair', 7], ['craft', 12], [null, 20]] as const)
    const due = r() < 0.15 ? addDays(from, d + 2 + Math.floor(r() * 10)) : null
    if (due) t.dueAll++
    go([newCard(w, now, id, `Справа ${id}`, { estimateMin: r() < 0.8 ? est : null, type, due })])
    real.set(id, est * p.bias * Math.exp(p.noise * gauss(r)))
    born.set(id, d)
    if (r() < p.stuck) { wall.set(id, pick(r, WHY)); t.stuckAll++ }
    t.made++; t.typed++; t.touches++
  }
  /** П'ять причин: дотик на відповідь, дотик на хід. */
  const question = (id: string, d: number) => {
    const day = addDays(from, d)
    t.asks++; t.touches++
    if (!wall.has(id)) t.falseAsks++
    if (r() >= p.answers) return go([{ table: 'cards', id, set: { stuckDay: day } }])
    const why = wall.get(id) ?? pick(r, WHY)
    t.causes[why] = (t.causes[why] ?? 0) + 1
    go(stuckBecause(v(), id, why).changes)
    if (r() >= p.acts || !wall.has(id)) return
    t.touches += why === 'big' ? 3 : 1
    const next = STUCK_NEXT[why]
    if (next === 'wait') go(waitFor(v(), id, addDays(day, 7)))
    if (next === 'bite' && r() < 0.4) return
    wall.delete(id); t.cleared++
  }
  for (let i = 0; i < 15; i++) make(0)

  for (let d = 0; d < n; d++) {
    const day = addDays(from, d)
    now = { at: instantOf(day, 540, zone, 240), zone }
    const before = t.touches
    const weekend = weekday(day) > 4
    go(openDay(v()))
    for (let k = p.inflow * (weekend ? 0.3 : 1); k > 0; k--) if (r() < k) make(d)
    if (weekend && capacityOf(v()).kind !== 'work') continue
    t.touches++ // відкрити

    // Огляд раз на тиждень: по дотику на картку.
    if (p.reviews && weekday(day) === 0) for (const it of reviewList(v())) {
      t.touches++
      go(r() < 0.5 ? letGo(v(), it.cardId) : keep(v(), it.cardId))
    }
    const tired = r() < p.tired
    if (tired && p.tellsTired) {
      const low = lowPower(v())
      go(low.changes); go(accept(v(), low.picks.slice(0, 2))); t.touches += 2
    } else {
      const ask = stuckToAsk(v())
      if (ask) question(ask, d)
      const plan = proposeDay(v())
      if (!plan.length) t.emptyPlans++
      go(accept(v(), plan)); t.touches++
    }
    const st0 = dayState(v())
    t.loads.push(st0.loadMin); t.caps.push(st0.capacity.min)

    // День триває: справжній вільний час, несподіване, робота.
    let freeMin = Math.max(60, p.free + p.freeSd * gauss(r)) * (tired ? 0.35 : 1)
    if (r() < p.fires) {
      const m = Math.round(p.fireMin * Math.exp(0.5 * gauss(r)))
      freeMin -= m; now.at += m * 60_000
      go(noteDone(v(), 'Несподіване', m, newId)); t.touches += 2; t.workMin += m
    }
    const todo = dayState(v()).cards.filter(c => !c.done)
    let need = 0
    for (const c of todo) need += c.portionMin !== null ? Math.min(c.portionMin, real.get(c.cardId)!) : real.get(c.cardId)! - (v().spent.get(c.cardId) ?? 0)
    if (need > freeMin + 10) t.overfull++
    for (let c = todo.shift(); c; c = todo.shift()) {
      if (freeMin < 10) break
      const card = w.cards[c.cardId]!
      if (wall.has(card.id) && r() < 0.9) { // не береться: «дай іншу»
        if (tired) continue
        const a = another(v(), card.id)
        go(a.changes); t.touches++; t.skips++
        if (a.ask) question(card.id, d)
        if (a.next) { go(accept(v(), [a.next])); todo.push({ ...c, cardId: a.next.cardId, portionMin: a.next.portionMin }) }
        continue
      }
      if (tired && r() < 0.3) continue
      const full = real.get(card.id)! - (v().spent.get(card.id) ?? 0)
      const m = Math.max(3, Math.min(full, freeMin, c.portionMin ?? Infinity))
      const s = start(v(), card.id, newId)
      if (!s.ok) break
      const useTimer = r() < p.timer
      if (useTimer || m < full - 1) { go(s.changes); now.at += m * 60_000; go(stop(v())); t.touches += 2 } else now.at += m * 60_000
      freeMin -= m; t.workMin += m
      if (m >= full - 1) {
        const shown = forecastOf(v(), card).min
        const said = p.lazyTap ? 'about' : full < shown * 0.75 ? 'less' : full < shown * 1.25 ? 'about' : full < shown * 2 ? 'more' : 'much'
        const how = useTimer ? {} : r() < p.tap / Math.max(0.01, 1 - p.timer) ? { said } as const : {}
        go(finish(v(), card.id, how)!.changes)
        t.touches += 1 + (how.said ? 1 : 0); t.done++
        if (wall.has(card.id)) { t.stuckDone++; t.cleared++; wall.delete(card.id) }
        if (card.due && card.due < day) t.dueMissed++
        t.stuckDays.push(d - born.get(card.id)!)
      }
    }
    const end = closeDay(v()); go(end.changes); t.touches++
    if (overOf(v(), day) > 10) t.overDays++
    if (tired) t.lowTouches.push(t.touches - before)
    t.maxTouches = Math.max(t.maxTouches, t.touches - before)
  }
  for (const id in w.cards) t.backs += returnsOf(v(), w.cards[id]!)
  return { world: w, tally: t, at: v() }
}
export { borrow, borrowDays, dayBroke, limitsOf, place, workedOn, type Card }
