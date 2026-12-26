/** Дані сцени верфі з цілей і справ. Дошки стоять за часом появи, тож нічого не стрибає. */
import { goalOf, placementId, type Card, type Id, type View, type World } from '@app/rules'
import { weightFromHours, type Goal as Boat, type SeaData } from '@promysel/fish3d'
import { dirsOf, placeOf } from './app.ts'

const LIMIT = 24
export function boatOf(view: View, id: Id, launched = false): Boat | null {
  const goal = view.world.goals[id]
  if (!goal) return null
  const by = new Map<Id, Card[]>()
  for (const k in view.world.cards) {
    const c = view.world.cards[k]!
    if (!c.directionId || c.state === 'released' || c.state === 'split') continue
    const list = by.get(c.directionId)
    if (list) list.push(c); else by.set(c.directionId, [c])
  }
  const dirs = Object.values(view.world.directions).filter(d => d.goalId === id && (d.state !== 'done' || by.get(d.id)?.some(c => c.state === 'done')))
    .sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : a.createdAt - b.createdAt))
  return {
    id, name: goal.title, launched: launched || goal.state === 'done',
    sections: dirs.map(d => ({
      id: d.id, name: d.title,
      planks: (by.get(d.id) ?? []).sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1)).slice(-LIMIT)
        .map(c => ({ id: c.id, name: c.title, state: placeOf(view, c), weight: weightFromHours((c.actualMin ?? c.estimateMin ?? 30) / 60) })),
    })),
  }
}

/** Човен, який зараз на стапелі: вибраний, або з сьогоднішньою справою, або перший. */
export function currentBoat(world: World, view: View, asked: Id | null): Id | null {
  const goals = Object.values(world.goals).filter(g => g.state === 'active')
  if (asked && asked !== 'harbour' && goals.some(g => g.id === asked)) return asked
  const today = Object.values(world.cards).find(c => goalOf(world, c)?.kind === 'goal' && goalOf(world, c)?.state === 'active' && world.placements[placementId(c.id, view.day)]?.offAt === null)
  if (today) return goalOf(world, today)!.id
  return goals.sort((a, b) => Number(a.kind === 'base') - Number(b.kind === 'base') || (a.order < b.order ? -1 : 1))[0]?.id ?? null
}
export const harbourOf = (view: View): Boat[] => Object.values(view.world.goals).filter(g => g.state === 'done')
  .sort((a, b) => a.createdAt - b.createdAt).map(g => boatOf(view, g.id, true)!)

export type { SeaData }
export { dirsOf }
