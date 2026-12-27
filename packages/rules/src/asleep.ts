import { takeOff } from './day.ts'
import { eventDay, eventEnd } from './event.ts'
import { letGo } from './timer.ts'
import { running, spentOn, type View } from './view.ts'
import { goalOf, speaks } from './world.ts'
import type { Card, Change, Day, Id } from './types.ts'

/**
 * Приспати ціль. Її справи мовчать і сходять з аркушів, доки людина не розбудить, а те, що має власну дату, лишається:
 * концерт не переноситься від того, що хор відклали.
 */

/** Найближча власна дата справи, від сьогодні: подія, строк або нагадування. null: такої немає або вона вже минула. */
export function dateAhead(view: View, card: Card): Day | null {
  const { world, day } = view, days: Day[] = []
  if (card.at && (card.repeat || eventEnd(world, card.at) >= day)) days.push(eventDay(world, card.at) < day ? day : eventDay(world, card.at))
  if (card.due && !card.repeat && card.due >= day) days.push(card.due)
  if (card.bell && eventDay(world, card.bell) >= day) days.push(eventDay(world, card.bell))
  return days.sort()[0] ?? null
}

const open = (c: Card): boolean => c.state === 'open' || c.state === 'waiting' || c.state === 'sleeping'
/** Лежить у приспаній чи завершеній цілі, а про свою дату все одно скаже. */
export const wakeful = (view: View, card: Card): boolean => open(card) && speaks(view.world, card) && dateAhead(view, card) !== null

/** Що не засне разом із ціллю, найближче перше. Це людина має побачити до того, як приспить. */
export function staysAwake(view: View, goalId: Id): Card[] {
  return Object.values(view.world.cards).filter(c => goalOf(view.world, c)?.id === goalId && wakeful(view, c))
    .map(c => ({ c, day: dateAhead(view, c)! })).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0) || (a.c.at?.min ?? 0) - (b.c.at?.min ?? 0) || (a.c.id < b.c.id ? -1 : 1)).map(x => x.c)
}

/** Зняти справи цілі з сьогоднішнього й майбутніх аркушів. Відмовою від справи це не рахується. */
function offSheets(view: View, goalId: Id, stay: ReadonlySet<Id> = new Set()): Change[] {
  const out: Change[] = [], live = running(view.world)?.cardId
  for (const id in view.world.cards) {
    const c = view.world.cards[id]!
    if (!open(c) || stay.has(id) || id === live || goalOf(view.world, c)?.id !== goalId) continue
    for (const p of view.byCard.get(id) ?? []) if (p.day >= view.day && spentOn(view, id, p.day) <= 0) out.push(...takeOff(view, id, 'swap', p.day))
  }
  return out
}

/** Приспати. Те, за чим сидять або вже попрацювали цього дня, лишається на аркуші. */
export function sleepGoal(view: View, goalId: Id): Change[] {
  const goal = view.world.goals[goalId]
  if (!goal || goal.state === 'asleep') return []
  return [...offSheets(view, goalId, new Set(staysAwake(view, goalId).map(c => c.id))), { table: 'goals', id: goalId, set: { state: 'asleep' } }]
}

/** Відпустити ціль. Вона мовчить уся, разом із датами, тож і на аркушах її справам робити нічого. */
export const releaseGoal = (view: View, goalId: Id): Change[] =>
  view.world.goals[goalId] ? [...offSheets(view, goalId), { table: 'goals', id: goalId, set: { state: 'released' } }] : []

/** Подія ще попереду: її дата не зміниться від того, що ціль завершили. */
const eventAhead = (view: View, c: Card): boolean => !!c.at && (!!c.repeat || eventEnd(view.world, c.at) >= view.day)
/**
 * Що ще лежить у човні перед спуском. ahead: події попереду, вони лишаються в цілі й нагадають про себе;
 * rest: незроблене, про яке має сказати людина. Найближче за датою перше.
 */
export function aboard(view: View, goalId: Id): { ahead: Card[]; rest: Card[] } {
  const all = Object.values(view.world.cards).filter(c => open(c) && goalOf(view.world, c)?.id === goalId)
    .map(c => ({ c, day: dateAhead(view, c) ?? '9' })).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0) || a.c.createdAt - b.c.createdAt || (a.c.id < b.c.id ? -1 : 1)).map(x => x.c)
  return { ahead: all.filter(c => eventAhead(view, c)), rest: all.filter(c => !eventAhead(view, c)) }
}

/**
 * Спустити човен. keep: незроблене, яке ще потрібне. Воно виходить із цілі й живе у воді саме, зі своїми днями
 * на аркушах; решту відпускаємо. Без цього справи мовчки застрягли б у завершеній цілі.
 */
export function launchGoal(view: View, goalId: Id, keep: ReadonlySet<Id>): Change[] {
  if (!view.world.goals[goalId]) return []
  const out: Change[] = [], loose = (id: Id, set: Partial<Card> = {}) => out.push({ table: 'cards', id, set: { directionId: null, ...set } }), whole = new Set<Id>()
  for (const c of aboard(view, goalId).rest) {
    if (!keep.has(c.id)) { out.push(...letGo(view, c.id)); continue }
    loose(c.id, { touchedAt: view.now.at, touchedDay: view.day })
    // Розпиляна справа йде слідом за шматком: складена докупи, вона не має вернутись у завершену ціль.
    for (let up = c.parentId; up && !whole.has(up); up = view.world.cards[up]!.parentId) {
      const p = view.world.cards[up]
      if (!p || p.state !== 'split' || goalOf(view.world, p)?.id !== goalId) break
      whole.add(up); loose(up)
    }
  }
  return [...out, { table: 'goals', id: goalId, set: { state: 'done' } }]
}
