/**
 * Чи вчасно й чи не дарма програма попереджає про строк. 400 вигаданих проєктів. node research/stress/due.ts
 */
import {
  accept, addDays, apply, capacityOf, closeDay, deadlines, emptyWorld, finish, instantOf, look, newCard, newDirection, newGoal, openDay, opponent, proposeDay,
  said, start, stop, type Change,
} from '../../packages/rules/src/index.ts'
import { FOUR, gauss, rng } from './people.ts'

const N = 400
function project(seed: number, bias: number, skip: number, tight: number) {
  const r = rng(seed)
  const zone = 'Europe/Kyiv'
  const from = '2026-03-02'
  let w = emptyWorld({ free: FOUR, tune: { tightWithin: tight } }), ids = 0
  const id = () => `x${++ids}`
  let now = { at: instantOf(from, 540, zone, 240), zone }
  const v = () => look(w, now)
  const go = (c: Change[]) => { w = apply(w, c) }
  for (let i = 0; i < 12; i++) { // програма вже знає людину
    const d = addDays(from, -1 - i)
    go([newCard(w, now, id(), `Колишня ${i}`, { estimateMin: 60, state: 'done', doneAt: now.at - (i + 1) * 864e5, doneDay: d, touchedDay: d, actualMin: 60 * bias * Math.exp(0.4 * gauss(r)), actualFrom: 'timer', shownMin: 60 })])
  }
  const due = addDays(from, 4 + Math.floor(r() * 9))
  go([newGoal(now, 'g', 'Проєкт', { due }), newDirection(now, 'd', 'g', 'Усе')])
  const real = new Map<string, number>()
  const n = 4 + Math.floor(r() * 7)
  for (let i = 0; i < n; i++) {
    const c = id(), est = [60, 60, 120, 120, 240][Math.floor(r() * 5)]!
    go([newCard(w, now, c, `Частина ${i}`, { estimateMin: est, directionId: 'd', due })])
    real.set(c, est * bias * Math.exp(0.4 * gauss(r)))
  }
  let first: { kind: string; day: number } | null = null
  let day = from
  for (let i = 0; day < due; i++, day = addDays(from, i)) {
    now = { at: instantOf(day, 540, zone, 240), zone }
    go(openDay(v()))
    const m = opponent(v(), { at: 'open' })
    if (m && (m.kind === 'deadline' || m.kind === 'tight')) { first ??= { kind: m.kind, day: i }; go(said(v(), m)) }
    if (capacityOf(v()).kind !== 'work' || r() < skip) continue
    for (const p of proposeDay(v())) {
      go(accept(v(), [p]))
      const left = real.get(p.cardId)! - (v().spent.get(p.cardId) ?? 0)
      const m2 = Math.min(p.portionMin ?? Infinity, left)
      const s = start(v(), p.cardId, id); if (!s.ok) break
      go(s.changes); now = { at: now.at + m2 * 60_000, zone }
      go(m2 >= left - 1 ? finish(v(), p.cardId)!.changes : stop(v()))
    }
    go(closeDay(v()).changes)
  }
  const late = [...real.keys()].some(c => w.cards[c]!.state !== 'done')
  const span = Math.round((instantOf(due, 540, zone, 240) - instantOf(from, 540, zone, 240)) / 864e5)
  return { late, first, before: first ? span - first.day : 0 }
}
void deadlines
console.log('| Людина | Не встигає | З них попереджено | За скільки днів | Попереджено дарма |\n| :-- | --: | --: | --: | --: |')
for (const [name, bias, skip, tight] of [
  ['працює щодня', 1.4, 0, 7], ['пропускає кожен четвертий день', 1.4, 0.25, 7], ['занижує вдвічі, пропускає', 2, 0.25, 7],
  ['працює щодня, без слова «впритул»', 1.4, 0, -1], ['пропускає кожен четвертий день, без слова «впритул»', 1.4, 0.25, -1],
] as const) {
  const all = Array.from({ length: N }, (_, i) => project(i * 31 + 7, bias, skip, tight))
  const late = all.filter(x => x.late), warned = late.filter(x => x.first), fine = all.filter(x => !x.late)
  const pc = (a: number, b: number) => `${Math.round(100 * a / Math.max(1, b))} %`
  const mid = warned.map(x => x.before).sort((a, b) => a - b)[Math.floor(warned.length / 2)] ?? 0
  console.log(`| ${name} | ${pc(late.length, N)} | ${pc(warned.length, late.length)} | ${mid} | ${pc(fine.filter(x => x.first).length, fine.length)} |`)
}
