import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apply, estimated, finish, forecastOf, look, midOf, newCard, roughOf, roundMin, similar, smaller, sumForecast, type Change } from '../src/index.ts'
import { gauss, Kit, rng } from './kit.ts'

/** Закрити n карток, які тривали в ratio разів довше за оцінку. */
function past(k: Kit, n: number, ratio: number, set: object = {}) {
  for (let i = 0; i < n; i++) {
    k.wait(1)
    k.card(`Справа ${i}`, { estimateMin: 60, state: 'done', doneAt: k.now.at, doneDay: '2026-03-02', actualMin: 60 * ratio, actualFrom: 'timer', shownMin: 85, ...set })
  }
}
const f = (k: Kit, set: object = {}) => forecastOf(k.v, k.c(k.card('Нова', { estimateMin: 60, ...set })))

test('порожня історія: обережний множник 1,4 і чесне «ще не знаю»', () => {
  const k = new Kit()
  const x = f(k)
  assert.equal(x.min, 90)
  assert.ok(x.unsure && x.low < x.min && x.high > x.min)
})

test('картка без оцінки й без історії має розумну довжину', () => {
  const k = new Kit()
  const x = f(k, { estimateMin: null })
  assert.deepEqual([x.min, x.basis], [45, 'blind'])
})

test('історія зсуває прогноз поступово, а не стрибком', () => {
  const k = new Kit()
  past(k, 1, 3)
  assert.ok(f(k).min <= 105, String(f(k).min))
  past(k, 15, 3)
  assert.ok(f(k).min >= 145, String(f(k).min))
})

test('один дикий випадок нічого не ламає', () => {
  const k = new Kit()
  past(k, 10, 1.2)
  const before = f(k).min
  past(k, 1, 30)
  assert.ok(Math.abs(f(k).min - before) <= 15)
})

test('множник тримається меж навіть за шалених даних', () => {
  const k = new Kit()
  past(k, 20, 500)
  assert.ok(f(k).min <= 240)
  const s = new Kit()
  past(s, 20, 0.001)
  assert.ok(f(s).min >= 30)
})

test('тип справи має власну поправку, інші типи успадковують загальну', () => {
  const k = new Kit()
  past(k, 12, 1, { type: 'routine' })
  past(k, 12, 2.5, { type: 'repair' })
  assert.ok(f(k, { type: 'repair' }).min > f(k, { type: 'routine' }).min * 1.6)
})

test('«не рахувати», межа часу й старе за пів року на прогноз не впливають', () => {
  const k = new Kit()
  past(k, 10, 4, { excluded: true })
  past(k, 10, 4, { timebox: true })
  past(k, 10, 4, { doneDay: '2025-08-01' })
  assert.equal(f(k).min, 90)
})

test('межа часу показується як є', () => {
  const x = f(new Kit(), { timebox: true, estimateMin: 50 })
  assert.deepEqual([x.min, x.low, x.high, x.basis], [50, 50, 50, 'box'])
})

test('ледача відповідь «близько» не робить прогноз оптимістичним', () => {
  const k = new Kit()
  past(k, 15, 2)
  const before = f(k).min
  for (let i = 0; i < 30; i++) {
    k.wait(1)
    const id = k.card(`Ще ${i}`, { estimateMin: 60 })
    k.do(finish(k.v, id, { said: 'about' })!.changes)
  }
  assert.ok(f(k).min >= before - 15, `${before} → ${f(k).min}`)
})

test('дуже довга справа: число скінченне й не ламає суму', () => {
  const x = f(new Kit(), { estimateMin: 200 * 60 })
  assert.equal(x.min, 16800)
})

test('сума серединних прогнозів замала: likely чесніший, safe збувається приблизно в 85 % випадків', () => {
  const k = new Kit()
  const r = rng(5)
  for (let i = 0; i < 20; i++) past(k, 1, 1.5 * Math.exp(0.5 * gauss(r)))
  const cards = Array.from({ length: 10 }, (_, i) => k.c(k.card(`Х${i}`, { estimateMin: 60 })))
  const v = k.v
  const s = sumForecast(cards.map(card => ({ card, leftMin: forecastOf(v, card).min })), v.history)
  let mid = 0
  let ok = 0
  for (let t = 0; t < 4000; t++) {
    let sum = 0
    for (let i = 0; i < 10; i++) sum += 60 * Math.exp(v.history.all + 0.5 * gauss(r))
    if (sum <= s.likely) mid++
    if (sum <= s.safe) ok++
  }
  assert.ok(mid / 4000 > 0.45 && mid / 4000 < 0.72, `likely ${mid / 4000}`)
  assert.ok(ok / 4000 > 0.75 && ok / 4000 < 0.95, `safe ${ok / 4000}`)
})

test('округлення: до 5 хв, а понад годину до 15', () => {
  assert.deepEqual([0, 1, 7, 58, 62, 97, 130].map(roundMin), [0, 5, 5, 60, 60, 90, 135])
})

test('схожі справи знаходяться за словами, відмінки не заважають', () => {
  const k = new Kit()
  past(k, 1, 2, { title: 'Написати звіту вступ' })
  past(k, 1, 2, { title: 'Купити молоко' })
  assert.deepEqual(similar(k.world, k.c(k.card('Звіти за квартал'))).map(c => c.title), ['Написати звіту вступ'])
  assert.equal(similar(k.world, k.c(k.card('Пилосос'))).length, 0)
})

test('5 000 карток рахуються швидко', () => {
  const k = new Kit()
  const ch: Change[] = []
  for (let i = 0; i < 5000; i++) {
    ch.push(newCard(k.world, k.now, `c${i}`, `Картка ${i}`, i % 2 ? { estimateMin: 30 } : { estimateMin: 30, state: 'done', doneAt: k.now.at, doneDay: '2026-03-02', actualMin: 40, actualFrom: 'timer' }))
  }
  const w = apply(k.world, ch)
  const t = performance.now()
  look(w, k.now)
  assert.ok(performance.now() - t < 400)
})

/* ---------- оцінка проміжком ---------- */

const rough = (from: number, to: number) => estimated({ from, to })

test('проміжок лягає в день серединою з поправкою і не виходить за власний верх, поки історії немає', () => {
  const at = (from: number, to: number) => f(new Kit(), rough(from, to)).min
  assert.deepEqual([at(15, 30), at(30, 60), at(60, 120), at(60, 180), at(120, 240), at(240, 480)], [30, 55, 120, 150, 225, 480])
  assert.deepEqual([midOf({ from: 60, to: 180 }), midOf({ from: 30, to: 60 })], [105, 40])
})

test('ширший проміжок дає більший розкид, але не більший за «не знаю»', () => {
  const k = new Kit(), wide = (set: object) => { const x = f(k, set); return x.high / x.low }
  assert.ok(wide(rough(60, 180)) > wide(rough(60, 120)) * 1.2)
  assert.ok(wide(rough(15, 480)) <= wide({ estimateMin: null }) * 1.05)
  assert.ok(wide(rough(60, 75)) >= wide({}) * 0.95, 'вузький проміжок не робить програму певнішою, ніж дозволяє історія')
})

test('число й проміжок не сперечаються: змінили число окремо, проміжок уже нічого не означає', () => {
  const k = new Kit(), id = k.card('Звіт', rough(60, 180))
  assert.deepEqual(roughOf(k.c(id)), { from: 60, to: 180 })
  k.do([{ table: 'cards', id, set: { estimateMin: 30 } }]) // так пише давніша версія програми
  assert.equal(roughOf(k.c(id)), null)
  assert.equal(forecastOf(k.v, k.c(id)).min, 40)
  assert.deepEqual(estimated({ from: 90, to: 90 }), estimated(90))
  assert.deepEqual(estimated({ from: 180, to: 60 }), rough(60, 180))
  assert.equal(roughOf({ ...k.c(id), ...rough(60, 180), timebox: true }), null)
})

test('широкий проміжок учить поправку слабше, ніж точне число', () => {
  const learn = (set: object, actual: number) => { const k = new Kit(); past(k, 6, 1, { actualMin: actual, ...set }); return f(k).min }
  const exact = learn({ estimateMin: 105 }, 420), wide = learn(rough(60, 180), 420), narrow = learn(rough(85, 130), 420)
  assert.ok(exact >= 150 && wide > 90 && wide < exact, `${exact} ${wide}`)
  assert.equal(narrow, exact)
})

test('хто завжди каже проміжками й завжди занизько, за місяць отримує чесну міру', () => {
  const k = new Kit(), r = rng(11), off: number[] = []
  for (let i = 0; i < 60; i++) {
    k.wait(60)
    const low = [15, 30, 60, 120][Math.floor(r() * 4)]!, range = { from: low, to: low * (r() < 0.5 ? 2 : 3) }
    const id = k.card(`Р${i}`, estimated(range)), said = forecastOf(k.v, k.c(id)).min, truth = Math.sqrt(range.from * range.to) * 1.9 * Math.exp(0.4 * gauss(r))
    if (i >= 30) off.push(Math.log(truth / said))
    k.do([{ table: 'cards', id, set: { state: 'done', doneAt: k.now.at, doneDay: '2026-03-02', actualMin: Math.round(truth), actualFrom: 'timer', shownMin: said } }])
  }
  const mid = off.sort((a, b) => a - b)[Math.floor(off.length / 2)]!
  assert.ok(Math.abs(mid) < 0.2, `медіана похибки ${mid.toFixed(2)}`)
})

test('повторювана справа забирає проміжок із собою, менша версія його скидає', () => {
  const k = new Kit(), id = k.card('Прибирання', { ...rough(30, 60), repeat: { everyDays: 7, from: 'done' } })
  k.do(finish(k.v, id, { min: 50 })!.changes)
  const next = Object.values(k.world.cards).find(c => c.id !== id)!
  assert.deepEqual(roughOf(next), { from: 30, to: 60 })
  k.do(smaller(k.v, next.id))
  assert.deepEqual([k.c(next.id).estimateMin, k.c(next.id).estimateRange], [30, null])
})
