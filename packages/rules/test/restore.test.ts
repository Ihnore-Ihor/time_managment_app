/** «Повернути, як у файлі» і шлях назад. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addDays, apply, backTo, finish, goBack, look, openDay, place, setEvent, setFree, sleepGoal, spentOn, stop, takeOff, undo, wayBack, type Day, type View, type World } from '../src/index.ts'
import { Kit, rng } from './kit.ts'
import { crowd } from './crowd.ts'

const MON = '2026-03-02', TUE = '2026-03-03', WED = '2026-03-04', THU = '2026-03-05', FRI = '2026-03-06'
const on = (v: View, id: string, day: Day) => (v.byDay.get(day) ?? []).some(p => p.cardId === id && p.offAt === null)
const lay = (k: Kit, id: string, day: Day) => { const r = place(k.v, id, { day }); assert.ok(r.ok); k.do(r.changes) }

test('наплутане повертається: назва, стан, день, ціль; нове й прожите лишається', () => {
  const k = new Kit(MON), { goal, dirs } = k.goal('Відкрити пекарню')
  const oven = k.card('Вибрати піч', { directionId: dirs[0]!, estimateMin: 60, checks: [{ id: 'x', title: 'Обміряти кут', done: false }] }), flour = k.card('Замовити борошно', { estimateMin: 30 }), sign = k.card('Вивіска', { estimateMin: 30 })
  lay(k, flour, WED)
  const file = k.world

  k.open(TUE); k.do(openDay(k.v))
  k.run(sign).wait(20); k.do(stop(k.v))
  k.do([{ table: 'cards', id: oven, set: { title: 'піч???', estimateMin: 600, checks: [], due: FRI } }])
  k.do(finish(k.v, flour)!.changes); k.do(sleepGoal(k.v, goal))
  lay(k, sign, THU)
  k.do([{ table: 'days', id: FRI, set: { kind: 'off' } }]); k.do(setFree(k.v, [0, 0, 0, 0, 0, 0, 0]))
  const fresh = k.card('Записано після копії'), broken = k.world

  const back = backTo(k.v, file)
  k.do(back)
  assert.deepEqual([k.c(oven).title, k.c(oven).estimateMin, k.c(oven).due, k.c(oven).checks.length], ['Вибрати піч', 60, null, 1])
  assert.deepEqual([k.c(flour).state, k.c(flour).doneAt], ['open', null])
  assert.equal(k.world.goals[goal]!.state, 'active')
  assert.deepEqual(k.world.me.free, file.me.free)
  assert.ok(on(k.v, flour, WED), 'день із файла')
  assert.ok(!on(k.v, sign, THU), 'дня, якого у файлі не було, немає')
  assert.equal(k.world.days[FRI]!.kind, null)
  assert.equal(k.c(fresh).state, 'open')
  assert.equal(Math.round(spentOn(k.v, sign, TUE)), 20, 'відпрацьоване не зникає')
  assert.deepEqual(backTo(k.v, file), [], 'удруге міняти нема чого')

  // Шлях назад: усе, як було до повернення, а змінене відтоді лишається.
  const way = JSON.parse(JSON.stringify(wayBack(broken, back)))
  const all = apply(k.world, goBack(k.world, way))
  assert.deepEqual([all.cards[oven]!.title, all.cards[oven]!.due, all.cards[flour]!.state, all.goals[goal]!.state, all.days[FRI]!.kind], ['піч???', FRI, 'done', 'asleep', 'off'])
  assert.deepEqual(goBack(all, way), [], 'удруге нема куди')
  k.do([{ table: 'cards', id: oven, set: { title: 'Вибрати велику піч' } }])
  const some = apply(k.world, goBack(k.world, way))
  assert.deepEqual([some.cards[oven]!.title, some.cards[oven]!.estimateMin], ['Вибрати велику піч', 600])
})

test('ритм повертається до свого разу, а не роздвоюється; таймер спиняється', () => {
  const k = new Kit(MON), id = k.card('Протерти полиці', { repeat: { everyDays: 2, from: 'done' }, estimateMin: 20 }), other = k.card('Лист')
  const file = k.world
  k.do(finish(k.v, id)!.changes); k.run(other).wait(10)
  assert.equal(Object.values(k.world.cards).filter(c => c.repeat && c.state !== 'done').length, 1)
  k.do(backTo(k.v, file))
  assert.deepEqual(Object.values(k.world.cards).filter(c => c.repeat && c.state !== 'released').map(c => [c.id, c.state]), [[id, 'open']])
  assert.ok(Object.values(k.world.sessions).every(s => s.end !== null))
  k.do(openDay(k.v))
  assert.equal(k.c(id).state, 'open')
})

test('стара копія: минуле не ворушиться, а ритм і події одразу стають сьогоднішніми', () => {
  const k = new Kit(MON), lesson = k.card('Урок танго', { repeat: { everyDays: 7, from: 'calendar' } }), late = k.card('Розібрати шафу', { estimateMin: 30 })
  k.do(setEvent(k.v, lesson, { day: TUE, min: 1080, roadMin: 0 })); lay(k, late, MON)
  const file = k.world, today = addDays(MON, 15)
  k.open(today); k.do(openDay(k.v))
  const was = k.world.placements[`${late}@${MON}`]
  k.do([{ table: 'cards', id: lesson, set: { title: 'щось' } }])
  k.do(backTo(k.v, file))
  assert.equal(k.c(lesson).title, 'Урок танго')
  assert.ok(k.c(lesson).at!.day >= today)
  assert.deepEqual(k.world.placements[`${late}@${MON}`], was)
})

test('п’ять десятків справ і сотні випадкових змін: повернулось усе, і дорога назад сходиться', () => {
  const r = rng(7), start = new Kit('2026-12-21')
  start.do(crowd().changes); start.do(openDay(start.v))
  const file = start.world, ids = Object.keys(file.cards)
  for (let round = 0; round < 30; round++) {
    const k = new Kit('2026-12-21'); k.world = file
    if (round % 2) { k.open(addDays('2026-12-21', round)); k.do(openDay(k.v)) }
    for (let i = 0; i < 40; i++) {
      const id = ids[Math.floor(r() * ids.length)]!, what = Math.floor(r() * 6), day = addDays(k.v.day, Math.floor(r() * 5))
      if (what === 0) k.do([{ table: 'cards', id, set: { title: `x${i}`, due: day } }])
      if (what === 1) k.do(finish(k.v, id)?.changes ?? [])
      if (what === 2) { const p = place(k.v, id, { day }); if (p.ok) k.do(p.changes) }
      if (what === 3) k.do(takeOff(k.v, id, 'back', day))
      if (what === 4) k.do([{ table: 'cards', id, set: { state: 'released' } }])
      if (what === 5) k.do([{ table: 'goals', id: ['a', 'b', 'c', 'd', 'e'][i % 5]!, set: { state: i % 2 ? 'asleep' : 'active' } }])
    }
    const before = k.world, changes = backTo(k.v, file)
    k.do(changes)
    // Те саме, що дало б звичайне відкриття програми з цими справами того дня.
    const want = apply(file, openDay(look({ ...file, days: { ...file.days, [k.v.day]: { ...k.world.days[k.v.day]! } } }, k.now)))
    for (const id of ids) assert.deepEqual([k.c(id).title, k.c(id).state, k.c(id).due, k.c(id).at], [want.cards[id]!.title, want.cards[id]!.state, want.cards[id]!.due, want.cards[id]!.at], id)
    assert.deepEqual(Object.values(k.world.goals).map(g => g.state), Object.values(file.goals).map(g => g.state))
    const home: World = apply(k.world, goBack(k.world, wayBack(before, changes)))
    for (const id of ids) assert.deepEqual(home.cards[id], before.cards[id], id)
    assert.deepEqual(apply(k.world, undo(before, changes)).cards, home.cards)
  }
})
