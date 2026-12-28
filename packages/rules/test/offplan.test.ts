/** «Не за планом»: вилізли нові кроки, не вистачило часу, те й інше. Межа дня діє завжди, а решта не губиться. */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addDays, capacityOf, closeDay, dayState, finish, leftOf, loadOf, metToday, nextStep, offPlan, openDay, place, placementId, restDay, restGuess, restTo, setPace, spentOn, stop, timer, type NewStep, type OffThen,
} from '../src/index.ts'
import { Kit, rng } from './kit.ts'

const MON = '2026-03-02', TUE = '2026-03-03', WED = '2026-03-04'
const step = (title: string, min: number | null = null): NewStep => ({ title, min })
const put = (k: Kit, id: string, day = MON) => { const r = place(k.v, id, { day }); assert.ok(r.ok, `не лягло на ${day}`); k.do(r.changes) }
const say = (k: Kit, id: string, then: OffThen, steps: NewStep[] = [], rest?: number) => { const r = offPlan(k.v, id, { steps, rest: rest ?? restGuess(k.v, k.c(id)) + steps.reduce((s, x) => s + (x.min ?? 15), 0) }, then, k.id)!; assert.ok(r); k.do(r.changes); return r }
const on = (k: Kit, id: string, day: string) => k.world.placements[placementId(id, day)]?.offAt === null

test('вилізли нові кроки: вони в справі, часу більше, а таймер іде далі', () => {
  const k = new Kit(MON), id = k.card('Кран', { estimateMin: 60, checks: [{ id: 'a', title: 'Перекрити воду', done: true }] })
  put(k, id); k.run(id).wait(30)
  const was = leftOf(k.v, k.c(id)), r = say(k, id, 'go', [step('Купити прокладку', 30), step('Прибрати')])
  assert.deepEqual([r.bite, r.overMin, r.rest], [null, 0, null])
  assert.deepEqual(k.c(id).checks.map(c => [c.title, c.done]), [['Перекрити воду', true], ['Купити прокладку', false], ['Прибрати', false]])
  assert.equal(nextStep(k.c(id)), 'Купити прокладку')
  assert.equal(leftOf(k.v, k.c(id)), was + 45, 'пів години сказано, чверть години за крок без часу')
  assert.ok(timer(k.v), 'роботу не перервано')
  assert.equal(on(k, id, MON), true)
})

test('не вистачило часу: сьогодні важить лише зроблене, решта лягає на найближчий день із місцем', () => {
  const k = new Kit(MON), id = k.card('Звіт', { estimateMin: 90 })
  put(k, id); k.run(id).wait(60)
  const r = say(k, id, 'later', [], 45)
  assert.deepEqual(r.rest, { day: TUE, min: 45, whole: true })
  assert.equal(timer(k.v), null)
  assert.deepEqual([k.c(id).state, metToday(k.v, k.c(id)), dayState(k.v).loadMin], ['open', true, 60])
  assert.equal(restDay(k.v, id), TUE)
  k.do(closeDay(k.v).changes); k.open(TUE); k.do(openDay(k.v))
  assert.equal(on(k, id, TUE), true, 'вранці вона вже на аркуші')
  assert.equal(dayState(k.v).loadMin, 45)
  k.run(id).wait(45); k.do(stop(k.v)); k.do(finish(k.v, id)!.changes)
  assert.equal(k.c(id).actualMin, 105)
  assert.equal(k.c(id).estimateMin, 90, 'учиться програма на першій оцінці')
})

test('і нові кроки, і брак часу: решта на завтра разом із кроками', () => {
  const k = new Kit(MON), id = k.card('Кран', { estimateMin: 60 })
  put(k, id); k.run(id).wait(60)
  const r = say(k, id, 'later', [step('Купити прокладку', 30)], 60)
  assert.equal(r.rest!.day, TUE)
  assert.deepEqual([k.c(id).checks.length, leftOf(k.v, k.c(id)), spentOn(k.v, id, MON)], [1, 60, 60])
})

test('без таймера: зробленим рахуємо різницю, а нові кроки її не з’їдають', () => {
  const k = new Kit(MON), id = k.card('Звіт', { estimateMin: 120, timebox: true })
  put(k, id)
  assert.equal(restGuess(k.v, k.c(id)), 60)
  const r = say(k, id, 'later', [step('Додати графік', 30)], 90)
  assert.equal(r.worked, 60)
  assert.deepEqual([spentOn(k.v, id, MON), leftOf(k.v, k.c(id)), metToday(k.v, k.c(id))], [60, 90, true])
  assert.equal(k.c(id).timebox, false, '«рівно стільки й стоп» уже скінчилось')
})

test('до справи не дійшло: переїжджає вся, а сьогоднішній день вільний', () => {
  const k = new Kit(MON), id = k.card('Звіт', { estimateMin: 120, timebox: true })
  put(k, id)
  const r = say(k, id, 'later', [], 120)
  assert.deepEqual([r.worked, on(k, id, MON), on(k, id, TUE), dayState(k.v).loadMin], [0, false, true, 0])
})

test('решта вже не влазить у день: «роблю далі» бере лише стільки, скільки є місця', () => {
  const k = new Kit(MON), id = k.card('Звіт', { estimateMin: 60, timebox: true }), other = k.card('Лист', { estimateMin: 120, timebox: true })
  put(k, id); put(k, other); k.run(id).wait(60)
  const r = say(k, id, 'go', [step('Нова частина', 120)], 120), cap = capacityOf(k.v).min
  assert.equal(r.bite, 60)
  assert.ok(loadOf(k.v).loadMin <= cap + 5, `${loadOf(k.v).loadMin} із ${cap}`)
  assert.equal(timer(k.v)!.leftMin, 60, 'таймер скаже, коли місце скінчиться')
  k.wait(60)
  assert.equal(timer(k.v)!.signal, 'box')
})

test('до строку місця немає: справа чекає у воді, а не лягає після строку', () => {
  const k = new Kit(MON), id = k.card('Заявка', { estimateMin: 60, due: MON })
  put(k, id); k.run(id).wait(60)
  const r = say(k, id, 'later', [], 30)
  assert.deepEqual([r.rest, restDay(k.v, id), k.c(id).state], [null, null, 'open'])
})

test('дуже довга решта лягає шматком; потроху розходиться сама; подія й закрита справа сюди не потрапляють', () => {
  const k = new Kit(MON), id = k.card('Ремонт', { estimateMin: 60 })
  put(k, id); k.run(id).wait(60)
  const r = say(k, id, 'later', [step('Стіна', 600)], 600)
  assert.ok(r.rest && !r.rest.whole && r.rest.min >= 60 && r.rest.min <= capacityOf(k.v, r.rest.day).min + 5)
  const e = new Kit(MON), exam = e.card('Тест', { estimateMin: 600, due: '2026-03-10' })
  e.do(setPace(e.v, exam, { min: null, days: null })); put(e, exam); e.run(exam).wait(40)
  const s = say(e, exam, 'later', [step('Ще один розділ', 60)], 600)
  assert.deepEqual([s.rest!.day, restDay(e.v, exam)], [TUE, null], 'частку на завтра рахуємо завтра')
  assert.equal(offPlan(k.v, k.card('Лікар', { at: { day: WED, min: 600 } as never }), { steps: [], rest: 30 }, 'later', k.id), null)
  k.do(finish(k.v, id)!.changes)
  assert.equal(offPlan(k.v, id, { steps: [], rest: 30 }, 'go', k.id), null)
})

test('чверть години затягнулась на дві: це не забутий таймер, а несподівані кроки', () => {
  for (const then of ['go', 'later'] as const) {
    const k = new Kit(MON), id = k.card('Лампа', { estimateMin: 15 })
    put(k, id); k.run(id).wait(100)
    assert.equal(spentOn(k.v, id, MON), 15, 'доки людина мовчить, програма думає, що таймер забули')
    const r = say(k, id, then, [step('Замінити патрон', 30)], 45)
    assert.deepEqual([r.did, spentOn(k.v, id, MON)], [100, 100], then)
    assert.ok(Math.abs(leftOf(k.v, k.c(id)) - 45) <= 5)
    if (then === 'later') assert.ok(metToday(k.v, k.c(id)))
  }
})

test('решту можна покласти й потім, з рядка про зроблене', () => {
  const k = new Kit(MON), id = k.card('Звіт', { estimateMin: 90 })
  k.run(id).wait(60); say(k, id, 'note', [step('Висновки')], 30); k.do(stop(k.v))
  assert.equal(leftOf(k.v, k.c(id)), 30)
  const r = restTo(k.v, id)!
  k.do(r.changes); assert.equal(restDay(k.v, id), TUE)
})

test('навмання: кожна відповідь лишає день у межі, а сказане число на місці', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const r = rng(seed), k = new Kit(MON), pick = <T,>(l: readonly T[]): T => l[Math.floor(r() * l.length)]!
    const ids = Array.from({ length: 1 + Math.floor(r() * 4) }, (_, i) => k.card(`Справа ${i}`, { estimateMin: pick([15, 30, 60, 90, 120]), energy: pick([null, 'heavy', 'light'] as const), due: pick([null, null, MON, TUE, addDays(MON, 7)]) }))
    for (const id of ids) { const p = place(k.v, id); if (p.ok) k.do(p.changes) }
    const id = pick(ids.filter(id => on(k, id, MON)).concat(ids[0]!))
    if (r() < 0.6) k.run(id).wait(pick([5, 20, 60, 100]))
    const before = loadOf(k.v).loadMin, rest = pick([5, 15, 45, 90, 240, 700]), then = pick(['go', 'later'] as const), steps = r() < 0.5 ? [step('Нове', pick([null, 20, 60]))] : []
    const x = offPlan(k.v, id, { steps, rest }, then, k.id)!
    k.do(x.changes)
    const cap = capacityOf(k.v).min, load = loadOf(k.v).loadMin, where = `насіння ${seed}, ${then}, ще ${rest}`
    assert.ok(Math.abs(leftOf(k.v, k.c(id)) - rest) <= 7 || rest < 15 || rest > 240, `${where}: лишилось ${leftOf(k.v, k.c(id))}`)
    assert.equal(k.c(id).checks.length, steps.length, where)
    if (then === 'later') {
      assert.ok(load <= Math.max(before, cap + 5, x.did + before), `${where}: день поважчав до ${load}`)
      if (x.rest) { assert.ok(loadOf(k.v, x.rest.day).loadMin <= capacityOf(k.v, x.rest.day).min + 5, where); assert.ok(!k.c(id).due || x.rest.day <= k.c(id).due! || k.c(id).due! < MON, where) }
    } else if (x.bite) assert.ok(load <= cap + 5, `${where}: ${load} із ${cap}`)
  }
})

test('таймер щойно ввімкнули: зробленого не вигадуємо, а «решту потім» переносить усю справу й спиняє таймер', () => {
  const k = new Kit(MON), id = k.card('Лист', { estimateMin: 60 })
  put(k, id); k.run(id)
  const all = leftOf(k.v, k.c(id))
  assert.equal(restGuess(k.v, k.c(id)), all)
  const r = say(k, id, 'later')
  assert.deepEqual([r.did, r.rest?.day, timer(k.v), on(k, id, MON), on(k, id, TUE)], [0, TUE, null, false, true])
  assert.equal(leftOf(k.v, k.c(id)), all)
})
