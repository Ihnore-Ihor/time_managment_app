import { capacityOf, dayState } from './capacity.ts'
import { lastDay, scoreOf } from './day.ts'
import { roughOf, similar } from './forecast.ts'
import { deadlines, goalState } from './goals.ts'
import { daysBetween } from './time.ts'
import { stuckToAsk, welcome } from './week.ts'
import { dayRec } from './world.ts'
import { forecastOf, leftOf, liveCards, running, type View } from './view.ts'
import type { Finished } from './timer.ts'
import type { Change, Day, Id, Min, MoveKind } from './types.ts'

/**
 * Опонент полює на оптимізм, а не на людину. Мовчання є ходом і зазвичай перемагає.
 * Функція нічого не змінює: повертає хід або null.
 */
export interface Move {
  kind: MoveKind
  /** Картка, ціль або дата, про яку мова; за нею діє «та сама тема не частіше ніж раз на тиждень». */
  subject: Id | null
  /** Числа для підстановки в текст. Хвилини лишаються хвилинами, показує їх програма. */
  facts: {
    title?: string; min?: Min; needMin?: Min; haveMin?: Min; shortMin?: Min; freeMin?: Min
    n?: number; due?: Day; pastTitle?: string; pastMin?: Min; actualMin?: Min
  }
  /** Відповідь на щойно зроблене людиною: у ліміт непроханих реплік не йде. */
  reply: boolean
}

export type Moment =
  | { at: 'open' }
  | { at: 'idle' }
  | { at: 'estimated'; cardId: Id }
  | { at: 'placed'; cardId: Id }
  | { at: 'finished'; result: Finished; cardId: Id }
  | { at: 'closed' }

export function opponent(view: View, moment: Moment): Move | null {
  if (view.world.me.mute) return null
  const rec = dayRec(view.world, view.day)
  if (rec.low || rec.kind === 'off') return null
  const moves: (Move & { score: number })[] = []
  const say = (score: number, kind: MoveKind, subject: Id | null, facts: Move['facts'], reply = false) =>
    moves.push({ kind, subject, facts, reply, score })

  if (moment.at === 'closed') say(1, 'enough', null, {}, true)
  if (moment.at === 'finished' && moment.result.playerWon) {
    say(1, 'admit', moment.cardId, { actualMin: moment.result.actualMin! }, true)
  }
  if (moment.at === 'estimated') {
    const card = view.world.cards[moment.cardId]!
    const f = forecastOf(view, card)
    const past = similar(view.world, card, 1)[0]
    // Приклад замість голого числа. Без прикладу програма показує діапазон, а опонент мовчить.
    // Доки міра лишається в названому проміжку, заперечувати нема чого.
    if (card.estimateMin && past && f.min >= Math.max(card.estimateMin * 1.5, roughOf(card)?.to ?? 0) && !yields(view, card.type)) {
      say(1, 'low', card.id, { min: f.min, pastTitle: past.title, pastMin: past.actualMin! }, true)
    }
  }
  const quiet = running(view.world) !== null || capacityOf(view).kind !== 'work' || rec.closedAt !== null
  if (!quiet && !moves.length) {
    if (moment.at === 'open' || moment.at === 'idle') {
      const risks = deadlines(view, 21)
      const risk = risks.find(r => r.state === 'short' && r.shortMin >= 30)
      const facts = (r: typeof risks[number]) => ({ due: r.due, needMin: r.needMin, haveMin: r.haveMin, shortMin: r.shortMin })
      if (risk) say(1, 'deadline', risk.goalId ?? risk.due, facts(risk))
      const tight = risks.find(r => r.state !== 'ok' && daysBetween(view.day, r.due) <= view.limits.tightWithin)
      if (tight && !risk) say(0.8, 'tight', tight.goalId ?? tight.due, facts(tight))
      if (!welcome(view)) {
        const stuck = stuckToAsk(view)
        if (stuck) say(0.7, 'again', stuck, { title: view.world.cards[stuck]!.title, n: view.limits.returnsToAsk })
        const bare = bareDirection(view)
        if (bare) say(0.4, 'bare', bare.id, { title: bare.title, n: bare.n })
      }
    }
    if (moment.at === 'placed') {
      const card = view.world.cards[moment.cardId]!
      const st = dayState(view)
      const portion = st.cards.find(c => c.cardId === card.id)?.portionMin ?? null
      if (portion === null && leftOf(view, card) > view.limits.cutFrom) say(0.9, 'monster', card.id, { title: card.title, min: leftOf(view, card) })
      else if (st.level === 'near') say(0.3, 'full', null, { freeMin: st.freeMin })
    }
  }
  const best = moves.filter(m => m.reply || allowed(view, m)).sort((a, b) => b.score - a.score)[0]
  if (!best) return null
  const { score: _, ...move } = best
  return move
}

/** Де людина тричі поспіль мала рацію, опонент поступається наперед. */
function yields(view: View, type: string | null): boolean {
  const last = Object.values(view.world.cards)
    .filter(c => c.state === 'done' && c.type === type && c.estimateMin && c.actualMin && c.actualFrom !== 'said' && !c.excluded)
    .sort((a, b) => b.doneAt! - a.doneAt!).slice(0, 3)
  return last.length === 3 && last.every(c => Math.abs(Math.log(c.actualMin! / c.estimateMin!)) < Math.log(1.25))
}

function allowed(view: View, m: Move): boolean {
  const L = view.limits
  const says = Object.values(view.world.says)
  // Нагадування про строк важливіші за спокій, але теж не частіше ніж раз на тиждень для однієї дати.
  if (says.filter(s => s.day === view.day).length >= L.saysPerDay) return false
  if (says.some(s => s.move === m.kind && s.subject === m.subject && daysBetween(s.day, view.day) < L.themeDays)) return false
  // «Повний трюм» видно й без слів: досить одного разу на тиждень.
  if (m.kind === 'full' && says.some(s => s.move === 'full' && daysBetween(s.day, view.day) < L.themeDays)) return false
  const same = says.filter(s => s.move === m.kind).sort((a, b) => b.at - a.at)
  const last = same.slice(0, L.refusalsToMute)
  // Проминути репліку теж означає «ні».
  const refused = last.length === L.refusalsToMute && last.every(s => s.answer !== 'yes')
  return !(refused && m.kind !== 'deadline' && daysBetween(last[0]!.day, view.day) < L.muteDays)
}

/** Напрямок активної цілі, де є відкриті справи, але два тижні присутності нічого не зроблено. */
function bareDirection(view: View): { id: Id; title: string; n: number } | null {
  if (view.seen.length < 14 || !lastDay(view)) return null
  let best: { id: Id; title: string; n: number } | null = null
  for (const g of Object.values(view.world.goals)) {
    if (g.state !== 'active') continue
    for (const d of goalState(view, g.id)!.directions) {
      if (d.direction.state !== 'active' || !d.open || d.done === 0) continue
      const n = d.silentDays ?? 0
      if (n >= 14 && (!best || n > best.n)) best = { id: d.direction.id, title: d.direction.title, n }
    }
  }
  return best
}

/** Запам'ятати сказане. Репліки-відповіді записувати не треба. */
export function said(view: View, move: Move): Change[] {
  if (move.reply) return []
  const id = `${view.day}:${move.kind}:${move.subject ?? ''}`
  return [{ table: 'says', id, set: { id, day: view.day, at: view.now.at, move: move.kind, subject: move.subject, answer: null } }]
}

export { liveCards, scoreOf }
