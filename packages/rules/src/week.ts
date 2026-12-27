import { capacityOf, freeOn, kindOf, outsideOf, overOf, usualFree } from './capacity.ts'
import { activeOn, doneInWeek, endOf, isEasy, proposeDay, scoreOf, takeOff, type Pick } from './day.ts'
import { isAuto, savedFree } from './guess.ts'
import { deadlines, goalState, sharesOf } from './goals.ts'
import { eventDay, eventEnd, isEventOn } from './event.ts'
import { byDate, every, onDays, perWeek } from './turns.ts'
import { addDays, daysBetween, weekday, weekOf } from './time.ts'
import { LIMITS, STRICT, type Strict } from './limits.ts'
import { apply, dayRec, goalAwake, isLive, repeatRoot, weekRec } from './world.ts'
import { ageOf, dueMatters, leftOf, liveCards, look, returnsOf, spokenCards, stageOf, workedOn, type View } from './view.ts'
import type { Card, Change, Day, Id, Me, Min, StuckWhy } from './types.ts'

/* ---------- Повернення після перерви ---------- */

export interface Welcome {
  /** Скільки днів людини не було. */
  away: number
  /** З чого почати: до трьох справ, найлегша перша. */
  three: Pick[]
  /** Строки, що минули за цей час. Одне спільне питання, а не список боргів. */
  passed: Id[]
}

/** Не null лише в перший день після перерви. Без докорів і без накопиченого. */
export function welcome(view: View): Welcome | null {
  const before = view.seen.filter(d => d < view.day)
  const last = before[before.length - 1]
  if (!last) return null
  const away = daysBetween(last, view.day) - 1
  if (away < view.limits.awayDays) return null
  // Повторювані не питаємо: пропущене забуто, лишилась одна, на сьогодні.
  const passed = liveCards(view).filter(c => c.due && !c.repeat && c.due > last && c.due < view.day).map(c => c.id)
  const picks = proposeDay(view, view.limits.proposeCards, passed)
  const easy = (p: Pick) => Number(isEasy(view, view.world.cards[p.cardId]!))
  const three = picks.sort((a, b) => easy(b) - easy(a) || a.costMin - b.costMin).slice(0, 3)
  return { away, three, passed }
}

/** «Почати з чистої води»: усе без майбутнього строку засинає. Скасовується через undo(). */
export function cleanStart(view: View): Change[] {
  const out: Change[] = []
  for (const c of liveCards(view)) {
    if (c.due && c.due >= view.day) continue
    if (c.repeat || c.when || c.pace || c.at && eventEnd(view.world, c.at) >= view.day) continue // не дати загубити просили окремо
    out.push({ table: 'cards', id: c.id, set: { state: 'sleeping', until: null } })
    for (const p of activeOn(view, view.day)) if (p.cardId === c.id) out.push(...takeOff(view, c.id, 'back'))
  }
  return out
}

/** Відповідь на «строки минули»: справи лишаються, дати зникають. */
export const dropDates = (view: View, ids: readonly Id[]): Change[] =>
  ids.map(id => ({ table: 'cards', id, set: { due: null, before: null, at: null, touchedAt: view.now.at, touchedDay: view.day } }))

/** Хвороба або відпустка. Повертає ще й строки, що припадають на ці дні: є кого попередити. */
export function takeOffDays(view: View, from: Day, to: Day): { changes: Change[]; due: Id[] } {
  const changes: Change[] = []
  for (let d = from; d <= to && daysBetween(from, d) < 60; d = addDays(d, 1)) {
    changes.push({ table: 'days', id: d, set: { kind: 'off' } })
    if (d >= view.day) for (const p of activeOn(view, d)) {
      const c = view.world.cards[p.cardId]
      if (!c?.at?.to || !isEventOn(view.world, c, d)) changes.push(...takeOff(view, p.cardId, 'broke', d)) // саму поїздку відпустка не скасовує
    }
  }
  const due = spokenCards(view).filter(c => c.due && c.due >= from && c.due <= addDays(to, 2)).map(c => c.id)
  return { changes, due }
}

/** Повернулись: дні знову звичайні. Поїздка, яка ще тривала б, скінчилась учора; та, що сьогодні лише почалась, цих днів більше не забирає. */
export function endOffDays(view: View): Change[] {
  // Вихідний, яким заплачено за позичений день, лишається вихідним: лікарняний його лише накрив.
  const owed = new Set(Object.values(view.world.days).flatMap(r => (r.borrowed && r.paidOn ? [r.paidOn] : [])))
  const out = Object.values(view.world.days).filter(r => r.kind === 'off' && r.id >= view.day)
    .map(r => ({ table: 'days', id: r.id, set: { kind: owed.has(r.id) ? 'rest' : null } }) as Change)
  const trip = view.world.cards[view.away.get(view.day) ?? '']
  if (trip?.at && trip.state !== 'done') {
    const started = eventDay(view.world, trip.at) < view.day
    out.push({ table: 'cards', id: trip.id, set: started ? { at: { ...trip.at, to: addDays(view.day, -1) }, ...(!trip.repeat && { state: 'done', doneAt: view.now.at, doneDay: addDays(view.day, -1), until: null }) } : { at: { ...trip.at, along: true } } })
    if (started) for (const p of view.byCard.get(trip.id) ?? []) if (p.day >= view.day) out.push(...takeOff(view, trip.id, 'later', p.day))
  }
  return out
}

/* ---------- Огляд тижня ---------- */

/** dream: «колись», про яке давно не згадували. Одна на огляд, остання. */
export type ReviewWhy = 'passed' | 'returned' | 'stale' | 'dream'
export interface ReviewItem { cardId: Id; why: ReviewWhy }

/**
 * Не більше семи карток на тиждень. Пропущений огляд нічого не накопичує.
 * Спершу минулі строки, далі ті, що раз по раз повертаються, далі давно не чіпані.
 */
export function reviewList(view: View): ReviewItem[] {
  const items: (ReviewItem & { n: number })[] = []
  for (const c of liveCards(view)) {
    const day = c.due ?? (c.at && eventEnd(view.world, c.at))
    if (day && !c.repeat && day < view.day) items.push({ cardId: c.id, why: 'passed', n: 1000 - daysBetween(day, view.day) })
    else if (returnsOf(view, c) >= view.limits.returnsToAsk) items.push({ cardId: c.id, why: 'returned', n: 500 + returnsOf(view, c) })
    // Щойно занурені перші: про них ще пам'ятають. Старіші лежать на дні й не просяться.
    else if (stageOf(view, c) === 'stale') items.push({ cardId: c.id, why: 'stale', n: Math.max(0, 400 - ageOf(view, c)) })
  }
  // «Колись» не нагадує про себе ніде більше: раз на тиждень одна мрія, та, яку найдовше не чіпали.
  const dream = Object.values(view.world.cards)
    .filter(c => c.state === 'sleeping' && !c.until && !c.repeat && goalAwake(view.world, c) && daysBetween(c.touchedDay, view.day) >= view.limits.dreamDays)
    .sort((a, b) => a.touchedAt - b.touchedAt || (a.id < b.id ? -1 : 1))[0]
  if (dream) items.push({ cardId: dream.id, why: 'dream', n: -1 })
  return items.sort((a, b) => b.n - a.n || (a.cardId < b.cardId ? -1 : 1))
    .slice(0, view.limits.reviewCards).map(({ cardId, why }) => ({ cardId, why }))
}

export interface WeekState {
  week: Day
  /** Дні, коли людина щось робила, і скільки з них спокійні. Дні без програми не рахуються. */
  activeDays: number
  calmDays: number
  workedMin: Min
  overMin: Min
  doneIds: Id[]
  /** Хвилини за цілями; '' означає вільні справи. */
  shares: Map<Id, Min>
  routineMin: Min
}

export function weekState(view: View, week: Day = weekOf(view.day)): WeekState {
  return spanState(view, week, addDays(week, 6))
}

/** Той самий підсумок для будь-якого проміжку, наприклад місяця. */
export function spanState(view: View, from: Day, to: Day): WeekState {
  let active = 0
  let calm = 0
  let worked = 0
  let over = 0
  let routine = 0
  const doneIds: Id[] = []
  for (const [day, cards] of view.spentDay) {
    if (day < from || day > to) continue
    const w = workedOn(view, day)
    if (w <= 0) continue
    active++
    worked += w
    // Коли мало сил, метр удвічі коротший, і понад нього стільки ж, скільки того вечора сказав екран.
    const o = dayRec(view.world, day).low ? endOf(view, day).overMin : overOf(view, day)
    over += o
    if (o <= 10) calm++
    for (const [id, min] of cards) if (view.world.cards[id]?.type === 'routine') routine += min
  }
  for (const id in view.world.cards) {
    const c = view.world.cards[id]!
    if (c.state === 'done' && c.doneDay! >= from && c.doneDay! <= to) doneIds.push(id)
  }
  return {
    week: from, activeDays: active, calmDays: calm, workedMin: worked, overMin: Math.round(over),
    doneIds, shares: sharesOf(view, from, to), routineMin: Math.round(routine),
  }
}

export const setFocus = (view: View, directionIds: readonly Id[], week: Day = weekOf(view.day)): Change[] =>
  [{ table: 'weeks', id: week, set: { focusIds: [...new Set(directionIds)].slice(0, view.limits.focus) } }]

/* ---------- Поради щодо самих правил, одна на тиждень ---------- */

export type Tune =
  /** Тиждень затісний: менша межа ближча до правди. free: нові вільні хвилини для буднів. */
  | { kind: 'lower' | 'raise'; free: Min; typicalMin: Min }
  /** Довго без перепочинку: тиждень із половинною межею. */
  | { kind: 'quiet'; weeks: number }
  /** Щодня прилітає несподіване: лишати під нього місце. */
  | { kind: 'reserve'; free: Min; unplannedMin: Min }
  /** Запас вичерпано чотири тижні поспіль: зменшити обіцяне чи змінити межу? */
  | { kind: 'overrun'; weeks: number }

/** Одна порада або null. Нічого не міняє сама. */
export function suggestTune(view: View): Tune | null {
  const L = view.limits
  if (overrun(view)) return { kind: 'overrun', weeks: L.overrunWeeks }
  const days: { cap: Min; worked: Min; planned: Min; unplanned: Min }[] = []
  let free = 0
  for (let i = 1; i <= L.tuneEveryDays * 2 && days.length < 10; i++) {
    const day = addDays(view.day, -i)
    const rec = dayRec(view.world, day)
    if (kindOf(view, day) !== 'work' || isAuto(view, day) || rec.borrowed || rec.low || rec.free !== null) continue // пораховане саме підлаштується
    const worked = workedOn(view, day)
    if (worked < 15) continue
    free = Math.max(free, usualFree(view, day))
    const placed = new Map((view.byDay.get(day) ?? []).map(p => [p.cardId, p]))
    let unplanned = 0
    let firstWork = Infinity
    for (const id in view.world.sessions) {
      const s = view.world.sessions[id]!
      if (s.day === day) firstWork = Math.min(firstWork, s.start)
    }
    for (const [id, min] of view.spentDay.get(day) ?? []) {
      const p = placed.get(id)
      const c = view.world.cards[id]!
      if (!p || (c.touchedDay === day && c.createdAt > firstWork)) unplanned += min
    }
    // План разом із тим, до чого руки не дійшли: зняте на ніч теж було планом.
    let planned = 0
    for (const p of placed.values()) if (p.offWhy !== 'swap' && p.offWhy !== 'back' && p.offWhy !== 'low') planned += p.portionMin ?? p.forecastMin
    days.push({ cap: Math.round(usualFree(view, day) * L.share), worked, planned, unplanned })
  }
  if (days.length < 6) return quietWeek(view)
  const mid = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!
  const worked = mid(days.map(d => d.worked))
  const unplanned = mid(days.map(d => d.unplanned))
  const cap = mid(days.map(d => d.cap))
  const r15 = (m: Min) => Math.round(m / 15) * 15
  // Радимо лише те, що людина й сама може вибрати в налаштуваннях.
  const step = (m: Min) => Math.max(60, Math.round(m / L.freeStep) * L.freeStep)
  if (unplanned >= 45 && unplanned >= cap * 0.25) {
    return { kind: 'reserve', unplannedMin: r15(unplanned), free: step(free - unplanned / L.share) }
  }
  const calm = days.filter(d => d.worked <= d.cap + 10).length
  // Мало зроблено, хоча планів було багато. Якщо й планів мало, межа ні до чого.
  if (worked < cap * 0.6 && mid(days.map(d => d.planned)) >= cap * 0.8 && calm === days.length) return { kind: 'lower', typicalMin: r15(worked), free: step((worked * 1.15) / L.share) }
  const quiet = quietWeek(view)
  if (quiet) return quiet
  if (worked >= cap * 0.93 && calm >= days.length * 0.9) return { kind: 'raise', typicalMin: r15(worked), free: step(free + L.tuneUp / L.share) }
  return null
}

/** Чи забирав кожен із останніх тижнів увесь запас. */
function overrun(view: View): boolean {
  if (view.limits.pushesPer7 <= 0) return false
  for (let i = 1; i <= view.limits.overrunWeeks; i++) {
    const week = addDays(weekOf(view.day), -7 * i)
    let over = 0
    for (let d = 0; d < 7; d++) if (overOf(view, addDays(week, d)) > 10) over++
    if (over < view.limits.pushesPer7) return false
  }
  return true
}

function quietWeek(view: View): Tune | null {
  let n = 0
  for (let w = addDays(weekOf(view.day), -7); n < 20; w = addDays(w, -7)) {
    if (weekRec(view.world, w).quiet || spanState(view, w, addDays(w, 6)).activeDays < 3) break
    n++
  }
  return n >= view.limits.quietAfterWeeks ? { kind: 'quiet', weeks: n } : null
}

/** Змінити суворість. Посилити можна будь-коли, послабити лише до початку роботи: увечері замок не знімають. */
export function setStrict(view: View, to: Strict): Change[] {
  const L = view.limits
  const next = STRICT[to]
  const looser = next.blockAt > L.blockAt || next.pushesPer7 > L.pushesPer7 || next.firesPer7 > L.firesPer7
  if (looser && workedOn(view, view.day) > 0) return []
  return [{ table: 'me', id: 'me', set: { tune: { ...view.world.me.tune, ...next } } }]
}

/** Багато догляду вдома: робоча стеля тижня нижча, 40 годин замість 48 (M-174). */
export const setCare = (view: View, much: boolean): Change[] =>
  [{ table: 'me', id: 'me', set: { tune: { ...view.world.me.tune, weekAll: much ? LIMITS.careWeekAll : LIMITS.weekAll } } }]

/**
 * Змінити графік: вільний час, роботу поза програмою, змінний цикл.
 * Якщо сьогодні вже почато, довшим сьогоднішній метр не стане: день лишається, як був, нове діє із завтра.
 */
export function setHours(view: View, set: { free?: Me['free']; outside?: Me['outside']; auto?: Me['auto']; shifts?: Me['shifts'] }): Change[] {
  const me: Change = { table: 'me', id: 'me', set }
  if (workedOn(view, view.day) <= 0) return [me]
  const next = look(apply(view.world, [me]), view.now)
  if (capacityOf(next).ceil <= capacityOf(view).ceil) return [me]
  return [asItWas(view), me]
}

/** О котрій людина зазвичай закінчує. Коли день уже почато, пізніша година діє із завтра, раніша одразу. */
export function setEnd(view: View, endsAt: Min | null): Change[] {
  const { me } = view.world, me1: Change = { table: 'me', id: 'me', set: { endsAt } }, was = dayRec(view.world, view.day).endsAt ?? me.endsAt
  const late = (m: Min | null) => (m === null ? Infinity : m < me.dayStartMin ? m + 1440 : m)
  if (workedOn(view, view.day) <= 0 || was === null) return [{ table: 'days', id: view.day, set: { endsAt: null } }, me1]
  return [{ table: 'days', id: view.day, set: { endsAt: late(endsAt) > late(was) ? was : endsAt } }, me1]
}

/** Сьогоднішній день із тими годинами, які він має зараз: нове діє із завтра. Вихідний лишається вихідним. */
function asItWas(view: View): Change {
  const rec = dayRec(view.world, view.day), kind = kindOf(view, view.day)
  return { table: 'days', id: view.day, set: { free: rec.free ?? (kind === 'work' ? freeOn(view, view.day) : kind === 'rest' && !rec.kind ? 0 : null), outside: outsideOf(view, view.day) } }
}

/**
 * Прийняти пораду про місткість. Порада каже про найдовший робочий день; решта зсувається на стільки ж, бо
 * короткий вівторок від поради про довгі дні довгим не стає.
 */
export function setFree(view: View, workFree: Min): Change[] {
  const { shifts } = view.world.me, days = Array.from({ length: 7 }, (_, i) => addDays(weekOf(view.day), i))
  const top = Math.max(0, ...(shifts?.days.length ? shifts.days.map(d => d.free) : days.filter(d => !isAuto(view, d)).map(d => usualFree(view, d))))
  const to = (free: Min): Min => (free <= 0 ? 0 : workFree >= top ? free + workFree - top : Math.min(free, Math.max(60, free + workFree - top)))
  const me: Change = { table: 'me', id: 'me', set: shifts?.days.length ? { shifts: { ...shifts, days: shifts.days.map(d => ({ ...d, free: to(d.free) })) } }
    : { free: days.map((d, i) => (isAuto(view, d) ? savedFree(view, i) : to(usualFree(view, d)))) } }
  // Послабити межу можна з наступного дня: сьогодні лишається, як було.
  return capacityOf(look(apply(view.world, [me]), view.now)).ceil > capacityOf(view).ceil ? [asItWas(view), me] : [me]
}

/* ---------- Повторювані ---------- */

/**
 * Повторювана справа за останні сім днів: скільки зроблено й скільки досить. Замість серії норма із запасом (M-157):
 * щоденній досить п'яти днів із семи. Пропуск нічого не обнуляє.
 */
export function rhythm(view: View, cardId: Id): { done: number; enough: number; spare: number } | null {
  const card = view.world.cards[cardId]
  if (!card?.repeat) return null
  const week = card.at ? null : perWeek(card.repeat)
  if (week) return { done: doneInWeek(view, card, weekOf(view.day)), enough: week, spare: 0 } // число сказала людина, і тиждень тут календарний
  if (byDate(card.repeat)) return null
  const times = onDays(card.repeat)?.length ?? Math.max(1, Math.round(7 / every(card.repeat)))
  const enough = times >= 5 ? times - 2 : times >= 3 ? times - 1 : times
  const root = repeatRoot(cardId)
  const days = new Set<Day>()
  for (const id in view.world.cards) {
    const c = view.world.cards[id]!
    if (repeatRoot(id) === root && c.state === 'done' && daysBetween(c.doneDay!, view.day) < 7) days.add(c.doneDay!)
  }
  return { done: days.size, enough, spare: times - enough }
}

/* ---------- Чому буксує ---------- */

/**
 * Одна картка, про яку варто спитати «чому не йде?», або null.
 * Не більше однієї на день, не в утомі, не у вихідний і не після перерви.
 */
export function stuckToAsk(view: View): Id | null {
  const cap = capacityOf(view)
  if (cap.kind !== 'work' || dayRec(view.world, view.day).low || welcome(view)) return null
  if (Object.values(view.world.cards).some(c => c.stuckDay === view.day)) return null
  const list = liveCards(view).filter(c => returnsOf(view, c) >= view.limits.returnsToAsk)
    .sort((a, b) => scoreOf(view, b).score - scoreOf(view, a).score)
  return list[0]?.id ?? null
}

export interface StuckMap { total: number; causes: { why: StuckWhy; cardIds: Id[] }[]; /** Причина щонайменше половини випадків із чотирьох і більше. */ main: StuckWhy | null }

/** Що найчастіше зупиняє: причини за останні 60 днів. Це і є риб'яча кістка Ісікави, складена з власних відповідей. */
export function stuckMap(view: View, days = 60): StuckMap {
  const causes = (['big', 'unclear', 'waiting', 'unwanted', 'needless'] as StuckWhy[]).map(why => ({
    why, cardIds: Object.values(view.world.cards)
      .filter(c => c.stuckWhy === why && c.stuckDay && daysBetween(c.stuckDay, view.day) <= days).map(c => c.id),
  })).sort((a, b) => b.cardIds.length - a.cardIds.length)
  const total = causes.reduce((t, c) => t + c.cardIds.length, 0)
  return { total, causes, main: total >= 4 && causes[0]!.cardIds.length * 2 >= total ? causes[0]!.why : null }
}

/** Цілі, що стоять щонайменше стільки днів присутності, хоча не сплять. */
export function silentGoals(view: View, days = 14): Id[] {
  return Object.values(view.world.goals).filter(g => g.state === 'active' && g.kind === 'goal').filter(g => {
    const st = goalState(view, g.id)!
    const lastDone = st.silentDays === null ? null : addDays(view.day, -st.silentDays)
    const fake = { touchedDay: lastDone ?? firstSeen(view, g.createdAt) } as Card
    return st.open + st.done > 0 && ageOf(view, fake) >= days
  }).map(g => g.id)
}

const firstSeen = (view: View, at: number): Day => {
  const d = new Date(at).toISOString().slice(0, 10)
  return view.seen.find(s => s >= d) ?? view.day
}

export { deadlines, dueMatters, goalAwake, isLive, leftOf, weekday }
