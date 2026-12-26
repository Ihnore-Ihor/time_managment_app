/** Картки для показу: правила рахують числа, тут вони стають тим, що вміє малювати packages/cards. */
import {
  ageOf, capacityOf, clockOf, doneInWeek, eventDay, isEventOn, dayState, daysBetween, fixedTurns, forecastOf, goalAwake, isLive, isLong, isOpen, leftOf, loadOf, place, placementId, returnsOf, sizeOn, stageOf, timer, waits, weekOf,
  type Capacity, type Card, type Day, type DayState, type Id, type View, type World,
} from '@app/rules'
import type { CardView, Fit, GoalRef } from '@app/cards'
import { useRef } from 'react'
import { eventWhen, hhmm, lower, plainDay, tillDay, untilDay, whenTag, whereOf } from '../text.ts'
import { dirsOf, shownDay, type Bar, type Snap } from './app.ts'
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
      tag: part ? t('На сьогодні все', 'Done for today') : r.portionMin !== null && !done ? c.pace ? t('Потроху', 'Little by little') : t('Шматок', 'Piece') : c.at && isEventOn(view.world, c, day) ? c.at.noHour || eventDay(view.world, c.at) !== day ? t('Подія', 'Event') : hhmm(c.at.min) : null,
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

const zones = () => [t('Під поверхнею', 'Near the surface'), t('Глибше', 'Deeper'), t('Дно', 'The bottom'), t('На інші дні', 'On other days'), t('Чекають свого дня', 'Waiting for their day'), t('Колись', 'Someday'), t('Сплять разом із ціллю', 'Asleep with their goal')] as const
export interface Afloat { zone: string; /** Чи можна взяти на аркуш просто звідси. */ free: boolean; view: CardView }

/** Справи поза аркушем: ті, що плавають, і ті, що чекають свого дня. Довго не займані лежать глибше. */
export function afloat(view: View, onSheet: ReadonlySet<Id>): Afloat[] {
  const out: (Afloat & { rank: number; card: Card })[] = [], names = zones()
  for (const id in view.world.cards) {
    const card = view.world.cards[id]!
    if (card.state === 'done' || card.state === 'released' || card.state === 'split' || onSheet.has(id)) continue
    if (view.world.placements[placementId(id, view.day)]?.offAt === null) continue
    const live = isLive(view.world, card, view.day), awake = goalAwake(view.world, card), tag = whenTag(view.world, card, view.day), stage = stageOf(view, card)
    const planned = (view.byCard.get(id) ?? []).filter(p => p.offAt === null && p.day > view.day).map(p => p.day).sort()[0]
    const fresh = live && card.touchedAt <= card.createdAt && view.now.at - card.createdAt < 12 * 3600_000
    const rank = !live ? (card.state === 'sleeping' && !card.until ? 5 : 4) : planned ? 3 : !awake ? 6 : stage === 'stale' ? 2 : stage === 'faded' ? 1 : 0
    const open = isOpen(card), slow = card.pace ? open ? t('на день', 'a day') : t('потроху', 'little by little') : card.repeat?.times ? t(`${doneInWeek(view, card, weekOf(view.day))} з ${card.repeat.times} цього тижня`, `${doneInWeek(view, card, weekOf(view.day))} of ${card.repeat.times} this week`) : ''
    const word = !live ? (tag && !(card.until && !card.when!.from) ? tag : card.until ? `${card.state === 'waiting' ? t('чекає', 'waiting') : t('спить', 'asleep')} ${untilDay(card.until, view.day)}` : card.state === 'waiting' ? t('чекає', 'waiting') : '') : planned ? (card.at ? '' : plainDay(planned, view.day)) : !awake ? t('ціль спить', 'goal is asleep') : tag && !(card.when && waits(card.when)) ? tag : slow || (fresh && card.directionId ? t('щойно', 'just now') : null)
    out.push({
      rank, card, zone: names[rank]!, free: rank < 4,
      view: {
        id, title: card.title, minutes: open ? card.pace!.min! : card.pace || card.left ? leftOf(view, card) : forecastOf(view, card).min, state: live ? 'open' : 'waiting', goal: goalRef(view.world, card), blind: card.estimateMin === null && !open && !card.left, guessMin: card.estimateMin,
        firstStep: card.firstStep || null, age: rank === 1 || rank === 2 ? { days: ageOf(view, card), stage } : null, due: !live && card.until && card.until === card.due ? null : soon(view, card), word, // «спить до вівторка» вже каже й строк
      },
    })
  }
  return out.sort((a, b) => a.rank - b.rank || (a.rank === 3 ? 0 : b.card.touchedAt - a.card.touchedAt) || (a.card.id < b.card.id ? -1 : 1))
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
