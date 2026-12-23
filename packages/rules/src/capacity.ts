import { addDays, instantOf, weekday, weekOf } from './time.ts'
import { dayRec, energyOf, weekRec } from './world.ts'
import { leftOf, spentOn, workedOn, type View } from './view.ts'
import type { Card, Day, Id, Min } from './types.ts'

const r5 = (m: Min): Min => Math.max(0, Math.round(m / 5) * 5)

export type DayKind = 'work' | 'rest' | 'off'
/** Чому сьогодні саме стільки. Програма має вміти це пояснити. */
export type CapWhy = 'usual' | 'today' | 'borrowed' | 'rest' | 'off' | 'quiet' | 'yesterday' | 'low' | 'evening'

export interface Capacity {
  day: Day
  kind: DayKind
  /** Межа дня. */
  min: Min
  /** Стеля: далі програма не допомагає. */
  ceil: Min
  /** Скільки разів цього тижня ще можна взяти понад межу. */
  pushesLeft: number
  /** Перша частина є початком, решта поправками зі знаком. */
  parts: { why: CapWhy; min: Min }[]
}

export function kindOf(view: View, day: Day): DayKind {
  const rec = dayRec(view.world, day)
  if (rec.kind) return rec.kind
  if (rec.free !== null) return rec.free > 0 ? 'work' : 'rest'
  return usualFree(view, day) > 0 ? 'work' : 'rest'
}

export function usualFree(view: View, day: Day): Min {
  const wd = weekday(day)
  return view.world.me.free?.[wd] ?? (wd < 5 ? view.limits.freeWork : 0)
}

/** Межа без поправок на вчора, втому й вечір. */
function base(view: View, day: Day): { min: Min; why: CapWhy } {
  const L = view.limits
  const rec = dayRec(view.world, day)
  const kind = kindOf(view, day)
  if (kind !== 'work') return { min: L.restMin, why: kind }
  const free = rec.free ?? (usualFree(view, day) || L.freeWork)
  if (rec.borrowed) return { min: r5(Math.min(free, L.borrowMax) * L.share), why: 'borrowed' }
  return { min: r5(free * L.share), why: rec.free !== null ? 'today' : 'usual' }
}

/** Перепрацьоване того дня: лише справжня робота, а не сміливий план. */
export function overOf(view: View, day: Day): Min {
  if (dayRec(view.world, day).borrowed) return 0 // за позичений день платить окремий відпочинок
  return Math.max(0, workedOn(view, day) - base(view, day).min)
}

/** Чи пішов на цей день один із двох дозволених переборів. */
function pushed(view: View, day: Day): boolean {
  if (dayRec(view.world, day).borrowed) return false
  if (overOf(view, day) > 10) return true
  return (view.byDay.get(day) ?? []).some(p => p.over)
}

export function pushesLeft(view: View, day: Day): number {
  let used = 0
  for (let i = 1; i < 7; i++) if (pushed(view, addDays(day, -i))) used++
  return Math.max(0, view.limits.pushesPer7 - used)
}

export function capacityOf(view: View, day: Day = view.day): Capacity {
  const L = view.limits
  const rec = dayRec(view.world, day)
  const kind = kindOf(view, day)
  const b = base(view, day)
  const parts: Capacity['parts'] = [{ why: b.why, min: b.min }]
  let min = b.min
  const cutTo = (why: CapWhy, to: Min) => {
    const t = r5(to)
    if (t < min) { parts.push({ why, min: t - min }); min = t }
  }
  if (kind === 'work' && !rec.borrowed && weekRec(view.world, weekOf(day)).quiet) cutTo('quiet', min * 0.5)
  if (kind === 'work' && !rec.borrowed) {
    const prev = addDays(day, -1)
    // Для завтра вважаємо, що сьогоднішній план збудеться.
    const over = prev === view.day && !dayRec(view.world, prev).borrowed
      ? Math.max(overOf(view, prev), loadOf(view, prev).loadMin - base(view, prev).min)
      : overOf(view, prev)
    if (over > 0) cutTo('yesterday', Math.max(min * L.carryFloor, min - over))
  }
  if (rec.low) cutTo('low', b.min * L.lowShare)
  const endsAt = rec.endsAt ?? view.world.me.endsAt
  if (day === view.day && endsAt !== null) {
    const left = (instantOf(day, endsAt, view.now.zone, view.world.me.dayStartMin) - view.now.at) / 60_000
    cutTo('evening', workedOn(view, day) + Math.max(0, left) * L.share)
  }
  const left = pushesLeft(view, day)
  const ceil = rec.borrowed ? Math.max(min, Math.min(rec.free ?? L.freeWork, L.borrowMax))
    : kind === 'work' && !rec.low && left > 0 ? r5(min * L.ceil) : min
  return { day, kind, min, ceil, pushesLeft: left, parts }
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

export interface Load { cards: OnDay[]; loadMin: Min; workedMin: Min }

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
    if (c.done) return // зроблене вже не робиться важчим
    c.heavyMin = r5(c.costMin * (view.limits.heavyFactor - 1))
    c.costMin += c.heavyMin
  })
  return { cards, loadMin: cards.reduce((t, c) => t + c.costMin, 0), workedMin: workedOn(view, day) }
}

function row(view: View, card: Card, day: Day, portionMin: Min | null, over: boolean): OnDay {
  const w = spentOn(view, card.id, day)
  const done = card.state === 'done'
  const plan = done ? 0 : portionMin !== null ? portionMin : leftOf(view, card) + w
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
