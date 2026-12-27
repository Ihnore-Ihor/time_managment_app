import { eventDay, eventEnd } from './event.ts'
import { addDays } from './time.ts'
import { goalOf } from './world.ts'
import type { Before, Card, Day, Id, When, World } from './types.ts'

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

/** Усе, на що чекає справа, крім сказаного словами. */
export const linksOf = (w: When | null): Id[] => (w?.id ? [w.id, ...(w.also ?? []).filter(x => x !== w.id)] : [])
const active = (c: Card | undefined): c is Card => !!c && (c.state === 'open' || c.state === 'waiting' || c.state === 'sleeping')

/* ---------- хто за ким ---------- */

/** next: хто йде одразу після; wait: хто чекає саме на це; ready: хто готується до цього; far: усі, хто далі, порахувавши раз. */
interface Net { next: Map<Id, Id[]>; wait: Map<Id, Card[]>; ready: Map<Id, Card[]>; far: Map<Id, ReadonlySet<Id>> }
const nets = new WeakMap<World, Net>()
function netOf(world: World): Net {
  let net = nets.get(world)
  if (net) return net
  net = { next: new Map(), wait: new Map(), ready: new Map(), far: new Map() }
  const put = <V>(m: Map<Id, V[]>, k: Id, v: V) => { const old = m.get(k); if (old) old.push(v); else m.set(k, [v]) }
  for (const id in world.cards) {
    const c = world.cards[id]!
    if (c.parentId && c.state !== 'released' && world.cards[c.parentId]?.state === 'split') put(net.next, id, c.parentId)
    if (!active(c)) continue
    for (const x of linksOf(c.when)) { put(net.next, x, id); put(net.wait, x, c) }
    if (c.before) { put(net.next, id, c.before.id); put(net.ready, c.before.id, c) }
    // Ціль готова, коли готові її справи: вона теж іде після кожної з них.
    const goal = goalOf(world, c)
    if (goal) put(net.next, id, goal.id)
  }
  nets.set(world, net)
  return net
}

/** Усі справи й цілі, які йдуть після цієї, хоч би через кілька інших. Зв'язати її з кимось із них означало б замкнути коло. */
export function laterThan(world: World, id: Id): ReadonlySet<Id> {
  const net = netOf(world), known = net.far.get(id)
  if (known) return known
  const out = new Set<Id>(), todo = [...(net.next.get(id) ?? [])]
  while (todo.length) { const x = todo.pop()!; if (!out.has(x)) { out.add(x); todo.push(...(net.next.get(x) ?? [])) } }
  net.far.set(id, out)
  return out
}

/** Хто чекає саме на цю справу чи ціль. */
export const waiting = (world: World, id: Id): Card[] => netOf(world).wait.get(id) ?? []

/** Хто має бути готовий до цієї справи чи цілі: їхній строк рахується від її дати. */
export const readyFor = (world: World, id: Id): Card[] => netOf(world).ready.get(id) ?? []

/** Найближчий строк того, що стоїть за цією справою: її саму вже не відкладеш, навіть коли власного строку в неї немає. */
export function dueBehind(world: World, id: Id, seen: Set<Id> = new Set()): Day | null {
  let day: Day | null = null
  for (const c of waiting(world, id)) {
    if (seen.has(c.id)) continue
    seen.add(c.id)
    for (const d of [c.repeat ? null : c.due, dueBehind(world, c.id, seen)]) if (d && (!day || d < day)) day = d
  }
  return day
}

/* ---------- на що чекає ---------- */

export interface Anchor {
  /** Котра з кількох вирішує: остання, після якої відкриється. null: сказано словами. */
  id: Id | null
  /** Назва справи чи цілі або слова людини. Порожньо: просто чекає. */
  title: string
  /** Коли це станеться, якщо вже відомо. Разом із днями, які мають минути після. */
  day: Day | null
  /** Уже позаду. */
  over: boolean
  /** Справу, на яку чекали, відпустили (саму чи разом із ціллю) або її немає. */
  gone: boolean
  /** Які з них ще попереду. */
  left: Id[]
}

/** Перший крок, поставлений замість дати: коли його зроблено, треба спитати, що з'ясувалось. */
export const isStep = (c: Card): boolean => c.type === 'scout' && c.timebox
/**
 * Справи просто йдуть одна за одною: наступна відкривається мовчки. Так, коли людина сама їх зв'язала, і тоді, коли це
 * кроки однієї цілі: їхній порядок уже сказано. Поїздка після екзамену сюди не входить: там невідомий саме день.
 */
export function chained(world: World, card: Card): boolean {
  const w = card.when, links = linksOf(w)
  if (!w || !links.length || w.from) return false
  if (w.chain) return true
  const goal = goalOf(world, card)
  return goal?.kind === 'goal' && links.every(id => { const c = world.cards[id]; return !!c && !c.at && !isStep(c) && goalOf(world, c)?.id === goal.id })
}

/** strict: справа зі строком позаду лише тоді, коли її зроблено. Інакше строк є датою самої події: «екзамен до 28 січня». */
function oneOf(world: World, id: Id, today: Day, strict: boolean): Anchor {
  const card = world.cards[id], goal = card ? undefined : world.goals[id], out = (x: Partial<Anchor>): Anchor => ({ id, title: card?.title ?? goal?.title ?? '', day: null, over: false, gone: false, left: [], ...x })
  if (card?.state === 'split') {
    // Розпиляна справа сталась тоді, коли зроблено всі її частини. Відпущені частини більше нікого не тримають.
    const parts = partsOf(world, id), left = parts.filter(c => c.state !== 'done'), days = parts.map(c => oneOf(world, c.id, today, strict).day)
    const day = days.length && days.every(d => d !== null) ? days.sort().at(-1)! : null
    return out({ day, over: parts.length > 0 && !left.length || !strict && day !== null && day < today, gone: !parts.length })
  }
  if (card) {
    const day = card.doneDay ?? (card.at ? eventEnd(world, card.at) : card.due) ?? plannedDay(world, id, today)
    return out({ day, over: card.doneDay !== null || day !== null && day < today && (!strict || !!card.at), gone: card.state === 'released' || card.state !== 'done' && goalOf(world, card)?.state === 'released' })
  }
  return goal ? out({ day: goal.due, over: goal.state === 'done', gone: goal.state === 'released' }) : out({ gone: true })
}

/** На що чекає справа й чи відомо коли. Рахується щоразу: екзамен пересунули, і все, що на нього чекало, пересунулось само. */
export function anchorOf(world: World, w: When, today: Day, card?: Card): Anchor {
  if (!w.id) return { id: null, title: w.what ?? '', day: w.day, over: w.day !== null && w.day < today, gone: false, left: [] }
  const strict = w.chain || !!card && chained(world, card), gap = w.gap ?? 0
  const all = linksOf(w).map(id => oneOf(world, id, today, strict)), some = all.filter(a => !a.gone)
  if (!some.length) return { ...all[0]!, day: null, over: false, gone: true }
  const left = some.filter(a => !a.over), known = some.every(a => a.day !== null)
  // Вирішує остання з тих, що ще попереду; коли всі позаду, та, що скінчилась останньою.
  const last = (left.length ? left : some).reduce((a, b) => (a.day === null ? a : b.day === null || b.day > a.day ? b : a))
  const end = known ? some.map(a => a.day!).sort().at(-1)! : null, day = end && gap ? addDays(end, gap) : end
  return { ...last, day, over: !left.length && (!gap || day === null || day <= today), left: left.map(a => a.id!) }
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

/**
 * Чекає по колу: сама стоїть попереду того, на що чекає. Екран такого не дозволяє, але два пристрої без мережі можуть
 * зв'язати справи назустріч одна одній. Таке чекання не скінчилось би ніколи, тож воно нікого не тримає.
 */
export const circled = (world: World, card: Card): boolean => linksOf(card.when).some(id => laterThan(world, card.id).has(id))

/** Те, на що чекали, позаду (або його вже не буде), і приблизний час настав. */
export function ripe(world: World, card: Card, day: Day): boolean {
  const w = card.when
  if (!w || !waits(w) || w.from !== null && w.from > day) return false
  const a = anchorOf(world, w, day, card)
  if (a.over || a.gone) return true
  return a.left.length > 0 && a.left.every(id => laterThan(world, card.id).has(id))
}

/** Коли для справи з ланцюжка настала черга, мить. 0: ще не настала, або вона чекала не на «зроблено». */
export function openedAt(world: World, card: Card, day: Day): number {
  if (card.state !== 'waiting' || !card.when || !chained(world, card) || !ripe(world, card, day)) return 0
  return Math.max(0, ...linksOf(card.when).map(id => world.cards[id]?.doneAt ?? 0))
}

/**
 * Те, на що чекають, само відкладено без дати: спить його ціль або його поклали в «колись». Чекати на нього можна довго,
 * тож людина має про це знати.
 */
export function dozing(world: World, id: Id): boolean {
  const c = world.cards[id]
  if (!c) return world.goals[id]?.state === 'asleep'
  return active(c) && !c.at && !c.bell && !c.due && (goalOf(world, c)?.state === 'asleep' || c.state === 'sleeping' && !c.until && !c.when)
}

/* ---------- строк, що йде за подією ---------- */

/** День, до якого готуються: подія, її строк або строк цілі. Чужий строк теж може йти за чиєюсь датою. */
function dayFor(world: World, id: Id, today: Day, deep = 0): Day | null {
  const c = world.cards[id]
  if (!c) { const g = world.goals[id]; return g && g.state !== 'released' ? g.due : null }
  if (c.state === 'released' || deep > 9) return null
  if (c.state === 'split') return partsOf(world, id).map(p => dayFor(world, p.id, today, deep + 1)).filter(d => d !== null).sort()[0] ?? null
  return c.at ? eventDay(world, c.at) : active(c) && c.before && !c.repeat ? dueFrom(world, c.before, today, deep + 1) : c.due
}
/** Дата, від якої можна відрахувати дні назад. null: дати ще немає. */
export const dayOf = (world: World, id: Id, today: Day): Day | null => dayFor(world, id, today)
/** За скільки-то днів до події, а як цей день уже минув, то сам день події: встигнути ще можна. */
export function dueFrom(world: World, b: Before, today: Day, deep = 0): Day | null {
  const day = dayFor(world, b.id, today, deep), due = day && addDays(day, -b.days)
  return due && due < today && day! >= today ? day : due
}
/** Світ, у якому строки, що йдуть за чужими датами, вже пораховано. Коли таких немає, той самий. */
export function tied(world: World, today: Day): World {
  let cards: World['cards'] | null = null
  for (const id in world.cards) {
    const c = world.cards[id]!
    if (!c.before || !active(c) || c.at || c.repeat) continue
    const due = dueFrom(world, c.before, today)
    if (due !== c.due) (cards ??= { ...world.cards })[id] = { ...c, due }
  }
  return cards ? { ...world, cards } : world
}

/** Точний день уже є (або був: про минулий питає огляд тижня), тож приблизне нічого не означає, доки його не знімуть. */
export const dated = (card: Card): boolean => card.due !== null || card.at !== null

/** Людина бере справу зараз: чекати вже нема чого, а приблизний час лишається. */
export function freed(w: When | null): When | null {
  if (!w || !waits(w)) return w
  return w.from ? newWhen({ from: w.from, to: w.to, ask: w.to }) : null
}
/**
 * Що змінити в справі, яку беруть у роботу чи кладуть на день. Наступна в ланцюжку, до якої дійшла черга, зв'язку не
 * губить: якщо «зроблено» в попередньої скасують, вона знов чекатиме.
 */
export const taken = (world: World, card: Card, day: Day): Partial<Card> =>
  (card.state === 'open' || card.state === 'waiting' && chained(world, card) && ripe(world, card, day) ? {} : { state: 'open', until: null, when: freed(card.when) })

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
