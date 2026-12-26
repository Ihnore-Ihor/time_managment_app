/** Порядок справ на аркуші. Без React, щоб перевіряти тестами; розкладку рахує packages/cards. */
import { dayState, placementId, type Card, type DayState, type Id, type OnDay, type View } from '@app/rules'

export interface Row extends OnDay { card: Card; at: number }

/** Справи дня за порядком. Хвилини рахують правила, порядок тримає мить, коли справу поклали. */
export function rowsOf(view: View, state: Pick<DayState, 'cards' | 'day'> = dayState(view), at?: { id: Id; at: number }): Row[] {
  return state.cards.flatMap(c => {
    const card = view.world.cards[c.cardId]
    if (!card) return []
    const p = view.world.placements[placementId(c.cardId, state.day)]
    return [{ ...c, card, at: at?.id === c.cardId ? at.at : p?.at ?? card.doneAt ?? 0 }]
  }).sort((a, b) => a.at - b.at || (a.cardId < b.cardId ? -1 : 1))
}

/** Мить, що ставить справу на місце index серед решти. */
export function atFor(rows: readonly Row[], id: Id, index: number, now: number): number {
  const rest = rows.filter(r => r.cardId !== id)
  const before = rest[index - 1], after = rest[index]
  if (!before && !after) return now
  if (!before) return after!.at - 1000
  if (!after) return Math.max(now, before.at + 1000)
  return (before.at + after.at) / 2
}
