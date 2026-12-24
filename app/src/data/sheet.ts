/** Аркуш дня як числа: порядок справ і місце кожної. Без React, щоб перевіряти тестами. */
import { dayState, placementId, type Card, type Day, type DayState, type Id, type Min, type OnDay, type View } from '@app/rules'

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

export interface Box { id: Id; y: number; h: number; /** null: на всю ширину; 0 чи 1: ліва або права половина. */ half: 0 | 1 | null; from: Min; to: Min }
export interface Layout {
  boxes: Box[]
  /** Де межа дня, у пікселях. */
  capY: number
  capMin: Min
  /** Де закінчуються справи. */
  endY: number
  endMin: Min
  height: number
  /** Ланки метра: година за годиною. folded: сьогодні цієї години немає. */
  links: { n: number; y: number; h: number; folded: boolean; home?: boolean }[]
}

export const HALF_MAX = 15

/**
 * Висота картки дорівнює її часу, але палець мусить у неї влучити. Тож короткі розтягують аркуш,
 * і метр разом із рискою межі розтягується так само: видиме завжди збігається з полічиним.
 */
export function layoutDay(rows: readonly { cardId: Id; costMin: Min }[], o: { cap: Min; full: Min; ppm: number; min: number; evening: number; /** Скільки окремого місця вже зайняв побут: метр довшає на окрему ланку. */ home?: Min }): Layout {
  const boxes: Box[] = []
  const marks: [Min, number][] = [[0, 0]]
  let m = 0, y = 0
  const step = (cost: Min) => { m += cost; y += Math.max(o.min, cost * o.ppm); marks.push([m, y]) }
  for (let i = 0; i < rows.length; i++) {
    const a = rows[i]!, b = rows[i + 1]
    const from = m, top = y
    if (a.costMin <= HALF_MAX && b && b.costMin <= HALF_MAX) {
      step(a.costMin + b.costMin)
      boxes.push({ id: a.cardId, y: top, h: y - top, half: 0, from, to: from + a.costMin }, { id: b.cardId, y: top, h: y - top, half: 1, from: from + a.costMin, to: m })
      i++
    } else {
      step(a.costMin)
      boxes.push({ id: a.cardId, y: top, h: y - top, half: a.costMin <= HALF_MAX ? 0 : null, from, to: m })
    }
  }
  const at = (min: Min): number => {
    for (let i = 1; i < marks.length; i++) {
      const [m0, y0] = marks[i - 1]!, [m1, y1] = marks[i]!
      if (min <= m1) return m1 === m0 ? y1 : y0 + ((min - m0) / (m1 - m0)) * (y1 - y0)
    }
    return y + (min - m) * o.ppm
  }
  const home = o.home ?? 0, end = o.cap + home, capY = Math.round(at(end))
  const links: Layout['links'] = []
  const link = (n: number, from: Min, to: Min, more: { folded?: boolean; home?: boolean } = {}) => {
    const a = Math.round(at(from)), b = Math.round(at(to))
    links.push({ n, y: a, h: b - a, folded: false, ...more })
  }
  const top = Math.max(o.full, o.cap)
  for (let n = 0; n * 60 < top; n++) {
    const from = n * 60, to = Math.min(top, from + 60), folded = from >= o.cap - 1
    if (folded && home && !links.some(l => l.home)) link(0, o.cap, end, { home: true })
    // Ланка, яку сьогодні складено частково, ділиться на дві: видно, скільки саме забрано.
    if (!folded && to > o.cap + 1) { link(n + 1, from, o.cap); if (home) link(0, o.cap, end, { home: true }); link(0, end, to + home, { folded: true }) }
    else link(n + 1, from + (folded ? home : 0), to + (folded ? home : 0), { folded })
  }
  if (home && !links.some(l => l.home)) link(0, o.cap, end, { home: true })
  return { boxes: boxes.map(b => ({ ...b, y: Math.round(b.y), h: Math.round(b.h) })), capY, capMin: end, endY: Math.round(y), endMin: m, links, height: Math.round(Math.max(capY + o.evening, y + 12)) }
}

/** Між якими справами ляже нова, якщо відпустити її на висоті y. */
export function indexAt(layout: Layout, y: number, x: number, without?: Id): number {
  const list = layout.boxes.filter(b => b.id !== without)
  let i = 0
  for (const b of list) {
    const past = b.half === null || y < b.y || y > b.y + b.h ? y > b.y + b.h / 2 : x > (b.half === 0 ? 0.25 : 0.75)
    if (!past) return i
    i++
  }
  return i
}

export type { Day }
