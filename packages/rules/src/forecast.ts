import { limitsOf, type Limits } from './limits.ts'
import { daysBetween, today } from './time.ts'
import type { Card, Day, Min, Now, Rough, WorkType, World } from './types.ts'

/** Середина проміжку: у скільки разів вона більша за низ, у стільки менша за верх. Справи затягуються в рази, а не на хвилини. */
export const midOf = (r: Rough): Min => roundMin(Math.sqrt(r.from * r.to))
/** Проміжок, якщо він досі чинний. Рівно відміряний час проміжку не має. */
export function roughOf(card: Card): Rough | null {
  const r = card.estimateRange
  return r && !card.timebox && midOf(r) === card.estimateMin ? r : null
}
/** Нова оцінка: число, проміжок або «не знаю». Сказане раніше про залишок вона заступає. */
export function estimated(x: Min | Rough | null): Pick<Card, 'estimateMin' | 'estimateRange' | 'estimateGuessed' | 'left'> {
  const r = x === null || typeof x === 'number' || x.from === x.to ? null : { from: Math.min(x.from, x.to), to: Math.max(x.from, x.to) }
  return { estimateMin: r ? midOf(r) : x === null || typeof x === 'number' ? x : x.from, estimateRange: r, estimateGuessed: false, left: null }
}
/**
 * Розкид, який людина назвала сама. Її проміжок ловить правду приблизно в половині випадків, а не майже завжди:
 * навіть «на 90 % певні» проміжки збуваються в 60–70 % (research/rough.md). Удвічі ширший верх дає рівно звичайний розкид.
 */
const spreadIn = (r: Rough): number => Math.log(r.to / r.from) / (2 * 0.674)

/** Одна закрита картка: у скільки разів (логарифм) вийшло довше за оцінку. */
interface Point { x: number; w: number; type: WorkType | null }

/** Усе, що треба знати про минуле. Рахується один раз, далі прогноз кожної картки миттєвий. */
export interface History {
  /** Поправка (логарифм) загальна та за типами. */
  all: number
  byType: Partial<Record<WorkType, number>>
  /** Поправка для дрібного: окрема, бо дрібне рідко занижують. */
  small: number
  /** Розкид навколо поправки, логарифм. */
  spread: number
  spreadByType: Partial<Record<WorkType, number>>
  /** Типова тривалість картки без оцінки, хв. */
  blind: Min
  /** Скільки закритих карток враховано. */
  known: number
  limits: Limits
}

export interface Forecast {
  min: Min
  /** Половина схожих справ потрапляє між low і high. */
  low: Min
  high: Min
  /**
   * blind: людина не оцінила; box: межа часу; guess: оцінку поділила програма; left: людина вже почала й сказала, скільки лишилось;
   * pace: відомо лише, скільки на день.
   */
  basis: 'estimate' | 'guess' | 'blind' | 'box' | 'left' | 'pace'
  /** Історії ще замало: казати «я ще тебе не знаю». */
  unsure: boolean
}

function median(points: { x: number; w: number }[]): number {
  const s = [...points].sort((a, b) => a.x - b.x)
  const half = s.reduce((t, p) => t + p.w, 0) / 2
  let acc = 0
  for (let i = 0; i < s.length; i++) {
    acc += s[i]!.w
    if (acc > half + 1e-9) return s[i]!.x
    if (Math.abs(acc - half) <= 1e-9) return (s[i]!.x + (s[i + 1] ?? s[i]!).x) / 2
  }
  return 0
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const sum = (points: { w: number }[]) => points.reduce((t, p) => t + p.w, 0)

/** Стягування: мало карток, отже, більше віри попередньому знанню. */
const pull = (points: Point[], prior: number, strength: number): number => {
  const w = sum(points)
  return w === 0 ? prior : (w * median(points) + strength * prior) / (w + strength)
}

/** 0,741 × відстань між чвертями дорівнює стандартному відхиленню для дзвоноподібного розподілу. */
function spreadOf(points: Point[], center: number, prior: number, strength: number): number {
  const w = sum(points)
  if (w === 0) return prior
  const dev = median(points.map(p => ({ x: Math.abs(p.x - center), w: p.w }))) * 1.483
  return Math.sqrt((w * dev * dev + strength * prior * prior) / (w + strength))
}

export function historyOf(world: World, now: Now): History {
  const L = limitsOf(world)
  const day = today(world, now)
  const done: Card[] = []
  for (const id in world.cards) {
    const c = world.cards[id]!
    if (c.state === 'done' && c.actualMin && c.actualMin > 0 && !c.excluded && c.doneDay
      && daysBetween(c.doneDay, day) <= L.historyDays && c.doneAt! <= now.at) done.push(c)
  }
  done.sort((a, b) => b.doneAt! - a.doneAt!)

  const points: Point[] = []
  const little: Point[] = []
  const blind: { x: number; w: number }[] = []
  for (const c of done) {
    if (c.timebox || c.at) continue // межа часу й тривалість чужої події не є оцінкою
    if (c.pace && !c.estimateMin) continue // «по годині щодня», скільки вийшло разом, не каже нічого про справу на один раз
    const rough = roughOf(c), w = weightOf(c, L) * (rough ? Math.min(1, (L.spreadStart / spreadIn(rough)) ** 2) : 1) // що ширший проміжок, то менше він каже про око людини
    if (c.estimateMin) {
      (c.estimateMin <= L.smallMin ? little : points).push({
        x: clamp(Math.log(c.actualMin! / c.estimateMin), Math.log(L.kMin), Math.log(L.kMax)),
        w: c.estimateGuessed ? w / 2 : w, type: c.type,
      })
    } else blind.push({ x: Math.log(c.actualMin!), w })
  }
  const recent = points.slice(0, L.historyCards)
  const start = Math.log(L.kStart)
  const all = pull(recent, start, L.kPrior)
  const spread = spreadOf(recent, all, L.spreadStart, L.kPrior)
  const byType: History['byType'] = {}
  const spreadByType: History['spreadByType'] = {}
  for (const type of new Set(points.map(p => p.type))) {
    if (!type) continue
    const own = points.filter(p => p.type === type).slice(0, L.historyCards)
    byType[type] = pull(own, all, L.kPrior)
    spreadByType[type] = spreadOf(own, byType[type]!, spread, L.kPrior)
  }
  const b = blind.slice(0, L.historyCards)
  const bw = sum(b)
  return {
    all, byType, spread, spreadByType, small: pull(little.slice(0, L.historyCards), 0, L.kPrior), known: points.length + little.length, limits: L,
    blind: Math.exp((bw * (bw ? median(b) : 0) + L.kPrior * Math.log(L.blindMin)) / (bw + L.kPrior)),
  }
}

function weightOf(c: Card, L: Limits): number {
  switch (c.actualFrom) {
    case 'said': return c.shownMin !== null && c.actualMin === c.shownMin ? L.wAbout : L.wSaid
    case 'fixed': return L.wFixed
    default:
      // Таймер ішов менше чверті оцінки: мабуть, увімкнули пізно. Вірити слабко.
      return c.actualFrom === 'timer' && c.estimateMin && c.actualMin! < c.estimateMin / 4 ? L.wAbout : 1
  }
}

/** До 5 хв, якщо менше години; до 15, якщо більше. Точніше число бреше про свою точність. */
export function roundMin(min: Min): Min {
  if (min <= 0) return 0
  return min < 60 ? Math.max(5, Math.round(min / 5) * 5) : Math.round(min / 15) * 15
}

/** Наскільки можна помилитись. «Не знаю, скільки це» чесно означає більший запас, а не вигадану оцінку. */
const spreadFor = (card: Card, h: History): number => {
  const s = (card.type && h.spreadByType[card.type]) ?? h.spread
  const rough = roughOf(card) // широкий проміжок наближається до «не знаю», але далі за нього не йде
  return rough ? Math.max(s, Math.min(spreadIn(rough), h.limits.blindSpread)) : card.estimateMin ? s : Math.max(s, h.limits.blindSpread)
}

/** Прогноз усієї картки, без урахування вже зробленого. */
export function forecast(card: Card, h: History): Forecast {
  const unsure = h.known < h.limits.knowsAfter
  if ((card.timebox || card.at) && card.estimateMin) { // подія триває стільки, скільки триває: запас тут ні до чого
    return { min: card.estimateMin, low: card.estimateMin, high: card.estimateMin, basis: 'box', unsure: false }
  }
  const s = spreadFor(card, h)
  if (card.left) { // зроблене відоме точно, непевне лише те, що попереду
    const { min, spent, by } = card.left, usual = min <= h.limits.smallMin ? h.small : (card.type && h.byType[card.type]) ?? h.all
    const rest = min * (by === 'min' ? Math.exp(clamp(usual, Math.log(h.limits.kMin), Math.log(h.limits.kMax))) : 1)
    const near = Math.min(s, h.spread) // хто вже почав, знає про справу більше, ніж той, хто не бравсь
    const sum = (x: Min) => Math.round((spent + x) / 5) * 5 // сказані двадцять хвилин після двох годин роботи так і лишаються двадцятьма
    return { min: sum(by === 'min' ? roundMin(rest) : rest), low: sum(roundMin(rest * Math.exp(-0.674 * near))), high: sum(roundMin(rest * Math.exp(0.674 * near))), basis: 'left', unsure }
  }
  const blind = !card.estimateMin
  const base = card.estimateMin || h.blind
  const k = blind ? 0 : base <= h.limits.smallMin ? h.small : (card.type && h.byType[card.type]) ?? h.all
  const mid = clamp(k, Math.log(h.limits.kMin), Math.log(h.limits.kMax))
  return {
    min: roundMin(base * Math.exp(mid)),
    low: roundMin(base * Math.exp(mid - 0.674 * s)),
    high: roundMin(base * Math.exp(mid + 0.674 * s)),
    basis: blind ? 'blind' : card.estimateGuessed ? 'guess' : 'estimate',
    unsure,
  }
}

/** Схожі закриті картки: приклад замість голого числа. Спершу той самий тип і спільні слова. */
export function similar(world: World, card: Card, limit = 3): Card[] {
  const words = stems(card.title)
  const scored: { c: Card; s: number }[] = []
  for (const id in world.cards) {
    const c = world.cards[id]!
    if (c.id === card.id || c.state !== 'done' || !c.actualMin || !c.estimateMin || c.excluded || c.timebox || c.at) continue
    let s = 0
    for (const w of stems(c.title)) if (words.has(w)) s += 2
    if (s === 0) continue // самий лише тип не робить справи схожими
    if (card.type && c.type === card.type) s += 1
    scored.push({ c, s })
  }
  return scored.sort((a, b) => b.s - a.s || b.c.doneAt! - a.c.doneAt!).slice(0, limit).map(x => x.c)
}

/** Початок слова без останньої літери, 4–5 літер: досить, щоб відмінки не заважали. */
function stems(title: string): Set<string> {
  return new Set((title.toLowerCase().match(/[\p{L}\d]{4,}/gu) ?? []).map(w => w.slice(0, Math.min(5, Math.max(4, w.length - 1)))))
}

/**
 * Скільки разом займуть кілька справ. Сума серединних прогнозів завжди замала:
 * затягування довші за випередження. likely є середнім, safe збувається приблизно у 85 % випадків.
 */
export function sumForecast(cards: { card: Card; leftMin: Min }[], h: History): { likely: Min; safe: Min } {
  let mean = 0
  let vari = 0
  for (const { card, leftMin } of cards) {
    if (card.timebox || card.at) { mean += leftMin; continue }
    const s = spreadFor(card, h)
    const m = leftMin * Math.exp((s * s) / 2)
    mean += m
    vari += m * m * (Math.exp(s * s) - 1)
  }
  return { likely: roundMin(mean), safe: roundMin(mean + 1.04 * Math.sqrt(vari)) }
}

export type { Day }
