import { capacityOf, loadOf } from './capacity.ts'
import { laterFor, place, placementId, takeOff } from './day.ts'
import { isOpen, paceState } from './pace.ts'
import { enough, finish, logged, type Finished } from './timer.ts'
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

/** go: роблю далі. later: на сьогодні досить, решту на інший день. note: лише записати, скільки ще: день тут ні до чого. */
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

/**
 * Записати, скільки ще лишилось, разом зі змінами, після яких воно лишилось. worked: стільки в них дописано без таймера.
 * Число, яке людина бачила й лишила, уже враховує звичну поправку: удруге її не додаємо. «Рівно стільки й стоп» тут скінчилось.
 */
function settled(view: View, card: Card, changes: Change[], min: Min, worked: Min, more: Partial<Card> | null = null): Change[] {
  const told = (spent: Min): Change => ({
    table: 'cards', id: card.id, set: {
      touchedAt: view.now.at, touchedDay: view.day, ...more,
      ...(!isOpen(card) && { left: { min, spent, by: 'share' as const }, ...(card.timebox && { timebox: false }) }),
    },
  })
  // Чверть години, що затягнулась на дві, здавалась забутим таймером. Людина тут і каже, що ні: рахуємо справжнє.
  const guess = told(Math.round(view.spent.get(card.id) ?? 0) + worked)
  return [...changes, told(Math.round(look(apply(view.world, [...changes, guess]), view.now).spent.get(card.id) ?? 0))]
}

export function offPlan(view: View, cardId: Id, say: { steps: readonly NewStep[]; rest: Min }, then: OffThen, newId: NewId): OffPlan | null {
  const card = view.world.cards[cardId]
  if (!card || card.at || card.state === 'done' || card.state === 'released' || card.state === 'split') return null
  const steps = say.steps.filter(s => s.title.trim()), min = Math.max(5, Math.round(say.rest)), p = onToday(view, cardId), timed = timedToday(view, cardId)
  const worked = timed || !p || then === 'note' ? 0 : Math.max(0, r5(leftOf(view, card) + stepsMin(steps) - min))
  const checks = steps.length ? [...card.checks, ...steps.map(s => ({ id: newId(), title: s.title.trim(), done: false }))] : null
  const after = (changes: Change[]) => look(apply(view.world, changes), view.now)
  const settle = (changes: Change[]) => settled(view, card, changes, min, worked, checks && { checks })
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

/* ---------- зроблене, якого не було в плані ---------- */

/** Довше за це одним присідом не роблять: тоді здогад про сьогодні коротший, а решту справи людина скаже сама. */
const SITTING: Min = 240

/** Що програма думає про вже зроблене. all: скільки пішло, якщо зроблено все. part і rest: якщо лише частину. */
export function didGuess(view: View, card: Card): { all: Min; part: Min; rest: Min } {
  const left = leftOf(view, card), day = card.pace?.min ?? SITTING / 2
  const part = Math.max(5, Math.min(r5(left / 2), day))
  return { all: Math.min(left, SITTING), part, rest: Math.max(5, left - part) }
}

/** min: скільки пішло сьогодні понад уже записане. rest: скільки лишилось, null: нічого, справу зроблено. same: числа ніхто не чіпав. */
export interface DidSay { min: Min; rest: Min | null; same?: boolean }

/**
 * «Уже зроблено» про справу, якої на аркуші немає: з води, з іншого дня або щойно записану. Межа дня стосується планів,
 * а не того, що вже сталося, тож дозволу тут не питаємо: день приймає зроблене завжди, а перебір рахує, як і будь-який.
 */
export function did(view: View, cardId: Id, say: DidSay, newId: NewId): { changes: Change[]; finished: Finished | null } | null {
  const card = view.world.cards[cardId], min = Math.max(1, Math.round(say.min))
  if (!card || card.state === 'done' || card.state === 'released' || card.state === 'split') return null
  if (say.rest === null) {
    const spent = Math.round(view.spent.get(cardId) ?? 0), sure = say.same && min === leftOf(view, card)
    const finished = finish(view, cardId, sure ? { said: 'about' } : { min: spent + min })
    return finished && { changes: finished.changes, finished }
  }
  if (card.at) return null
  const rest = Math.max(5, Math.round(say.rest))
  // Те, що стояло шматком на інший день, більшим за решту бути не може.
  const slim = (view.byCard.get(cardId) ?? []).filter(p => p.offAt === null && p.day > view.day && p.portionMin !== null && p.portionMin >= rest)
    .map((p): Change => ({ table: 'placements', id: p.id, set: { portionMin: null } }))
  return { changes: [...settled(view, card, enough(view, cardId, newId, min), rest, min), ...slim], finished: null }
}
