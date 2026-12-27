import { spentOn, stopFor, type View } from './view.ts'
import { canWaitOn } from './hazy.ts'
import { anchorOf, chained, dayOf, dozing, dueFrom, freed, laterThan, linksOf, newWhen, ripe, waiting } from './when.ts'
import { addDays } from './time.ts'
import type { Before, Card, Change, Day, Id } from './types.ts'

/**
 * Зв'язки між справами. Їх лише два, бо решту з того, що просять люди, вони й закривають: «спершу та, тоді ця» (можна
 * кілька перших і скільки-то днів між ними) та «за стільки-то днів до». Чому саме так і що відкинуто: research/links.md.
 */

const touch = (view: View, id: Id, set: Partial<Card>): Change =>
  ({ table: 'cards', id, set: { touchedAt: view.now.at, touchedDay: view.day, ...set } })
const active = (c: Card | undefined): c is Card => !!c && (c.state === 'open' || c.state === 'waiting' || c.state === 'sleeping')

/** Паузу між справами вибирають із цих. Інше число може назвати Claude. */
export const GAPS = [0, 1, 3, 7, 14]
/** Скільки днів до події вибирають. */
export const DAYS_BEFORE = [0, 1, 3, 7, 14, 30]
const MOST = 365
const days = (n: number): number => Math.min(MOST, Math.max(0, Math.round(n)))

/** Чи можна поставити id попереду справи: кола не буде, а сама вона не є подією. Подія станеться у свій день, хоч би що: до неї готуються (`setBefore`). */
export const canTie = (view: View, cardId: Id, id: Id): boolean => {
  const card = view.world.cards[cardId]
  return active(card) && !card.at && !linksOf(card.when).includes(id) && canWaitOn(view, cardId, id)
}

/** «Спершу id, тоді ця». Те, на що вона вже чекала, лишається: відкриється після останньої. */
export function tie(view: View, cardId: Id, id: Id): Change[] {
  const { world, day } = view, card = world.cards[cardId]
  if (!card || !canTie(view, cardId, id)) return []
  const old = card.when, links = [...linksOf(old).filter(x => { const c = world.cards[x] ?? world.goals[x]; return c && c.state !== 'released' }), id]
  const when = newWhen({
    from: old?.from ?? null, to: old?.to ?? null, id: links[0]!, also: links.slice(1), gap: old?.id ? old.gap ?? 0 : 0, chain: true,
    ask: old?.from ? old.ask : dozing(world, id) ? addDays(day, 7) : null, // про відкладену людина щойно бачила сама
  })
  // Сьогодні за неї вже не братись. Інший вибраний день лишається: його назвала людина.
  const off = spentOn(view, cardId, day) > 0 ? [] : (view.byCard.get(cardId) ?? []).filter(p => p.offAt === null && p.day === day)
  return [touch(view, cardId, { state: 'waiting', until: null, when }), ...stopFor(view, cardId), ...off.map(p => ({ table: 'placements', id: p.id, set: { offAt: view.now.at, offWhy: 'later' } }) as Change)]
}

/** Розв'язати. Коли це було останнє, чекати більше нема чого. */
export function untie(view: View, cardId: Id, id: Id): Change[] {
  const card = view.world.cards[cardId], w = card?.when
  if (!card || !w || !linksOf(w).includes(id)) return []
  const [first, ...also] = linksOf(w).filter(x => x !== id)
  return [touch(view, cardId, first ? { when: { ...w, id: first, also, told: null } } : { state: 'open', until: null, when: freed(w) })]
}

/** Скільки днів має минути між попередньою справою і цією: фарба сохне, посилка їде. */
export function setGap(view: View, cardId: Id, gap: number): Change[] {
  const w = view.world.cards[cardId]?.when
  return w?.id ? [touch(view, cardId, { when: { ...w, gap: days(gap), told: null } })] : []
}

/** Чи може строк справи йти за датою id: дата є, а сама справа не чекає на те, до чого мала б бути готова. */
export function canBefore(view: View, cardId: Id, id: Id): boolean {
  const { world, day } = view, card = world.cards[cardId]
  return active(card) && !card.at && !card.repeat && id !== cardId && (active(world.cards[id]) || world.goals[id]?.state === 'active' || world.goals[id]?.state === 'asleep')
    && !laterThan(world, id).has(cardId) && (dayOf(world, id, day) ?? '') >= day
}

/** «За три дні до»: строк іде за чужою датою. null: строку більше немає, він належав тій даті. */
export function setBefore(view: View, cardId: Id, before: Before | null): Change[] {
  if (!before) return view.world.cards[cardId]?.before ? [touch(view, cardId, { before: null, due: null })] : []
  if (!canBefore(view, cardId, before.id)) return []
  const b = { id: before.id, days: days(before.days) }
  return [touch(view, cardId, { before: b, due: dueFrom(view.world, b, view.day) })]
}

/** «Спершу first, тоді second». До події не чекають, а готуються: перша дістає строк за день до неї. */
export const canOrder = (view: View, first: Id, second: Id): boolean => (view.world.cards[second]?.at ? canBefore(view, first, second) : canTie(view, second, first))
export const order = (view: View, first: Id, second: Id): Change[] =>
  (view.world.cards[second]?.at ? setBefore(view, first, { id: second, days: 1 }) : tie(view, second, first))

export interface Opened {
  /** За ці вже можна братись. */
  now: Card[]
  /** Ці ще чекають: на іншу справу або доки мине пауза. */
  soon: { card: Card; day: Day | null; left: Id[] }[]
}
/** Що відкрило «зроблено» в цієї справи. Лише ланцюжки: про решту програма спитає сама. */
export function opened(view: View, cardId: Id): Opened {
  const { world, day } = view, out: Opened = { now: [], soon: [] }, parent = world.cards[cardId]?.parentId
  for (const c of [...waiting(world, cardId), ...(parent && world.cards[parent]?.state === 'split' ? waiting(world, parent) : [])]) {
    if (c.state !== 'waiting' || !chained(world, c)) continue
    if (ripe(world, c, day)) out.now.push(c)
    else { const a = anchorOf(world, c.when!, day, c); out.soon.push({ card: c, day: a.day, left: a.left }) }
  }
  return out
}
