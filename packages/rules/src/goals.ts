import { capacityOf, countedOn, kindOf, loadOf } from './capacity.ts'
import { sumForecast } from './forecast.ts'
import { hereShare, isAuto } from './guess.ts'
import { addDays, daysBetween } from './time.ts'
import { goalAwake, isLive } from './world.ts'
import { dueMatters, leftOf, type View } from './view.ts'
import { dueBehind } from './when.ts'
import type { Card, Change, Day, Direction, Goal, Id, Min } from './types.ts'

export interface DirectionState {
  direction: Direction
  open: number
  done: number
  doneMin: Min
  leftMin: Min
  /** Днів без жодної зробленої тут справи; null, якщо ще нічого не зроблено. */
  silentDays: number | null
}

export interface GoalState {
  goal: Goal
  directions: DirectionState[]
  open: number
  done: number
  spentMin: Min
  /** Скільки лишилось: ймовірно та майже напевно (85 %). */
  left: { likely: Min; safe: Min }
  /** Частка віддаленого часу від «готовий витратити», якщо назвали. */
  appetite: number | null
  silentDays: number | null
}

/** Стан цілі для малюнка й огляду. Відсотків «готовності» немає: закриває ціль людина. */
export function goalState(view: View, goalId: Id): GoalState | null {
  const goal = view.world.goals[goalId]
  if (!goal) return null
  const dirs = Object.values(view.world.directions).filter(d => d.goalId === goalId)
    .sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : a.createdAt - b.createdAt))
  const by = new Map(dirs.map(d => [d.id, { direction: d, open: 0, done: 0, doneMin: 0, leftMin: 0, silentDays: null } as DirectionState]))
  const open: { card: Card; leftMin: Min }[] = []
  let done = 0
  let spent = 0
  for (const id in view.world.cards) {
    const c = view.world.cards[id]!
    const d = c.directionId ? by.get(c.directionId) : undefined
    if (!d || c.state === 'released' || c.state === 'split') continue
    spent += view.spent.get(id) ?? 0
    if (c.state === 'done') {
      d.done++; done++
      d.doneMin += c.actualMin ?? c.shownMin ?? 0
      const silent = daysBetween(c.doneDay!, view.day)
      d.silentDays = d.silentDays === null ? silent : Math.min(d.silentDays, silent)
    } else {
      const left = leftOf(view, c)
      d.open++; d.leftMin += left
      open.push({ card: c, leftMin: left })
    }
  }
  const directions = [...by.values()]
  const silents = directions.map(d => d.silentDays).filter((x): x is number => x !== null)
  return {
    goal, directions, open: open.length, done, spentMin: Math.round(spent),
    left: sumForecast(open, view.history),
    appetite: goal.appetiteMin ? spent / goal.appetiteMin : null,
    silentDays: silents.length ? Math.min(...silents) : null,
  }
}

/**
 * Коли ціль, імовірно, завершиться: дві дати замість однієї (M-134). Темп береться з останніх чотирьох тижнів.
 * null: ще рано казати (менше шести закритих справ і чотирьох тижнів), темпу немає або справ не лишилось.
 */
export function goalDates(view: View, goalId: Id): { likely: Day; safe: Day } | null {
  const st = goalState(view, goalId)
  if (!st || !st.open) return null
  let first: Day | null = null
  let recent = 0
  const from = addDays(view.day, -28)
  for (const [day, cards] of view.spentDay) for (const [id, min] of cards) {
    const dir = view.world.cards[id]?.directionId
    if (!dir || view.world.directions[dir]?.goalId !== goalId) continue
    if (!first || day < first) first = day
    if (day >= from) recent += min
  }
  if (!first || recent < 60 || st.done < 6 && daysBetween(first, view.day) < 28) return null
  const span = Math.min(28, Math.max(7, daysBetween(first, view.day) + 1))
  const at = (min: Min) => addDays(view.day, Math.min(3650, Math.ceil(min / (recent / span))))
  return { likely: at(st.left.likely), safe: at(st.left.safe * 1.15) } // темп теж коливається
}

/** Чи можна розбудити ще одну ціль. Інакше програма питає, яку з активних приспати. */
export function canWake(view: View, goalId?: Id): { ok: boolean; active: Id[] } {
  const active = Object.values(view.world.goals)
    .filter(g => g.kind === 'goal' && g.state === 'active' && g.id !== goalId).map(g => g.id)
  return { ok: active.length < view.limits.activeGoals, active }
}

export function setGoal(goalId: Id, state: Goal['state']): Change[] {
  return [{ table: 'goals', id: goalId, set: { state } }]
}

export interface DueRisk {
  due: Day
  cardIds: Id[]
  goalId: Id | null
  /** Усе, що треба встигнути до цієї дати, разом із ранішими строками. */
  needMin: Min
  safeMin: Min
  haveMin: Min
  /** ok: влазить із запасом; tight: лише якщо пощастить; short: не влазить. */
  state: 'ok' | 'tight' | 'short'
  shortMin: Min
}

/**
 * Чи влізе все зі строком у дні, що лишились. Дивиться на місяць уперед, найближчий строк першим.
 * Саме це має попередити в середу про напружену неділю.
 */
export function deadlines(view: View, within = 28): DueRisk[] {
  const items: { due: Day; card: Card }[] = []
  for (const id in view.world.cards) {
    const c = view.world.cards[id]!
    if (c.state === 'done' || c.state === 'released' || c.state === 'split') continue
    // Те, що ще чекає свого часу, теж доведеться зробити до строку. «Колись» і без дати строку не мають.
    if (!isLive(view.world, c, view.day) && !(c.state === 'sleeping' && c.until && c.due || c.when)) continue
    if (!goalAwake(view.world, c)) continue
    if (c.at && !c.due) continue // подію наперед не зробиш, а минулу робити вже пізно
    const goal = c.directionId ? view.world.goals[view.world.directions[c.directionId]?.goalId ?? ''] : undefined
    // Справа, на яку чекає інша зі строком, має встигнути до того самого дня.
    const behind = dueBehind(view.world, id), own = c.due && dueMatters(view, c) ? c.due : null
    const due = behind && daysBetween(behind, view.day) <= 14 && !(own && own < behind) ? behind : own ?? goal?.due ?? null
    if (!due || daysBetween(view.day, due) > within || daysBetween(due, view.day) > 14) continue
    items.push({ due: due < view.day ? view.day : due, card: c })
  }
  const dates = [...new Set(items.map(i => i.due))].sort()
  const out: DueRisk[] = []
  for (const due of dates) {
    const before = items.filter(i => i.due <= due).map(i => ({ card: i.card, leftMin: leftOf(view, i.card) }))
    const mine = items.filter(i => i.due === due)
    const need = sumForecast(before, view.history)
    let have = 0
    // Сам день строку не рахуємо, якщо він не сьогодні: здають зазвичай зранку.
    for (let d = view.day; d < due || d === view.day; d = addDays(d, 1)) {
      const cap = capacityOf(view, d)
      if (cap.kind === 'work') have += Math.max(0, cap.min - (d === view.day ? countedOn(view, d) : 0)) * (d > view.day && isAuto(view, d) ? hereShare(view, d) : 1)
    }
    const goals = new Set(mine.map(i => i.card.directionId ? view.world.directions[i.card.directionId]?.goalId : null))
    out.push({
      due, cardIds: mine.map(i => i.card.id), goalId: goals.size === 1 ? [...goals][0] ?? null : null,
      needMin: need.likely, safeMin: need.safe, haveMin: Math.round(have),
      state: need.safe <= have ? 'ok' : need.likely <= have ? 'tight' : 'short',
      shortMin: Math.max(0, need.likely - Math.round(have)),
    })
  }
  return out
}

/** Частка кожної цілі в роботі за проміжок. Вільні справи під ключем ''. */
export function sharesOf(view: View, from: Day, to: Day): Map<Id, Min> {
  const out = new Map<Id, Min>()
  for (const [day, cards] of view.spentDay) {
    if (day < from || day > to) continue
    for (const [id, min] of cards) {
      const dir = view.world.cards[id]?.directionId
      const goal = dir ? view.world.directions[dir]?.goalId ?? '' : ''
      out.set(goal, (out.get(goal) ?? 0) + min)
    }
  }
  return out
}

export { kindOf, loadOf }
