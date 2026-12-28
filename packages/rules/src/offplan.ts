import { capacityOf, loadOf } from './capacity.ts'
import { laterFor, place, placementId, takeOff } from './day.ts'
import { isOpen, paceState } from './pace.ts'
import { enough, logged } from './timer.ts'
import { leftOf, look, running, spentOn, type View } from './view.ts'
import { apply } from './world.ts'
import type { Card, Change, Day, Id, Min, NewId } from './types.ts'

/**
 * «Не за планом»: вилізли нові кроки, не вистачило часу або те й інше разом. Людина не мусить розбирати, котре з трьох:
 * вона дописує кроки, якщо вони є, поправляє число, якщо воно не те, і каже «роблю далі» або «решту потім».
 */

/** Крок, про який часу не сказали. */
export const STEP: Min = 15
/** Що менше, те вже не варто окремого шматка. */
const BITE: Min = 15
const TOLERANCE = 5
const r5 = (min: Min): Min => Math.round(min / 5) * 5

export interface NewStep { title: string; min: Min | null }
export const stepsMin = (steps: readonly NewStep[]): Min => steps.reduce((sum, s) => sum + (s.min ?? STEP), 0)

const onToday = (view: View, id: Id) => { const p = view.world.placements[placementId(id, view.day)]; return p?.offAt === null ? p : null }
const worthy = (view: View, id: Id): boolean => spentOn(view, id, view.day) >= 1
/** Сьогодні йшов таймер, хай і щойно ввімкнений: тоді зроблене відоме точно, і вгадувати нема чого. */
export const timedToday = (view: View, id: Id): boolean => worthy(view, id) || running(view.world)?.cardId === id

/** Скільки ще, на думку програми: від цього числа людина відштовхується. Без таймера вважаємо, що зроблено десь половину. */
export function restGuess(view: View, card: Card): Min {
  const left = leftOf(view, card), p = onToday(view, card.id)
  if (!p || timedToday(view, card.id)) return left
  return Math.max(5, r5(p.portionMin !== null && p.portionMin < left ? left - p.portionMin : left / 2))
}

/** go: роблю далі. later: на сьогодні досить, решту на інший день. note: лише записати, день тут ні до чого. */
export type OffThen = 'go' | 'later' | 'note'
export interface OffPlan {
  changes: Change[]
  /** Скільки зроблено сьогодні, коли таймера не було. */
  worked: Min
  /** Скільки зроблено сьогодні разом. */
  did: Min
  /** later: куди лягла решта й скільки її там. null: вільного дня до строку немає, решта чекає у воді. */
  rest: { day: Day; min: Min; whole: boolean } | null
  /** go: стільки ще влізе сьогодні, якщо влізе не все. */
  bite: Min | null
  /** go: на стільки день вийде за метр. */
  overMin: Min
}

export function offPlan(view: View, cardId: Id, say: { steps: readonly NewStep[]; rest: Min }, then: OffThen, newId: NewId): OffPlan | null {
  const card = view.world.cards[cardId]
  if (!card || card.at || card.state === 'done' || card.state === 'released' || card.state === 'split') return null
  const steps = say.steps.filter(s => s.title.trim()), min = Math.max(5, Math.round(say.rest)), p = onToday(view, cardId), timed = timedToday(view, cardId)
  const worked = timed || !p || then === 'note' ? 0 : Math.max(0, r5(leftOf(view, card) + stepsMin(steps) - min))
  const checks = steps.length ? [...card.checks, ...steps.map(s => ({ id: newId(), title: s.title.trim(), done: false }))] : null
  // Число, яке людина бачила й лишила, уже враховує звичну поправку: удруге її не додаємо. «Рівно стільки й стоп» тут скінчилось.
  const told = (spent: Min): Change => ({
    table: 'cards', id: cardId, set: {
      touchedAt: view.now.at, touchedDay: view.day, ...(checks && { checks }),
      ...(!isOpen(card) && { left: { min, spent, by: 'share' as const }, ...(card.timebox && { timebox: false }) }),
    },
  })
  const after = (changes: Change[]) => look(apply(view.world, changes), view.now)
  /** Чверть години, що затягнулась на дві, здавалась забутим таймером. Людина тут і каже, що ні: рахуємо справжнє. */
  const settle = (changes: Change[]): Change[] => {
    const spent = Math.round(after([...changes, told(Math.round(view.spent.get(cardId) ?? 0) + worked)]).spent.get(cardId) ?? 0)
    return [...changes, told(spent)]
  }
  const out: OffPlan = { changes: settle([]), worked, did: 0, rest: null, bite: null, overMin: 0 }
  if (then === 'note') return out

  if (then === 'go') {
    if (worked > 0) out.changes = settle([logged(view, cardId, worked, newId)])
    const next = after(out.changes), now = next.world.cards[cardId]!, cap = capacityOf(next).min
    out.did = Math.round(spentOn(next, cardId, view.day))
    const load = (portionMin: Min | null) => loadOf(next, view.day, { card: now, portionMin }).loadMin
    if (p && p.portionMin !== null) return out // шматок і так має свою межу на сьогодні
    out.overMin = Math.max(0, load(null) - cap)
    if (out.overMin <= TOLERANCE) { out.overMin = 0; return out }
    if (!p || p.over) return out // перебір людина вже вибрала сама
    for (let b = Math.floor((leftOf(next, now) - 5) / 5) * 5; b >= BITE; b -= 5) if (load(out.did + b) <= cap) { out.bite = b; break }
    if (out.bite) out.changes = [...out.changes, { table: 'placements', id: p.id, set: { portionMin: out.did + out.bite } }]
    return out
  }

  // Сьогодні до справи не дійшло: тоді переїжджає вся.
  const real = worthy(view, cardId), awake = real ? after(settle([])) : view // справжнє зроблене має закрити й сьогоднішній шматок
  out.changes = settle(real || worked > 0 ? enough(awake, cardId, newId, real ? undefined : worked) : takeOff(view, cardId, 'later'))
  const next = after(out.changes), put = restTo(next, cardId)
  out.did = Math.round(spentOn(next, cardId, view.day))
  if (put) { out.changes = [...out.changes, ...put.changes]; out.rest = put.rest }
  return out
}

/** Покласти решту на найближчий день, де для неї є місце, не пізніше строку. Справа «потроху» розходиться по днях сама. */
export function restTo(view: View, cardId: Id): { changes: Change[]; rest: NonNullable<OffPlan['rest']> } | null {
  const card = view.world.cards[cardId]
  if (!card || card.at) return null
  if (card.pace) {
    const d = paceState(view, card)?.days.find(d => d.day > view.day && d.min > 0)
    return d ? { changes: [], rest: { ...d, whole: false } } : null
  }
  const to = laterFor(view, card, view.day)
  const r = to && place(view, cardId, { day: to.day, portionMin: to.portionMin ?? null })
  return to && r?.ok ? { changes: r.changes, rest: { day: to.day, min: to.portionMin ?? leftOf(view, card), whole: !to.portionMin } } : null
}

/** Де вже лежить решта: найближчий день попереду, на якому ця справа стоїть. */
export const restDay = (view: View, cardId: Id): Day | null =>
  (view.byCard.get(cardId) ?? []).filter(p => p.offAt === null && p.day > view.day).map(p => p.day).sort()[0] ?? null

/** Перший незроблений крок: з нього справу найлегше продовжити. */
export const nextStep = (card: Card): string | null => card.checks.find(c => !c.done)?.title ?? null
