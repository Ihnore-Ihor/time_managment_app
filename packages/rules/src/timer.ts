import { capacityOf, countedOn, homeOn } from './capacity.ts'
import { borrowDays, canFire, laterDay, place, placementId, type Option } from './day.ts'
import { eventDay } from './event.ts'
import { roundMin } from './forecast.ts'
import { addDays, daysBetween } from './time.ts'
import { freed, newWhen, waits } from './when.ts'
import { dayRec, goalOf, isHome, isLive, newCard, repeatRoot } from './world.ts'
import {
  forecastOf, isForgotten, leftOf, liveCards, running, sessionMin, spentOn, type View,
} from './view.ts'
import type { ActualFrom, Card, Change, Day, Id, Min, Ms, NewId, Session, StuckWhy } from './types.ts'

const touch = (view: View, id: Id, set: Partial<Card>): Change =>
  ({ table: 'cards', id, set: { touchedAt: view.now.at, touchedDay: view.day, ...set } })

/* ---------- Таймер ---------- */

export type Started =
  | { ok: true; changes: Change[]; /** Уже розпочато багато; натякнути раз на день, не зупиняти. */ wip: Id | null }
  | { ok: false; why: 'shut' | 'gone'; options: Option[] }

/**
 * Почати. Кладе картку на день саме, без питань про місткість: рахується зроблене, а не план.
 * Не починає лише тоді, коли сьогодні вже зроблено до стелі.
 */
export function start(view: View, cardId: Id, newId: NewId, ask: { fire?: boolean } = {}): Started {
  const card = view.world.cards[cardId]
  if (!card || !(isLive(view.world, card, view.day) || card.state === 'waiting' || card.state === 'sleeping')) return { ok: false, why: 'gone', options: [] }
  const live = running(view.world)
  if (live?.cardId === cardId) return { ok: true, changes: [], wip: null }
  const cap = capacityOf(view)
  const changes: Change[] = []
  const homeStillFits = isHome(view.world, card) && homeOn(view, view.day) < cap.homeMin
  if (countedOn(view, view.day) >= cap.ceil * view.limits.blockAt && !homeStillFits && dayRec(view.world, view.day).fireId !== cardId) {
    if (!ask.fire || !canFire(view)) return { ok: false, why: 'shut', options: shutOptions(view, card) }
    changes.push({ table: 'days', id: view.day, set: { fireId: cardId } })
  }
  if (live) changes.push(...stop(view))
  const id = newId()
  const session: Session = { id, cardId, start: view.now.at, end: null, day: view.day, fixedMin: null }
  changes.push({ table: 'sessions', id, set: session })
  if (view.world.placements[placementId(cardId, view.day)]?.offAt !== null) {
    const res = place(view, cardId)
    if (res.ok) changes.push(...res.changes)
    else {
      const pid = placementId(cardId, view.day)
      changes.push({
        table: 'placements', id: pid, set: {
          id: pid, cardId, day: view.day, at: view.now.at, forecastMin: forecastOf(view, card).min, portionMin: null,
          // Почати раптову справу не є перебором плану; перебором стане зроблене понад межу.
          over: false, offAt: null, offWhy: null,
        },
      }, touch(view, cardId, card.state === 'open' ? {} : { state: 'open', until: null, when: freed(card.when) }))
    }
  }
  return { ok: true, changes, wip: wipHint(view, cardId) }
}

function shutOptions(view: View, card: Card): Option[] {
  const out: Option[] = []
  const later = laterDay(view, card, view.day)
  if (later) out.push({ kind: 'later', day: later })
  if (canFire(view)) out.push({ kind: 'fire' })
  const pay = borrowDays(view)
  if (pay.length) out.push({ kind: 'borrow', payDays: pay })
  if (!out.length) out.push({ kind: 'later', day: addDays(view.day, 1) })
  return out
}

/** Розпочаті й не закриті за останні два тижні. */
export function started(view: View): Card[] {
  return liveCards(view).filter(c => c.state === 'open' && (view.spent.get(c.id) ?? 0) > 0 && daysBetween(c.touchedDay, view.day) <= 14)
}

function wipHint(view: View, cardId: Id): Id | null {
  if (forecastOf(view, view.world.cards[cardId]!).min <= 30) return null // дрібне не рахується розпочатим
  const list = started(view).filter(c => c.id !== cardId)
  if (list.length < view.limits.wip) return null
  return list.sort((a, b) => a.touchedAt - b.touchedAt)[0]!.id
}

export function stop(view: View): Change[] {
  const out: Change[] = []
  const live = running(view.world)
  for (const id in view.world.sessions) {
    const s = view.world.sessions[id]!
    if (s.end !== null || s.fixedMin !== null) continue
    // Зайвий таймер з іншого пристрою закінчився тоді, коли почався наступний.
    out.push({ table: 'sessions', id, set: { end: Math.max(s.start, s.id === live!.id ? view.now.at : live!.start) } })
  }
  return out
}

/**
 * До якої миті тривають 11 годин перепочинку після останньої справи. Нічого не блокує:
 * програма лише не проситься раніше. null: уже відпочив або вчора було лише дрібне.
 */
export function restUntil(view: View): Ms | null {
  let end = 0
  for (const id in view.world.sessions) {
    const s = view.world.sessions[id]!
    if (s.day < view.day && s.end !== null && !isForgotten(view, s) && sessionMin(view, s) >= 30) end = Math.max(end, s.end)
  }
  const until = end + view.limits.nightRest * 60_000
  return end > 0 && until > view.now.at ? until : null
}

export interface TimerState {
  session: Session
  /** Скільки йде цей відрізок і скільки на картку пішло разом. */
  min: Min
  totalMin: Min
  /** Прогноз або межа часу мінус зроблене; від'ємне означає «довше, ніж думали». */
  leftMin: Min
  /** soft і hard: час на перерву; box: відведений час вийшов; shut: межу дня пройдено; forgot: спитати, скільки насправді. */
  signal: null | 'soft' | 'hard' | 'box' | 'shut' | 'forgot'
}

export function timer(view: View): TimerState | null {
  const s = running(view.world)
  if (!s) return null
  const raw = Math.max(0, (view.now.at - s.start) / 60_000)
  const card = view.world.cards[s.cardId]
  const total = view.spent.get(s.cardId) ?? raw
  const portion = view.world.placements[placementId(s.cardId, s.day)]?.portionMin ?? null
  const left = portion !== null ? portion - spentOn(view, s.cardId, s.day)
    : (card ? forecastOf(view, card).min : raw) - total
  const L = view.limits
  const signal = isForgotten(view, s, raw) ? 'forgot'
    : countedOn(view, view.day) >= capacityOf(view).ceil && !(card && isHome(view.world, card) && homeOn(view, view.day) < capacityOf(view).homeMin) ? 'shut'
      : left <= 0 ? 'box' : raw >= L.hardBreak ? 'hard' : raw >= L.softBreak ? 'soft' : null
  return { session: s, min: Math.floor(raw), totalMin: Math.floor(total), leftMin: Math.round(left), signal }
}

/** Відрізки, про які треба спитати «скільки було насправді?». */
export function forgotten(view: View): Session[] {
  return Object.values(view.world.sessions).filter(s => isForgotten(view, s))
}

export function fixSession(view: View, sessionId: Id, min: Min): Change[] {
  const s = view.world.sessions[sessionId]
  if (!s) return []
  const fixed = Math.max(0, min)
  return [{ table: 'sessions', id: sessionId, set: { fixedMin: fixed, end: s.end ?? s.start + fixed * 60_000 } }]
}

/* ---------- Готово ---------- */

/** Відповідь одним дотиком відносно прогнозу, який людина бачить. */
export type Said = 'less' | 'about' | 'more' | 'much'
export const SAID: Record<Said, number> = { less: 0.65, about: 1, more: 1.5, much: 2.5 }

export interface Finished {
  changes: Change[]
  actualMin: Min | null
  shownMin: Min
  /** close: у межах чверті від прогнозу. faster не гірше за close. unknown: не сказали, і це нормально. */
  verdict: 'faster' | 'close' | 'longer' | 'unknown'
  /** Людина оцінила точніше за програму: опонент має це визнати. */
  playerWon: boolean
  /** Усі частини закрито, закрилась і ціла. */
  parentId: Id | null
}

export function finish(view: View, cardId: Id, how: { said?: Said; min?: Min } = {}): Finished | null {
  const card = view.world.cards[cardId]
  if (!card || card.state === 'done' || card.state === 'released') return null
  const changes: Change[] = []
  const live = running(view.world)
  if (live?.cardId === cardId) changes.push(...stop(view))
  const own = Object.values(view.world.sessions).filter(s => s.cardId === cardId)
  const timed = own.reduce((t, s) => t + sessionMin(view, s), 0)
  const fixed = own.some(s => s.fixedMin !== null || isForgotten(view, s))
  const shown = forecastOf(view, card).min
  let actual: Min | null = null
  let from: ActualFrom | null = null
  if (how.min !== undefined && how.min > 0) { actual = how.min; from = 'number' }
  else if (how.said) { actual = Math.max(timed, Math.round(shown * SAID[how.said])); from = 'said' }
  else if (timed >= 1 && !halfTimed(view, cardId, own, timed, shown)) { actual = Math.round(timed); from = fixed ? 'fixed' : 'timer' }
  changes.push(touch(view, cardId, {
    state: 'done', until: null, doneAt: view.now.at, doneDay: view.day, actualMin: actual, actualFrom: from, shownMin: shown,
  }))
  if (card.repeat) changes.push(...again(view, card))

  let parentId: Id | null = null
  if (card.parentId) {
    const rest = Object.values(view.world.cards)
      .filter(c => c.parentId === card.parentId && c.id !== cardId && c.state !== 'released')
    if (rest.every(c => c.state === 'done')) {
      parentId = card.parentId
      changes.push({ table: 'cards', id: parentId, set: { doneAt: view.now.at, doneDay: view.day } })
    }
  }
  const est = card.estimateMin
  return {
    changes, actualMin: actual, shownMin: shown, parentId,
    verdict: actual === null ? 'unknown' : actual < shown * 0.75 ? 'faster' : actual <= shown * 1.25 ? 'close' : 'longer',
    playerWon: actual !== null && est !== null && !card.timebox && !card.at && from !== 'said'
      && Math.abs(Math.log(actual / est)) + 0.1 < Math.abs(Math.log(actual / shown)),
  }
}

/** Таймер міряв лише початок, а кінець зроблено без нього. Записати це як правду означало б навчитись, що все швидко. */
function halfTimed(view: View, cardId: Id, own: Session[], timed: Min, shown: Min): boolean {
  if (running(view.world)?.cardId === cardId) return false
  const last = Math.max(...own.map(s => s.end ?? s.start))
  return view.now.at - last > 15 * 60_000 && timed < shown * 0.75
}

/**
 * Повторювана: наступна завжди одна. Скільки разів пропустили, стільки й забуто.
 * Назва запису передбачувана, тож два пристрої без мережі створять ту саму картку, а не дві.
 */
function again(view: View, card: Card): Change[] {
  const r = card.repeat!
  const every = Math.max(1, Math.round(r.everyDays))
  // Подію, що повторюється, лічимо від її дня, а не від дня, коли її відмітили.
  const base = card.at ? card.at.day : r.from === 'calendar' ? card.due : null
  let due = addDays(view.day, every)
  if (base) {
    const missed = Math.max(0, Math.floor(daysBetween(base, view.day) / every))
    due = addDays(base, every * (missed + 1))
    // Подію наперед не роблять: якщо вона вже перейшла на наступний раз, відмітили попередню. Той раз і лишається.
    if (card.at && base > view.day && card.id !== `${repeatRoot(card.id)}~${base}`) due = base
  }
  const id = `${repeatRoot(card.id)}~${due}`
  return [newCard(view.world, view.now, id, card.title, {
    directionId: card.directionId, type: card.type, energy: card.energy, pull: card.pull,
    estimateMin: card.estimateMin, timebox: card.timebox, repeat: card.repeat, order: card.order,
    ...(card.at ? { at: { ...card.at, day: due } } : { due }), remind: card.remind,
    state: 'sleeping', until: card.at ? eventDay(view.world, { ...card.at, day: due }) : r.from === 'calendar' ? due : addDays(due, -Math.min(1, every - 1)),
    checks: card.checks.map(c => ({ ...c, done: false })),
  })]
}

/** «Зробив щойно»: записати вже зроблене. Дозволено завжди, навіть за стелею: правда важливіша за план. */
export function noteDone(view: View, title: string, min: Min | null, newId: NewId, set: Partial<Card> = {}): Change[] {
  const id = newId()
  return [newCard(view.world, view.now, id, title, {
    state: 'done', doneAt: view.now.at, doneDay: view.day,
    actualMin: min, actualFrom: min ? 'number' : null, shownMin: min ?? 15, ...set,
  })]
}

/** Помилково закрито. */
export function reopen(view: View, cardId: Id): Change[] {
  return [touch(view, cardId, { state: 'open', doneAt: null, doneDay: null, actualMin: null, actualFrom: null, shownMin: null })]
}

/* ---------- Розрізати, скласти, відпустити ---------- */

export interface Part { title: string; min?: Min | null; type?: Card['type'] }
export type CutAs = 'stack' | 'direction' | 'checks'
export interface Cut { changes: Change[]; as: CutAs; partIds: Id[] }

/**
 * Розрізати на 2–6 частин. Кроки, дрібніші за 15 хвилин, стають переліком усередині картки.
 * Три й більше частин понад 8 годин разом стають новим напрямком цілі; інакше це скріплена стопка.
 */
export function cut(view: View, cardId: Id, parts: readonly Part[], newId: NewId): Cut | null {
  const card = view.world.cards[cardId]
  const clean = parts.map(p => ({ ...p, title: p.title.trim() })).filter(p => p.title).slice(0, 6)
  if (!card || clean.length < 1 || card.state === 'done' || card.state === 'split') return null
  const big = clean.filter(p => !(p.min && p.min < 15))
  const small = clean.filter(p => p.min && p.min < 15)
  if (big.length < 2) {
    const checks = [...card.checks, ...clean.map(p => ({ id: newId(), title: p.title, done: false }))]
    return { as: 'checks', partIds: [], changes: [touch(view, cardId, { checks })] }
  }
  // Частини без оцінки ділять порівну те, що лишилось від оцінки цілого.
  const known = big.reduce((t, p) => t + (p.min ?? 0), 0)
  const rest = Math.max(0, (card.estimateMin ?? 0) - known)
  const without = big.filter(p => !p.min).length
  const share = card.estimateMin && without ? Math.max(15, roundMin(rest / without)) : null
  const total = big.reduce((t, p) => t + (p.min ?? share ?? 45), 0)
  const goal = goalOf(view.world, card)
  const dirs = goal ? Object.values(view.world.directions).filter(d => d.goalId === goal.id && d.state !== 'done').length : 0
  const as: CutAs = goal && big.length >= 3 && total > 480 && dirs < 8 ? 'direction' : 'stack'
  const changes: Change[] = []
  let directionId = card.directionId
  if (as === 'direction') {
    directionId = newId()
    changes.push({
      table: 'directions', id: directionId,
      set: { id: directionId, goalId: goal!.id, title: card.title, state: 'active', fromCardId: cardId, createdAt: view.now.at, order: '' },
    })
  }
  // Ціла ще чекала свого часу: перша частина доступна вже, решта чекає того самого.
  const held = !isLive(view.world, card, view.day) && card.when ? { state: card.state, until: card.until, when: card.when } : null
  const partIds = big.map((p, i) => {
    const id = newId()
    const checks = i === 0 ? small.map(s => ({ id: newId(), title: s.title, done: false })) : []
    changes.push(newCard(view.world, view.now, id, p.title, {
      directionId, parentId: cardId, type: p.type ?? card.type, energy: card.energy, due: card.due,
      estimateMin: p.min ?? share, estimateGuessed: !p.min && share !== null, checks, order: `${card.order}.${i}`,
      ...(i > 0 && held), ...(i === 0 ? { at: card.at, remind: card.remind, bell: card.bell } : {}), // подія лишається подією, тепер це перша частина
    }))
    return id
  })
  const live = running(view.world)
  if (live?.cardId === cardId) changes.push(...stop(view))
  changes.push(touch(view, cardId, { state: 'split' }))
  for (const p of view.byCard.get(cardId) ?? []) {
    if (p.offAt === null && p.day >= view.day) {
      changes.push({ table: 'placements', id: p.id, set: { offAt: view.now.at, offWhy: 'swap' } })
      // Перша частина стає на місце цілої: день не порожніє.
      const pid = placementId(partIds[0]!, p.day)
      const f = big[0]!.min ?? share ?? 45
      changes.push({
        table: 'placements', id: pid, set: {
          id: pid, cardId: partIds[0]!, day: p.day, at: view.now.at, forecastMin: roundMin(f * Math.exp(view.history.all)),
          portionMin: null, over: false, offAt: null, offWhy: null,
        },
      })
    }
  }
  return { changes, as, partIds }
}

/** Скласти назад. Можна, поки жодної частини не закрито. */
export function joinBack(view: View, cardId: Id): Change[] {
  const card = view.world.cards[cardId]
  const parts = Object.values(view.world.cards).filter(c => c.parentId === cardId && c.state !== 'released')
  if (!card || card.state !== 'split' || parts.some(c => c.state === 'done')) return []
  const dir = Object.values(view.world.directions).find(d => d.fromCardId === cardId)
  return [
    ...parts.map(c => touch(view, c.id, { state: 'released' })),
    touch(view, cardId, { state: 'open' }),
    ...(dir ? [{ table: 'directions', id: dir.id, set: { state: 'done' } } as Change] : []),
  ]
}

/** Відпустити. Дані лишаються, повернути можна будь-коли. */
export function letGo(view: View, cardId: Id): Change[] {
  return [
    touch(view, cardId, { state: 'released' }),
    ...(view.byCard.get(cardId) ?? []).filter(p => p.offAt === null && p.day >= view.day)
      .map(p => ({ table: 'placements', id: p.id, set: { offAt: view.now.at, offWhy: 'back' } }) as Change),
  ]
}
export const restore = (view: View, cardId: Id): Change[] => [touch(view, cardId, { state: 'open', until: null, when: freed(view.world.cards[cardId]?.when ?? null) })]

/** Чекаю на когось. Не старіє й не займає місця; у названий день повертається сама. Дня не знати: waitOn. */
export const waitFor = (view: View, cardId: Id, until: Day): Change[] => rest(view, cardId, 'waiting', until)
/** Не зараз. Без дати спить, доки не покличуть: це і є «колись». */
export const sleep = (view: View, cardId: Id, until: Day | null = null): Change[] => rest(view, cardId, 'sleeping', until)

function rest(view: View, cardId: Id, state: 'waiting' | 'sleeping', until: Day | null): Change[] {
  const [, ...off] = letGo(view, cardId), w = view.world.cards[cardId]?.when
  // Названий день заступає приблизний. «Не дай загубити» лишається обіцянкою й після сну.
  const when = until && w && !waits(w) && !w.from ? newWhen({ ...w, ask: until }) : null
  return [touch(view, cardId, { state, until, when }), ...off]
}

/** Явне «лишити»: вік починається спочатку. */
export const keep = (view: View, cardId: Id): Change[] => [touch(view, cardId, {})]

/** Менша версія: «що було б досить?» */
export function smaller(view: View, cardId: Id, title?: string): Change[] {
  const card = view.world.cards[cardId]
  if (!card) return []
  const now = card.estimateMin ?? 45
  const step = [240, 120, 60, 30, 15].find(s => s < now) ?? 15
  return [touch(view, cardId, { estimateMin: step, ...(title?.trim() ? { title: title.trim() } : {}) })]
}

/* ---------- Чому буксує ---------- */

export type StuckNext = 'cut' | 'firstStep' | 'wait' | 'bite' | 'release'
export const STUCK_NEXT: Record<StuckWhy, StuckNext> = {
  big: 'cut', unclear: 'firstStep', waiting: 'wait', unwanted: 'bite', needless: 'release',
}

/** Одна відповідь, один дотик. Далі програма відкриває хід, який лікує саме цю причину. */
export function stuckBecause(view: View, cardId: Id, why: StuckWhy): { changes: Change[]; next: StuckNext } {
  const next = STUCK_NEXT[why]
  const base = touch(view, cardId, { stuckWhy: why, stuckDay: view.day })
  return { changes: next === 'release' ? [base, ...letGo(view, cardId)] : [base], next }
}

export { leftOf }
