import { eventEnd } from './event.ts'
import { addDays } from './time.ts'
import { goalOf } from './world.ts'
import type { Card, Day, Id, When, World } from './types.ts'

/**
 * Що вже відомо про справу, у якої дня ще немає. Лише читання: як із цього поводитись, вирішує hazy.ts.
 * Нічого звідси не є строком. Приблизний час, що минув, не робить справу простроченою.
 */

export const newWhen = (set: Partial<When> = {}): When =>
  ({ from: null, to: null, id: null, what: null, day: null, ask: null, times: 0, told: null, not: [], ...set })

/** wait: чекає на щось; span: приблизний час; soon: важливо, а дня немає. */
export type WhenKind = 'wait' | 'span' | 'soon'
export const waits = (w: When): boolean => w.id !== null || w.what !== null
export const whenKind = (w: When): WhenKind => (waits(w) ? 'wait' : w.from ? 'span' : 'soon')

export interface Anchor {
  /** Назва справи чи цілі або слова людини. Порожньо: просто чекає. */
  title: string
  /** Коли це станеться, якщо вже відомо. */
  day: Day | null
  /** Уже позаду. */
  over: boolean
  /** Справу, на яку чекали, відпустили (саму чи разом із ціллю) або її немає. */
  gone: boolean
}

/** На що чекає справа й чи відомо коли. Рахується щоразу: екзамен пересунули, і все, що на нього чекало, пересунулось само. */
export function anchorOf(world: World, w: When, today: Day): Anchor {
  const card = w.id ? world.cards[w.id] : undefined
  const goal = w.id && !card ? world.goals[w.id] : undefined
  if (!w.id) return { title: w.what ?? '', day: w.day, over: w.day !== null && w.day < today, gone: false }
  if (card?.state === 'split') {
    // Розпиляна справа сталась тоді, коли зроблено всі її частини. Відпущені частини більше нікого не тримають.
    const parts = partsOf(world, card.id), left = parts.filter(c => c.state !== 'done'), days = parts.map(c => anchorOf(world, newWhen({ id: c.id }), today).day)
    const day = days.length && days.every(d => d !== null) ? days.sort().at(-1)! : null
    return { title: card.title, day, over: parts.length > 0 && !left.length || day !== null && day < today, gone: !parts.length }
  }
  if (card) {
    const day = card.doneDay ?? (card.at ? eventEnd(world, card.at) : card.due) ?? plannedDay(world, card.id, today)
    return { title: card.title, day, over: card.doneDay !== null || day !== null && day < today, gone: card.state === 'released' || card.state !== 'done' && goalOf(world, card)?.state === 'released' }
  }
  if (goal) return { title: goal.title, day: goal.due, over: goal.state === 'done', gone: goal.state === 'released' }
  return { title: w.what ?? '', day: null, over: false, gone: true }
}

/** Частини розпиляної справи, які ще щось значать. Розпиляна частина відповідає своїми частинами. */
const partsOf = (world: World, id: Id, deep = 0): Card[] => Object.values(world.cards).filter(c => c.parentId === id && c.state !== 'released')
  .flatMap(c => (c.state === 'split' && deep < 9 ? partsOf(world, c.id, deep + 1) : [c]))

/** Останній день, на якому справа стоїть цілою. План теж є датою, доки його не зняли. */
function plannedDay(world: World, id: Id, today: Day): Day | null {
  let day: Day | null = null
  for (const pid in world.placements) {
    const p = world.placements[pid]!
    if (p.cardId === id && p.offAt === null && p.portionMin === null && p.day >= today && (!day || p.day > day)) day = p.day
  }
  return day
}

/** Те, на що чекали, позаду (або його вже не буде), і приблизний час настав. */
export function ripe(world: World, card: Card, day: Day): boolean {
  const w = card.when
  if (!w || !waits(w)) return false
  const a = anchorOf(world, w, day)
  return (a.over || a.gone) && (w.from === null || w.from <= day)
}

/** Точний день уже є (або був: про минулий питає огляд тижня), тож приблизне нічого не означає, доки його не знімуть. */
export const dated = (card: Card): boolean => card.due !== null || card.at !== null

/** Людина бере справу зараз: чекати вже нема чого, а приблизний час лишається. */
export function freed(w: When | null): When | null {
  if (!w || !waits(w)) return w
  return w.from ? newWhen({ from: w.from, to: w.to, ask: w.to }) : null
}

/** Хто чекає саме на цю справу чи ціль. */
export const waiting = (world: World, id: Id): Card[] =>
  Object.values(world.cards).filter(c => c.when?.id === id && c.state !== 'done' && c.state !== 'released' && c.state !== 'split')

/* ---------- приблизний час ---------- */

const ymd = (y: number, m: number, d: number): Day => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10)
const parts = (day: Day) => ({ y: Number(day.slice(0, 4)), m: Number(day.slice(5, 7)) - 1 })
export interface Span { from: Day; to: Day }

/** Цілий місяць: 0 цей, 1 наступний. */
export function monthSpan(day: Day, ahead: number): Span {
  const { y, m } = parts(day)
  return { from: ymd(y, m + ahead, 1), to: ymd(y, m + ahead + 1, 0) }
}
/** Найближчий місяць із таким номером (0 січень … 11 грудень): цей, якщо він ще триває. */
export const nextMonth = (day: Day, month: number): Span => monthSpan(day, (month - parts(day).m + 12) % 12)
/** Пора року: 0 зима … 3 осінь. Та, що триває, або найближча. ahead: пропустити ту, що триває. */
export function seasonSpan(day: Day, season: number, ahead = false): Span {
  const { y, m } = parts(day), now = Math.floor(((m + 1) % 12) / 3)
  const start = m - ((m + 1) % 3) + (((season - now + 4) % 4) || (ahead ? 4 : 0)) * 3
  return { from: ymd(y, start, 1), to: ymd(y, start + 3, 0) }
}
export const seasonOf = (day: Day): number => Math.floor(((parts(day).m + 1) % 12) / 3)
export const isMonth = (s: Span): boolean => s.from.slice(0, 7) === s.to.slice(0, 7) && s.from.endsWith('-01') && addDays(s.to, 1).endsWith('-01')
export const isSeason = (s: Span): boolean => { const o = seasonSpan(s.from, seasonOf(s.from)); return o.from === s.from && o.to === s.to }
