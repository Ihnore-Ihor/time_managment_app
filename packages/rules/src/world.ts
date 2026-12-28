import { limitsOf } from './limits.ts'
import { today } from './time.ts'
import { ripe } from './when.ts'
import type {
  Card, Change, Day, DayRec, Goal, Id, Me, Now, Placement, Direction, TableName, Week, World,
} from './types.ts'

export function newMe(set: Partial<Me> = {}): Me {
  return { id: 'me', free: null, outside: null, auto: null, shifts: null, dayStartMin: 240, endsAt: null, aimEnd: null, zone: null, mute: false, notices: {}, tune: {}, ...set }
}

export function emptyWorld(me: Partial<Me> = {}): World {
  return {
    me: newMe(me), goals: {}, directions: {}, cards: {}, placements: {}, sessions: {}, days: {}, weeks: {}, says: {},
  }
}

export const emptyDay = (id: Day): DayRec => ({
  id, seen: false, free: null, freeWas: null, guess: null, kind: null, low: false, outside: null, fireId: null, endsAt: null, upTo: null, up: null, borrowed: false, paidOn: null, closedAt: null,
})
export const emptyWeek = (id: Day): Week => ({ id, focusIds: [], quiet: false, reviewed: false })

export const dayRec = (world: World, day: Day): DayRec => world.days[day] ?? emptyDay(day)
export const weekRec = (world: World, id: Day): Week => world.weeks[id] ?? emptyWeek(id)

/** Нова картка. Обов'язкова лише назва. */
export function newCard(world: World, now: Now, id: Id, title: string, set: Partial<Card> = {}): Change {
  const card: Card = {
    id, title, directionId: null, parentId: null, type: null, energy: null, pull: 0,
    estimateMin: null, estimateRange: null, timebox: false, estimateGuessed: false, firstStep: '', doneWhen: '', checks: [],
    state: 'open', until: null, due: null, before: null, when: null, at: null, remind: null, bell: null, repeat: null, pace: null, left: null,
    createdAt: now.at, touchedAt: now.at, touchedDay: today(world, now),
    doneAt: null, doneDay: null, actualMin: null, actualFrom: null, shownMin: null, excluded: false,
    stuckWhy: null, stuckDay: null, askedDay: null,
    order: '', ...set,
  }
  return { table: 'cards', id, set: card }
}

export function newGoal(now: Now, id: Id, title: string, set: Partial<Goal> = {}): Change {
  return {
    table: 'goals', id,
    set: {
      id, title, why: '', doneWhen: '', kind: 'goal', state: 'active', due: null, appetiteMin: null,
      createdAt: now.at, order: '', ...set,
    },
  }
}

export function newDirection(now: Now, id: Id, goalId: Id, title: string, set: Partial<Direction> = {}): Change {
  return {
    table: 'directions', id,
    set: { id, goalId, title, state: 'active', fromCardId: null, createdAt: now.at, order: '', ...set },
  }
}

const blanks: Partial<Record<TableName, (id: Id) => object>> = { days: emptyDay, weeks: emptyWeek }

/** Застосувати зміни. Вхідний світ не змінюється. */
export function apply(world: World, changes: readonly Change[]): World {
  if (!changes.length) return world
  const next: World = { ...world }
  const copied = new Set<string>()
  for (const c of changes) {
    if (c.table === 'me') { next.me = { ...next.me, ...c.set }; continue }
    if (!copied.has(c.table)) {
      copied.add(c.table);
      (next as unknown as Record<string, object>)[c.table] = { ...next[c.table] }
    }
    const table = next[c.table] as unknown as Record<Id, object>
    table[c.id] = { ...(table[c.id] ?? blanks[c.table]?.(c.id)), ...c.set }
  }
  return next
}

/**
 * Зміни, що повертають усе як було («повернути» протягом 10 секунд).
 * Записів, яких до того не було, модуль не стирає: картку відпускає, решту знімає.
 */
export function undo(before: World, changes: readonly Change[]): Change[] {
  const out: Change[] = []
  for (const c of [...changes].reverse()) {
    const old = (c.table === 'me' ? before.me : before[c.table][c.id]) as unknown as Record<string, unknown> | undefined
    if (old) {
      const set: Record<string, unknown> = {}
      for (const key of Object.keys(c.set)) set[key] = old[key] ?? null // поля, якого давніший запис не має, теж нема
      out.push({ table: c.table, id: c.id, set } as Change)
    } else if (c.table === 'cards') {
      out.push({ table: 'cards', id: c.id, set: { state: 'released' } })
    } else if (c.table === 'placements') {
      out.push({ table: 'placements', id: c.id, set: { offAt: (c.set as Placement).at, offWhy: 'swap' } })
    } else if (c.table === 'sessions') {
      out.push({ table: 'sessions', id: c.id, set: { end: (c.set as { start: number }).start, fixedMin: 0 } })
    } else if (c.table === 'days') {
      // Дня ще не торкались, тож і побаченим він не стає: побачене завтра програма вважала б сьогоднішнім.
      out.push({ table: 'days', id: c.id, set: emptyDay(c.id) })
    } else if (c.table === 'weeks') {
      out.push({ table: 'weeks', id: c.id, set: emptyWeek(c.id) })
    } else if (c.table === 'directions') {
      out.push({ table: 'directions', id: c.id, set: { state: 'done' } })
    } else if (c.table === 'goals') {
      out.push({ table: 'goals', id: c.id, set: { state: 'released' } })
    }
  }
  return out
}

/** Перша картка в ланцюжку повторень. */
export const repeatRoot = (id: Id): Id => id.split('~')[0]!

export const goalOf = (world: World, card: Card): Goal | null => {
  const dir = card.directionId ? world.directions[card.directionId] : undefined
  return (dir && world.goals[dir.goalId]) || null
}

/** Побут, здоров'я, гроші, догляд: справи сталої цілі. Межі робочих годин їх не стосуються (M-174). */
export const isHome = (world: World, card: Card): boolean => goalOf(world, card)?.kind === 'base'

/** Нерозрізана, незакрита, не чекає й не спить (або час чекання вже минув, або сталося те, на що чекала). */
export function isLive(world: World, card: Card, day: Day): boolean {
  if (card.state === 'open') return true
  if (card.state !== 'waiting' && card.state !== 'sleeping') return false
  return card.until !== null ? card.until <= day : ripe(world, card, day)
}

export function energyOf(card: Card): 'light' | 'heavy' | null {
  if (card.energy) return card.energy
  if (!card.type) return null
  return card.type === 'routine' || card.type === 'talk' ? 'light' : 'heavy'
}

/**
 * Дати, що насправді оживають: ціль спить, тож і її картки мовчать. Прибраний відсік справ не присипляє: людина змінила
 * будову човна, а не відмовилась від роботи.
 */
export function goalAwake(world: World, card: Card): boolean {
  if (!card.directionId) return true
  const dir = world.directions[card.directionId]
  if (!dir) return true
  if (dir.state === 'paused') return false
  const goal = world.goals[dir.goalId]
  return !goal || goal.state === 'active'
}

/** Справа має власну дату: подію, нагадування, яке людина поставила сама, або строк. День ритму строком не є. */
export const ownDate = (card: Card): boolean => !!card.at || !!card.bell || !!card.due && !card.repeat

/**
 * Чи каже справа про свою дату. Ціль може спати, а концерт від цього не переноситься: те, що має власну дату,
 * не засинає. У завершеній цілі лишаються події: човен спущено, а захист чи свято все одно настане. Відпущена мовчить уся.
 */
export function speaks(world: World, card: Card): boolean {
  if (goalAwake(world, card)) return true
  const goal = goalOf(world, card)
  return goal?.state === 'done' ? !!card.at : ownDate(card) && goal?.state !== 'released'
}

export { limitsOf }
