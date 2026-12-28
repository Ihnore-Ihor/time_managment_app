import { capacityOf, countedOn, homeOn } from './capacity.ts'
import { borrowGain, canFire, doneInWeek, laterFor, moreFor, place, placementId, setEvent, type Option } from './day.ts'
import { mostFree } from './guess.ts'
import { eventDay, isEventOn, moveEvent, nextTurn } from './event.ts'
import { PIECE, sizeOn, tellLeft, type Rest } from './pace.ts'
import { roundMin } from './forecast.ts'
import { addDays, daysBetween, weekOf } from './time.ts'
import { byDate, every, nextInWeek, onDays, perWeek, turnFrom } from './turns.ts'
import { chained, freed, newWhen, taken, waits } from './when.ts'
import { apply, dayRec, goalOf, isHome, isLive, newCard, repeatRoot } from './world.ts'
import {
  forecastOf, isForgotten, leftOf, liveCards, look, running, stop, stopFor, sessionMin, spentOn, type View,
} from './view.ts'
import type { ActualFrom, Card, Change, Day, Id, Min, Ms, NewId, Session, StuckWhy } from './types.ts'

export { stop }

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
  // Після названої години день закрито, навіть коли зробленого нуль. Хто просив «лише сказати», того не зупиняє й вона.
  const soft = view.limits.blockAt > 1 && cap.ceil <= 0
  if (!soft && countedOn(view, view.day) >= cap.ceil * view.limits.blockAt && !homeStillFits && dayRec(view.world, view.day).fireId !== cardId) {
    if (!ask.fire || !canFire(view)) return { ok: false, why: 'shut', options: shutOptions(view, card) }
    changes.push({ table: 'days', id: view.day, set: { fireId: cardId } })
  }
  if (live) changes.push(...stop(view))
  const id = newId()
  const session: Session = { id, cardId, start: view.now.at, end: null, day: view.day, fixedMin: null }
  changes.push({ table: 'sessions', id, set: session })
  const here = view.world.placements[placementId(cardId, view.day)]
  if (here?.offAt === null && here.portionMin !== null && spentOn(view, cardId, view.day) >= here.portionMin - 1) {
    // Сьогоднішній шматок уже зроблено, а людина хоче далі: це ще один шматок, а не порушення.
    const more = Math.min(leftOf(view, card), sizeOn(view, card) ?? 60)
    changes.push({ table: 'placements', id: here.id, set: { portionMin: Math.round(spentOn(view, cardId, view.day)) + Math.max(PIECE, more) } })
  }
  if (here?.offAt !== null) {
    const res = place(view, cardId)
    if (res.ok) changes.push(...res.changes)
    else {
      const pid = placementId(cardId, view.day)
      changes.push({
        table: 'placements', id: pid, set: {
          id: pid, cardId, day: view.day, at: view.now.at, forecastMin: forecastOf(view, card).min, portionMin: sizeOn(view, card),
          // Почати раптову справу не є перебором плану; перебором стане зроблене понад межу.
          over: false, offAt: null, offWhy: null,
        },
      }, touch(view, cardId, taken(view.world, card, view.day)))
    }
  }
  return { ok: true, changes, wip: wipHint(view, cardId) }
}

function shutOptions(view: View, card: Card): Option[] {
  const out: Option[] = []
  const later = laterFor(view, card, view.day)
  if (later) out.push({ kind: 'later', ...later })
  // Відміряне за здогадом скінчилось, а до вечора ще є час: одним дотиком стільки, скільки його справді лишилось.
  const more = moreFor(view, view.day, countedOn(view, view.day) + Math.min(leftOf(view, card), 60))
  if (more) out.push(more.upTo === undefined ? { kind: 'more', freeMin: mostFree(view, view.day) } : more)
  if (canFire(view)) out.push({ kind: 'fire' })
  const pay = borrowGain(view, view.day, countedOn(view, view.day))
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
  const list = started(view).filter(c => c.id !== cardId && !c.pace) // те, що роблять потроху, і має бути розпочатим
  if (list.length < view.limits.wip) return null
  return list.sort((a, b) => a.touchedAt - b.touchedAt)[0]!.id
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

/** Записати зроблене без таймера: щойно й стільки, скільки сказано. */
export function logged(view: View, cardId: Id, min: Min, newId: NewId): Change {
  const id = newId()
  return { table: 'sessions', id, set: { id, cardId, start: view.now.at - min * 60_000, end: view.now.at, day: view.day, fixedMin: min } }
}

/**
 * «Решту потім»: справа триває, а сьогоднішній шматок закрито. Скільки зроблено, стільки він і важить; решта
 * розійдеться сама. min: скільки насправді, якщо працювали без таймера; без цього вважаємо, що зроблено весь шматок.
 */
export function enough(view: View, cardId: Id, newId: NewId, min?: Min): Change[] {
  const card = view.world.cards[cardId]
  if (!card || card.state === 'done' || card.state === 'released' || card.state === 'split') return []
  const changes = running(view.world)?.cardId === cardId ? stop(view) : []
  const p = view.world.placements[placementId(cardId, view.day)], on = p?.offAt === null ? p : null
  let worked = spentOn(view, cardId, view.day)
  const add = min !== undefined ? min : worked >= 1 ? 0 : on?.portionMin ?? sizeOn(view, card) ?? 0
  if (add > 0) { changes.push(logged(view, cardId, add, newId)); worked += add }
  if (worked < 1) return changes
  const pid = placementId(cardId, view.day)
  changes.push({
    table: 'placements', id: pid, set: {
      ...(on ? {} : { id: pid, cardId, day: view.day, at: view.now.at, forecastMin: forecastOf(view, card).min, over: false }),
      portionMin: Math.max(1, Math.floor(worked)), offAt: null, offWhy: null,
    },
  }, touch(view, cardId, taken(view.world, card, view.day)))
  return changes
}

/** Скільки лишається, якщо часу не міряли: частка від того, що стояло в плані. */
const REST: Record<Rest, number> = { almost: 0.2, half: 0.5, begun: 0.8 }

/**
 * «Не до кінця»: на сьогодні справу закрито, і людина каже, скільки ще лишилось. Якщо працювали без таймера, зроблене
 * виводимо з тієї ж відповіді: день справді пішов на це, і межа має про це знати.
 */
export function partly(view: View, cardId: Id, say: Rest | Min, newId: NewId): Change[] {
  const card = view.world.cards[cardId]
  if (!card) return []
  if (spentOn(view, cardId, view.day) >= 1) {
    const done = enough(view, cardId, newId)
    return [...done, ...tellLeft(look(apply(view.world, done), view.now), cardId, say)]
  }
  const p = view.world.placements[placementId(cardId, view.day)], bite = p?.offAt === null ? p.portionMin : null
  const all = leftOf(view, card), rest = Math.max(5, typeof say === 'number' ? Math.round(say) : Math.round(all * REST[say] / 5) * 5)
  const worked = bite ?? Math.max(5, Math.round((all - rest) / 5) * 5)
  return [...enough(view, cardId, newId, worked), touch(view, cardId, { left: { min: rest, spent: Math.round(view.spent.get(cardId) ?? 0) + worked, by: typeof say === 'number' ? 'min' : 'share' } })]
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
    playerWon: actual !== null && est !== null && !card.timebox && !card.at && !card.left && from !== 'said'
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
function again(view: View, card: Card, sawn = false): Change[] {
  const r = card.repeat!, times = card.at ? null : perWeek(r)
  if (times) {
    // Ця ще не записана як зроблена. Двічі за один день рахується раз.
    const day = nextInWeek(times, doneInWeek(view, card, weekOf(view.day)) + Number(!doneOn(view, card, view.day)), view.day)
    return [nextOne(view, card, day, { due: null, until: day })]
  }
  // Подію, що повторюється, лічимо від її дня, а не від дня, коли її відмітили.
  const fixed = onDays(r) !== null || byDate(r)
  const base = card.at ? card.at.day : r.from === 'calendar' || fixed ? card.due : null
  let due = fixed && !base ? turnFrom(r, view.day, addDays(view.day, 1)) : addDays(view.day, every(r))
  if (base) {
    const after = addDays(base > view.day ? base : view.day, 1)
    due = card.at ? nextTurn(view.world, card, after)!.day : turnFrom(r, base, after)
    // Подію наперед не роблять: якщо вона вже перейшла на наступний раз, відмітили попередню. Той раз і лишається.
    if (!sawn && card.at && base > view.day && !card.id.startsWith(`${repeatRoot(card.id)}~${base}`)) due = base
  }
  if (card.at) {
    const at = moveEvent(card.at, due)
    return [nextOne(view, card, due, { at, until: eventDay(view.world, at) })]
  }
  return [nextOne(view, card, due, { due, until: r.from === 'calendar' || fixed ? due : addDays(due, -Math.min(1, every(r) - 1)) })]
}

const doneOn = (view: View, card: Card, day: Day): boolean => Object.values(view.world.cards)
  .some(c => c.state === 'done' && c.doneDay === day && repeatRoot(c.id) === repeatRoot(card.id))

/** Наступну вже зробили наперед, того самого дня? Її запис лишається зробленим, а нова дістає власну назву. */
function nextId(view: View, card: Card, day: Day): Id {
  const id = `${repeatRoot(card.id)}~${day}`, busy = (x: Id) => x === card.id || view.world.cards[x]?.state === 'done' || view.world.cards[x]?.state === 'split'
  let n = 1
  while (busy(n > 1 ? `${id}~${n}` : id)) n++
  return n > 1 ? `${id}~${n}` : id
}

/** Наступні рази того самого ритму, яких ще не торкались: коли цей раз повертається, вони зайві. */
const comingOf = (view: View, card: Card): Change[] => (!card.repeat ? [] : Object.values(view.world.cards)
  .filter(c => c.id !== card.id && c.repeat && (c.state === 'open' || c.state === 'waiting' || c.state === 'sleeping') && repeatRoot(c.id) === repeatRoot(card.id) && (view.spent.get(c.id) ?? 0) <= 0)
  .flatMap(c => letGo(view, c.id)))

/** Наступний раз створює програма, а не людина: той самий міг уже з'явитись на іншому пристрої, і зміни людини в ньому сильніші. */
const nextOne = (view: View, card: Card, day: Day, set: Partial<Card>): Change => ({ byRule: true, ...newCard(view.world, view.now, nextId(view, card, day), card.title, {
  directionId: card.directionId, type: card.type, energy: card.energy, pull: card.pull,
  estimateMin: card.estimateMin, estimateRange: card.estimateRange, timebox: card.timebox, repeat: card.repeat, pace: card.pace, order: card.order, remind: card.remind,
  state: 'sleeping', checks: card.checks.map(c => ({ ...c, done: false })), ...set,
}) })

/** «Зробив щойно»: записати вже зроблене. Дозволено завжди, навіть за стелею: правда важливіша за план. Ритм іде далі від цього разу. */
export function noteDone(view: View, title: string, min: Min | null, newId: NewId, set: Partial<Card> = {}): Change[] {
  const id = newId()
  const made = newCard(view.world, view.now, id, title, {
    state: 'done', doneAt: view.now.at, doneDay: view.day,
    actualMin: min, actualFrom: min ? 'number' : null, shownMin: min ?? 15, ...set,
  })
  return set.repeat ? [made, ...again(view, made.set as Card)] : [made]
}

/** Справа з ланцюжка вертається на своє місце в ньому: чи пора за неї братись, скаже те, що перед нею. */
const inLine = (view: View, card: Card | undefined): boolean => !!card && !card.until && chained(view.world, card)

/** Помилково закрито. Наступний раз, що з'явився від цього «Зроблено», іде геть: інакше їх стало б двоє, і вранці зник би саме цей. */
export function reopen(view: View, cardId: Id): Change[] {
  const card = view.world.cards[cardId]
  return [...(card ? comingOf(view, card) : []), touch(view, cardId, { state: inLine(view, card) ? 'waiting' : 'open', doneAt: null, doneDay: null, actualMin: null, actualFrom: null, shownMin: null })]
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
  const whole = card.left?.min ?? card.estimateMin // почату ділимо з того, що лишилось
  const rest = Math.max(0, (whole ?? 0) - known)
  const without = big.filter(p => !p.min).length
  const share = whole && without ? Math.max(15, roundMin(rest / without)) : null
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
  // Ціла ще чекала свого часу: перша частина доступна вже, решта чекає того самого. У ланцюжку чекає й перша: спершу попередня справа.
  const held = !isLive(view.world, card, view.day) && card.when ? { state: card.state, until: card.until, when: card.when } : null, all = held && chained(view.world, card)
  const partIds = big.map((p, i) => {
    const id = newId()
    const checks = i === 0 ? small.map(s => ({ id: newId(), title: s.title, done: false })) : []
    changes.push(newCard(view.world, view.now, id, p.title, {
      directionId, parentId: cardId, type: p.type ?? card.type, energy: card.energy, due: card.due, before: card.before ?? null,
      estimateMin: p.min ?? share, estimateGuessed: !p.min && share !== null, checks, order: `${card.order}.${i}`,
      ...((i > 0 || all) && held), ...(i === 0 ? { at: card.at, remind: card.remind, bell: card.bell } : {}), // подія лишається подією, тепер це перша частина
    }))
    return id
  })
  const live = running(view.world)
  if (live?.cardId === cardId) changes.push(...stop(view))
  changes.push(touch(view, cardId, { state: 'split' }))
  if (card.repeat) changes.push(...again(view, card, true)) // розпиляли цей раз, а не весь ритм: наступного разу вона знов ціла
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
    ...comingOf(view, card),
    ...parts.map(c => touch(view, c.id, { state: 'released' })),
    touch(view, cardId, { state: 'open' }),
    ...(dir ? [{ table: 'directions', id: dir.id, set: { state: 'done' } } as Change] : []),
  ]
}

/** Відпустити. Дані лишаються, повернути можна будь-коли. */
export function letGo(view: View, cardId: Id): Change[] {
  return [
    touch(view, cardId, { state: 'released' }),
    ...stopFor(view, cardId),
    ...(view.byCard.get(cardId) ?? []).filter(p => p.offAt === null && p.day >= view.day)
      .map(p => ({ table: 'placements', id: p.id, set: { offAt: view.now.at, offWhy: 'back' } }) as Change),
  ]
}
/** Повернути. Подія, що ще попереду, одразу стає на свій день: вона там і буде. */
export function restore(view: View, cardId: Id): Change[] {
  const card = view.world.cards[cardId], line = card?.state === 'released' && inLine(view, card)
  const back = touch(view, cardId, line ? { state: 'waiting' } : { state: 'open', until: null, when: freed(card?.when ?? null) })
  return card?.at ? [back, ...setEvent(look(apply(view.world, [back]), view.now), cardId, card.at)] : [back]
}

/** Чекаю на когось. Не старіє й не займає місця; у названий день повертається сама. Дня не знати: waitOn. */
export const waitFor = (view: View, cardId: Id, until: Day): Change[] => rest(view, cardId, 'waiting', until)
/** Не зараз. Без дати спить, доки не покличуть: це і є «колись». */
export const sleep = (view: View, cardId: Id, until: Day | null = null): Change[] => rest(view, cardId, 'sleeping', until)

/**
 * «Колись» скінчилось: справі дали строк або ритм. Без цього вона спала б далі й своєї середи не показалась би ніколи.
 * set: що саме міняють. Повертає те, що треба записати разом із цим.
 */
export function woken(view: View, card: Card, set: Partial<Card>): Partial<Card> {
  if (card.state !== 'sleeping' || card.until !== null || card.when || !set.due && !set.repeat) return {}
  const turn = set.repeat && !card.at ? set.due ?? null : null
  return turn && turn > view.day ? { until: turn } : { state: 'open' }
}

function rest(view: View, cardId: Id, state: 'waiting' | 'sleeping', until: Day | null): Change[] {
  const [, ...all] = letGo(view, cardId), card = view.world.cards[cardId], w = card?.when
  // Подію, яка буде вже після сну, не скасовано: свого дня вона має стояти на аркуші.
  const stays = (c: Change) => { const day = c.table === 'placements' && view.world.placements[c.id]?.day; return !!(day && until && card && day >= until && isEventOn(view.world, card, day)) }
  const off = all.filter(c => !stays(c))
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
  const less = (n: Min) => [240, 120, 60, 30, 15, 10, 5].find(s => s < n) ?? n
  // У справі «по годині щодня» меншою стає щоденна частка.
  if (card.pace?.min && (!card.estimateMin || !card.due)) return [touch(view, cardId, { pace: { ...card.pace, min: less(card.pace.min) }, ...(title?.trim() ? { title: title.trim() } : {}) })]
  // Почате міряють тим, що лишилось: нова оцінка всієї справи могла б його й збільшити.
  if (card.left) return [touch(view, cardId, { left: { min: less(card.left.min), spent: Math.round(view.spent.get(cardId) ?? 0), by: 'min' }, ...(title?.trim() ? { title: title.trim() } : {}) })]
  return [touch(view, cardId, { estimateMin: less(now), estimateRange: null, ...(title?.trim() ? { title: title.trim() } : {}) })]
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
