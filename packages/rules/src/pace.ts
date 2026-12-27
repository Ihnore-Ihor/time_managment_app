import { capacityOf, kindOf } from './capacity.ts'
import { addDays, daysBetween, weekday } from './time.ts'
import { forecastOf, leftOf, spentOn, type View } from './view.ts'
import type { Card, Change, Day, Id, Left, Min, Pace } from './types.ts'

/**
 * «Потроху»: як справа розходиться по днях. Нічого не зберігає: частку на день щоразу рахує наново з того, що лишилось.
 * Тому пропущений день не робить завтрашній подвійним, а межа дня діє як завжди. Звідки числа: research/spans.md.
 */

/** Дрібніше за це в день братися не варто: більше піде на те, щоб згадати, де зупинились. */
export const PIECE = 15
/** Такої частки днів при діленні не рахуємо: перші дні трохи більші за останні, і пропуск не робить завтрашній важким. */
const SPARE = 0.15
/** Далі цього розкладати марно. */
const FAR = 120

/** Чи береться ця справа такого дня: названі людиною дні тижня, а без них будь-який робочий. */
export function isPaceDay(view: View, pace: Pace, day: Day): boolean {
  const kind = kindOf(view, day)
  return pace.days ? kind !== 'off' && pace.days.includes(weekday(day)) : kind === 'work'
}

/** Доки справа спить, її днів ще немає: «готуватися з 20-го» не означає готуватися відсьогодні. */
const wakes = (card: Card, from: Day): Day => (card.state === 'sleeping' && card.until && card.until > from ? card.until : from)

/** Дні, що лишились до строку. Сам день строку рахується лише тоді, коли він уже настав: здають зазвичай зранку. */
export function paceDays(view: View, card: Card, from: Day = view.day): Day[] {
  if (!card.pace || !card.due) return []
  from = wakes(card, from)
  if (card.due <= from) return [from]
  const out: Day[] = []
  for (let d = from; d < card.due && daysBetween(from, d) < FAR; d = addDays(d, 1)) if (isPaceDay(view, card.pace, d)) out.push(d)
  return out
}

/** Скільки всього, не відомо, відомо лише, скільки на день. */
export const isOpen = (card: Card): boolean => !!card.pace?.min && !card.estimateMin && !card.left && !card.at
/** Без кінця: ні строку, ні обсягу. Такої справи не закривають, її роблять. */
export const isEndless = (card: Card): boolean => isOpen(card) && !card.due

/** Скільки ще піде на справу, про яку відомо лише «стільки-то на день». */
export function openLeft(view: View, card: Card): Min {
  const min = card.pace!.min!, today = Math.max(0, min - spentOn(view, card.id, view.day))
  if (!card.due) return today
  return paceDays(view, card).reduce((t, d) => t + (d === view.day ? today : min), 0)
}

const up = (min: Min): Min => (min <= 120 ? Math.ceil(min / 5 - 1e-9) * 5 : Math.ceil(min / 15 - 1e-9) * 15)

/** Порівну на стільки днів, із запасом. Останній залишок, дрібніший за чверть години, не лишаємо на окремий день. */
function share(left: Min, days: number, min: Min | null): Min {
  const each = min ?? up(left / Math.max(1, days * (1 - SPARE)))
  const piece = Math.max(Math.min(PIECE, left), each)
  return left - piece < PIECE ? left : piece
}

/** Скільки цієї справи припадає на день. 0: того дня нічого. Цілу справу, що вже вміщається в один раз, віддає цілою. */
export function portionOf(view: View, card: Card, day: Day = view.day): Min {
  if (!card.pace) return 0
  const due = card.due && card.due <= addDays(day, 1) // завтра здавати: дні тижня вже ні до чого
  if (!due && !isPaceDay(view, card.pace, day)) return 0
  if (isOpen(card)) return card.pace.min!
  // Зроблене сьогодні вже входить у сьогоднішню частку: інакше вона танула б просто під час роботи.
  let left = leftOf(view, card) + spentOn(view, card.id, day)
  for (const p of view.byCard.get(card.id) ?? []) {
    if (p.offAt === null && p.portionMin !== null && p.day >= view.day && p.day < day) left -= Math.max(0, p.portionMin - spentOn(view, card.id, p.day))
  }
  if (left <= 0) return 0
  const min = share(left, paceDays(view, card, day).length, card.pace.min)
  return Math.min(min, Math.max(PIECE, capacityOf(view, day).min))
}

/** Як покласти справу на день: шматком чи цілою (null). Для справи без «потроху» завжди цілою. */
export function sizeOn(view: View, card: Card, day: Day = view.day): Min | null {
  const min = portionOf(view, card, day)
  if (!min) return card.pace && isOpen(card) ? card.pace.min : null
  return !isOpen(card) && min >= leftOf(view, card) + spentOn(view, card.id, day) ? null : min
}

/** Сьогоднішню частку вже зроблено. */
export const metToday = (view: View, card: Card, day: Day = view.day): boolean => {
  const worked = spentOn(view, card.id, day), p = (view.byCard.get(card.id) ?? []).find(x => x.day === day && x.offAt === null)
  return worked > 0 && worked >= (p?.portionMin ?? portionOf(view, card, day)) - 1
}

export interface PaceState {
  /** Дні попереду й скільки на кожен, від сьогодні. 0: до цього дня вже все. */
  days: { day: Day; min: Min }[]
  leftMin: Min
  /** На стільки не вистачає днів, якщо робити стільки, скільки сказано. 0: устигає. */
  shortMin: Min
  /** Скільки треба на день, щоб устигнути. null: строку немає. */
  needMin: Min | null
}

/** Як справа ляже на дні, якщо все піде за планом. Показати, а не записати: завтра план порахується знову. */
export function paceState(view: View, card: Card, max = 21): PaceState | null {
  if (!card.pace) return null
  const pace = card.pace, done = metToday(view, card), open = isOpen(card)
  let left = done && open && !card.due ? pace.min! : leftOf(view, card)
  const leftMin = left, out: PaceState['days'] = []
  const all = card.due ? paceDays(view, card) : []
  if (!card.due) for (let i = 0; i < FAR && all.length < max; i++) { const d = addDays(wakes(card, view.day), i); if (isPaceDay(view, pace, d)) all.push(d) }
  const list = done ? all.filter(d => d !== view.day) : all
  const now = done ? 0 : spentOn(view, card.id, view.day)
  for (const [i, day] of list.entries()) {
    const cap = Math.max(PIECE, capacityOf(view, day).min)
    const min = open ? pace.min! - (day === view.day ? now : 0) : left <= 0 ? 0 : Math.min(left, cap, Math.max(0, share(left + (i ? 0 : now), list.length - i, pace.min) - (i ? 0 : now)))
    if (!open) left -= min
    out.push({ day, min })
  }
  const shortMin = open || !card.due ? 0 : Math.max(0, left)
  return { days: out.slice(0, max), leftMin, shortMin: shortMin < 10 ? 0 : shortMin, needMin: card.due && !open && list.length ? up(leftMin / list.length) : null }
}

const touch = (view: View, id: Id, set: Partial<Card>): Change => ({ table: 'cards', id, set: { touchedAt: view.now.at, touchedDay: view.day, ...set } })

/** З чого почати, коли людина каже лише «потроху»: ділити порівну можна те, що вже оцінено й має строк. */
export const firstPace = (card: Card): Pace => ({ min: card.due && (card.estimateMin || card.left) ? null : card.due || card.estimateMin ? 60 : 30, days: null })

/**
 * Робити потроху або, з null, знову як звичайну. Уже покладене цілою на дні попереду стає шматком: справа на тиждень
 * не має займати цілий сьогоднішній день.
 */
export function setPace(view: View, cardId: Id, pace: Pace | null): Change[] {
  const card = view.world.cards[cardId]
  if (!card || card.at) return []
  const next = pace && { min: pace.min && Math.max(5, Math.round(pace.min / 5) * 5), days: pace.days?.length ? [...new Set(pace.days)].sort((a, b) => a - b) : null }
  if (next && !next.min && !card.due) next.min = 30 // порівну можна ділити лише до чогось
  const out: Change[] = [touch(view, cardId, { pace: next })]
  const now = { ...card, pace: next }
  for (const p of view.byCard.get(cardId) ?? []) {
    if (p.offAt !== null || p.day < view.day || !next) continue
    out.push({ table: 'placements', id: p.id, set: { portionMin: sizeOn(view, now, p.day) } })
  }
  return out
}

/* ---------- скільки ще лишилось ---------- */

/** almost: майже все зроблено; half: десь половина; begun: лише почато. */
export type Rest = 'almost' | 'half' | 'begun'
const TIMES: Record<Rest, number> = { almost: 0.25, half: 1, begun: 3 }

/** «Скільки ще?» Частка перекладається у хвилини справжнім темпом: половина за дві години означає ще дві. */
export function tellLeft(view: View, cardId: Id, say: Rest | Min | null): Change[] {
  const card = view.world.cards[cardId], spent = Math.round(view.spent.get(cardId) ?? 0)
  if (!card) return []
  const left: Left | null = say === null ? null : typeof say === 'number' ? { min: Math.max(5, Math.round(say)), spent, by: 'min' }
    : { min: Math.max(PIECE, Math.round(spent * TIMES[say] / 5) * 5), spent, by: 'share' }
  return [touch(view, cardId, { left })]
}

/** Чи час спитати, скільки ще: міра майже вийшла, а кінця не видно. Кажуть про це один раз на кожну міру. */
export function askLeft(view: View, card: Card): boolean {
  if (card.state === 'done' || card.at || card.timebox || isOpen(card)) return false
  const spent = view.spent.get(card.id) ?? 0, from = card.left?.spent ?? 0, total = forecastOf(view, card).min
  return spent - from >= PIECE && (total > 30 || spent >= total) && spent - from >= 0.8 * (total - from)
}
