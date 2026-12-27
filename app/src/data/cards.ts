/** Картки для показу: правила рахують числа, тут вони стають тим, що вміє малювати packages/cards. */
import {
  ageOf, capacityOf, clockOf, doneInWeek, eventDay, isEventOn, dayState, daysBetween, fixedTurns, forecastOf, goalAwake, isLive, isLong, isOpen, leftOf, goalOf, loadOf, place, placementId, returnsOf, sizeOn, stageOf, surface, chained, openedAt, ripe, timer, turnDay, waits, weekOf,
  type Capacity, type Card, type Day, type DayState, type Id, type View, type World,
} from '@app/rules'
import type { CardView, Fit, GoalRef } from '@app/cards'
import { useRef } from 'react'
import { date, eventWhen, hhmm, lower, onDay, plainDay, tillDay, untilDay, whenTag, whereOf } from '../text.ts'
import { dirsOf, goalsOf, shownDay, type Bar, type Snap } from './app.ts'
import { atFor, rowsOf, type Row } from './sheet.ts'
import { t } from '@app/lang'

function goalRef(world: World, card: Card): GoalRef | null {
  const w = whereOf(world, card)
  if (!w) return null
  const dirs = w.goal.kind === 'base' ? [] : dirsOf(world, w.goal.id), index = dirs.findIndex(d => d.id === w.direction.id)
  return { id: w.goal.id, name: w.goal.title, part: w.direction.title, index: index < 0 ? null : index, of: dirs.length || null }
}
/** Черга тижневого ритму не є строком: свого дня «сьогодні», а пропущена просто плаває до наступної. */
const turnWord = (view: View, card: Card): string | null | undefined => (!card.at && card.due && card.due <= view.day && card.repeat && !card.repeat.date && fixedTurns(card.repeat) ? card.due === view.day ? t('сьогодні', 'today') : null : undefined)
const soon = (view: View, card: Card): string | null => turnWord(view, card) !== undefined ? turnWord(view, card)! : (card.at ? lower(eventWhen(card.at, clockOf(view.now.at, view.now.zone).day)) : card.due && daysBetween(view.day, card.due) < 14 ? lower(tillDay(card.due, view.day)) : null)

/* ---------- аркуш ---------- */

type Pending = Extract<Bar, { k: 'over' }>
export interface SheetView { day: Day; state: DayState; cap: Capacity; load: ReturnType<typeof loadOf>; rows: Row[]; pend: Pending | null; /** Скільки окремого місця вже зайняв побут. */ home: number; cards: CardView[] }

const seen = new WeakMap<Snap, SheetView>()
/** Аркуш, який зараз видно. Те, що не влізло, стоїть під рискою, доки людина вибирає. */
export function sheetOf(s: Snap): SheetView {
  const old = seen.get(s)
  if (old) return old
  const { view, ui } = s, day = shownDay(s), state = dayState(view, day), cap = capacityOf(view, day)
  const pend = ui.bar?.k === 'over' && ui.bar.open && ui.bar.day === day ? ui.bar : null, card = pend ? view.world.cards[pend.id] : null
  const load = card ? loadOf(view, day, { card, portionMin: sizeOn(view, card, day) }) : state, own = rowsOf(view, state)
  const rows = card && pend ? rowsOf(view, { day, cards: load.cards }, { id: card.id, at: pend.at !== null ? atFor(own, card.id, pend.at, view.now.at) : Infinity }) : own
  const run = day === view.day ? timer(view) : null
  const cards = rows.map((r): CardView => {
    const c = r.card, whole = c.state === 'done', long = isLong(view.world, c.at), part = !whole && r.done, done = whole || part, live = run?.session.cardId === c.id, worked = Math.round(r.workedMin * 60) * 1000
    return {
      id: c.id, title: c.title, minutes: r.costMin, faceMin: whole ? c.actualMin : part ? Math.round(r.workedMin) : long && !r.costMin ? null : r.costMin - r.heavyMin,
      state: done ? 'done' : live ? 'running' : worked >= 60_000 ? 'paused' : 'open',
      goal: goalRef(view.world, c), blind: !done && c.estimateMin === null && r.portionMin === null, guessMin: c.estimateMin, firstStep: c.firstStep || null,
      timer: live ? { startedAt: run.session.start, spentMs: Math.max(0, worked - Math.round((view.now.at - run.session.start) / 1000) * 1000) } : worked >= 60_000 ? { startedAt: null, spentMs: worked } : null,
      due: long ? eventWhen(c.at!, day) : c.at || part ? null : soon(view, c),
      tag: part ? t('На сьогодні все', 'Done for today') : r.portionMin !== null && !done ? c.pace ? t('Потроху', 'Little by little') : t('Шматок', 'Piece') : !done && day === view.day && chained(view.world, c) && !ripe(view.world, c, day) ? t('Ще чекає', 'Still waiting') : c.at && isEventOn(view.world, c, day) ? c.at.noHour || eventDay(view.world, c.at) !== day ? t('Подія', 'Event') : hhmm(c.at.min) : null,
      ask: !done && !c.pace && returnsOf(view, c) >= view.limits.returnsToAsk ? t('Поверталась тричі. Чому?', 'Came back three times. Why?') : null,
    }
  })
  const out = { day, state, cap, load, rows, pend, home: Math.max(0, cap.homeMin - load.homeLeft), cards }
  seen.set(s, out)
  return out
}

/** Чи влізе справа в день: та сама відповідь, яку дадуть правила, коли її покладуть. */
export function fitOf(view: View, id: Id, day: Day): Fit | null {
  const card = view.world.cards[id]
  if (!card) return null
  const r = place(view, id, { day }), load = loadOf(view, day, { card, portionMin: sizeOn(view, card, day) }).loadMin, left = capacityOf(view, day).min - load
  return r.ok ? { verdict: left < 30 ? 'tight' : 'fits', afterMin: load, leftMin: Math.max(0, left) }
    : { verdict: r.why === 'over' ? 'over' : 'refused', afterMin: load, leftMin: Math.min(-5, left) }
}

/* ---------- вода ---------- */

export interface Afloat { /** Чи можна взяти на аркуш просто звідси. */ free: boolean; view: CardView }

const plannedAfter = (view: View, id: Id): Day | undefined => (view.byCard.get(id) ?? []).filter(p => p.offAt === null && p.day > view.day).map(p => p.day).sort()[0]
/** Одне слово про те, чому справа ще не на аркуші: на що чекає, доки спить, який має день. null: нема чого казати. */
export function wordOf(view: View, card: Card): string | null {
  const live = isLive(view.world, card, view.day), tag = whenTag(view.world, card, view.day), planned = plannedAfter(view, card.id), waiting = card.state === 'waiting'
  if (!live) return tag && !(card.until && !card.when!.from) ? tag : card.until ? `${waiting ? t('чекає', 'waiting') : t('спить', 'asleep')} ${untilDay(card.until, view.day)}` : waiting ? t('чекає', 'waiting') : ''
  if (planned) return card.at ? '' : plainDay(planned, view.day)
  if (!goalAwake(view.world, card)) { const state = goalOf(view.world, card)?.state; return state === 'done' ? t('ціль завершено', 'goal is complete') : state === 'released' ? t('ціль відпущено', 'goal was let go') : t('ціль спить', 'goal is asleep') }
  if (tag && !(card.when && waits(card.when))) return tag
  if (view.now.at - openedAt(view.world, card, view.day) < 12 * 3600_000) return t('тепер можна', 'ready now')
  if (card.pace) return isOpen(card) ? t('на день', 'a day') : t('потроху', 'little by little')
  if (card.repeat?.times) { const n = doneInWeek(view, card, weekOf(view.day)); return t(`${n} з ${card.repeat.times} цього тижня`, `${n} of ${card.repeat.times} this week`) }
  return card.touchedAt <= card.createdAt && view.now.at - card.createdAt < 12 * 3600_000 && card.directionId ? t('щойно', 'just now') : null
}

/** Кожна справа поза аркушем словами й числами для колоди. */
function afloat(view: View, onSheet: ReadonlySet<Id>): Map<Id, Afloat> {
  const out = new Map<Id, Afloat>()
  for (const id in view.world.cards) {
    const card = view.world.cards[id]!
    if (card.state === 'done' || card.state === 'released' || card.state === 'split' || onSheet.has(id)) continue
    if (view.world.placements[placementId(id, view.day)]?.offAt === null) continue
    const live = isLive(view.world, card, view.day), planned = plannedAfter(view, id), stage = stageOf(view, card), old = live && !planned && goalAwake(view.world, card) && stage !== 'fresh', open = isOpen(card)
    out.set(id, {
      free: live,
      view: {
        id, title: card.title, minutes: open ? card.pace!.min! : card.pace || card.left ? leftOf(view, card) : forecastOf(view, card).min, state: live ? 'open' : 'waiting', goal: goalRef(view.world, card), blind: card.estimateMin === null && !open && !card.left, guessMin: card.estimateMin,
        firstStep: card.firstStep || null, age: old ? { days: ageOf(view, card), stage } : null, due: !live && card.until && card.until === card.due ? null : soon(view, card), word: wordOf(view, card), // «спить до вівторка» вже каже й строк
      },
    })
  }
  return out
}

/** Рядок під поверхнею: ціль або «решта». Скільки в ньому справ, не пишемо: число лякає, а вирішити нічого не допомагає. */
export interface Fold { id: string; kind: 'boat' | 'sleep' | 'logs' | 'buoy'; title: string; note: string; cards: { head: string; at: Afloat }[] }
export interface Drift { up: Afloat[]; folds: Fold[]; /** Справ так мало, що рядки можна лишити розгорнутими. */ few: boolean }

/** Вода: що на поверхні й що чекає своєї черги всередині. Що саме, вирішують правила (`surface`). */
export function drift(view: View, onSheet: ReadonlySet<Id>): Drift {
  const all = afloat(view, onSheet), s = surface(view), { world } = view, get = (ids: readonly Id[]) => ids.flatMap(id => all.get(id) ?? []), folds: Fold[] = []
  const dream = (a: Afloat) => { const c = world.cards[a.view.id]!; return c.state === 'sleeping' && !c.until && !c.when?.from }
  const later = (list: Afloat[], head: string) => list.map(at => ({ head: dream(at) ? t('Колись', 'Someday') : head, at }))
  for (const goal of goalsOf(world)) {
    const x = s.goals.get(goal.id), ready = get(x?.ready ?? []), rest = get(x?.later ?? [])
    if (!ready.length && !rest.length) continue
    folds.push({ id: goal.id, kind: 'boat', title: goal.title, note: ready.length ? t('є що взяти ще', 'more to pick from') : nextWord(view, world.cards[rest[0]!.view.id]!), cards: [...ready.map(at => ({ head: t('Можна взяти вже', 'Ready to pick up'), at })), ...later(rest, t('Чекають своєї черги', 'Waiting their turn'))] })
  }
  const ended = (id: Id) => ['done', 'released'].includes(goalOf(world, world.cards[id]!)?.state ?? '')
  const ready = get(s.loose.ready), rest = get(s.loose.later), asleep = get(s.asleep.filter(id => !ended(id))), over = get(s.asleep.filter(ended))
  if (ready.length) folds.push({ id: 'more', kind: 'logs', title: t('Ще думки', 'More thoughts'), note: t('глибше', 'a bit deeper'), cards: ready.map(at => ({ head: '', at })) })
  if (rest.length) folds.push({ id: 'days', kind: 'buoy', title: t('Чекають свого дня', 'Waiting for their day'), note: nextWord(view, world.cards[rest[0]!.view.id]!), cards: later(rest, '') })
  if (asleep.length) folds.push({ id: 'asleep', kind: 'sleep', title: t('Сплять разом із ціллю', 'Asleep with their goal'), note: t('не турбують', `won't bother you`), cards: goalsAsleep(world, asleep).map(at => ({ head: at.view.goal?.name ?? '', at })) })
  // Ціль завершили чи відпустили, а справа лишилась: вона вже не спить, бо будити її нема кому. Вирішує людина.
  if (over.length) folds.push({ id: 'over', kind: 'logs', title: t('Лишились від закритих цілей', 'Left over from closed goals'), note: t('візьми або відпусти', 'take them or let go'), cards: goalsAsleep(world, over).map(at => ({ head: at.view.goal?.name ?? '', at })) })
  return { up: get(s.up), folds, few: all.size <= view.limits.surface }
}
/** Коли з рядка щось випливе. Без дати: чекає на щось інше. */
function nextWord(view: View, card: Card): string {
  const day = turnDay(view, card), w = card.when
  if (!day) return card.state === 'sleeping' ? t('без дати', 'no date') : t('чекає своєї черги', 'waiting its turn')
  return w && waits(w) && !card.until && !w.from ? t(`далі після ${date(day)}`, `next after ${date(day)}`) : t(`далі ${onDay(day, view.day)}`, `next ${onDay(day, view.day)}`)
}
/** Справи однієї цілі поруч, щоб заголовок не повторювався. */
const goalsAsleep = (world: World, list: Afloat[]): Afloat[] => {
  const by = new Map<Id, Afloat[]>()
  for (const a of list) { const id = goalOf(world, world.cards[a.view.id]!)?.id ?? ''; by.set(id, [...(by.get(id) ?? []), a]) }
  return [...by.values()].flat()
}

/** Ті самі дані лишаються тими самими об'єктами, щоб картки не перемальовувались від кожного годинника. */
export function useSteady(list: CardView[]): CardView[] {
  const old = useRef<{ map: Map<Id, { key: string; v: CardView }>; list: CardView[] }>({ map: new Map(), list: [] })
  const map = new Map<Id, { key: string; v: CardView }>()
  const next = list.map(v => {
    const key = JSON.stringify(v), was = old.current.map.get(v.id), keep = was?.key === key ? was : { key, v }
    map.set(v.id, keep)
    return keep.v
  })
  const same = next.length === old.current.list.length && next.every((v, i) => v === old.current.list[i])
  old.current = { map, list: same ? old.current.list : next }
  return old.current.list
}

/** Справи відсіку, які ще не зроблені й не на аркуші: за які можна взятись і які чекають своєї черги, найближчі перші. */
export function sectionOf(view: View, dirId: Id): { ready: Card[]; later: Card[] } {
  const s = surface(view), { cards } = view.world, goal = view.world.directions[dirId]?.goalId ?? '', own = (ids: readonly Id[]) => ids.map(id => cards[id]!).filter(c => c.directionId === dirId), x = s.goals.get(goal)
  return { ready: own([...s.up, ...(x?.ready ?? [])]), later: own([...(x?.later ?? []), ...s.asleep]) }
}
