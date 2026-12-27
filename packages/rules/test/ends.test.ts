/** Життя справи на межах: відсік прибрали, ритм розпиляли, закрите відкрили знову, ціль відпустили, чекання пішло колом. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addDays, anchorOf, canWaitOn, cut, finish, isLive, joinBack, letGo, openDay, place, placementId, releaseGoal, reopen, repeatOf, setEvent, sleep, surface, waitOn, woken,
  type Card,
} from '../src/index.ts'
import { Kit } from './kit.ts'

const MON = '2026-03-02'
const living = (k: Kit, root: string): Card[] => Object.values(k.world.cards).filter(c => c.id.split('~')[0] === root && ['open', 'waiting', 'sleeping'].includes(c.state))

test('справа з прибраного відсіку лишається кроком своєї цілі, а не чекає вічно', () => {
  const k = new Kit(), { goal, dirs } = k.goal('Город', ['Грядки', 'Паркан']), a = k.card('Пофарбувати паркан', { directionId: dirs[1]! })
  k.do([{ table: 'directions', id: dirs[1]!, set: { state: 'done' } }])
  const s = surface(k.v)
  assert.ok(s.up.includes(a))
  assert.equal(s.goals.get(goal), undefined)
})

test('розпиляли щотижневу справу: частини на цей раз, наступного разу вона знов ціла', () => {
  const k = new Kit(), id = k.card('Прибрати майстерню', { repeat: repeatOf({ days: [0] }), due: MON, estimateMin: 120 })
  k.do(cut(k.v, id, [{ title: 'Верстак', min: 60 }, { title: 'Підлога', min: 60 }], k.id)!.changes)
  const [next, ...more] = living(k, id)
  assert.equal(more.length, 0)
  assert.equal(next!.due, addDays(MON, 7))
  k.to(addDays(MON, 7)); k.do(openDay(k.v))
  assert.ok(isLive(k.world, k.c(next!.id), k.v.day), 'через тиждень ритм на місці')
})
test('розпиляли подію, що повторюється: наступна репетиція не зникає', () => {
  const k = new Kit(), id = k.card('Репетиція', { repeat: repeatOf({ days: [2] }), estimateMin: 120 })
  k.do(setEvent(k.v, id, { day: '2026-03-04', min: 1080, roadMin: 0 }))
  k.do(cut(k.v, id, [{ title: 'Розспівка', min: 30 }, { title: 'Прогін', min: 90 }], k.id)!.changes)
  assert.deepEqual(living(k, id).map(c => c.at!.day), ['2026-03-11'])
})
test('скласти розпиляне назад: ритм один, а не два', () => {
  const k = new Kit(), id = k.card('Прибрати майстерню', { repeat: repeatOf({ days: [0] }), due: MON, estimateMin: 120 })
  k.do(cut(k.v, id, [{ title: 'Верстак', min: 60 }, { title: 'Підлога', min: 60 }], k.id)!.changes)
  k.do(joinBack(k.v, id))
  assert.deepEqual(living(k, id).map(c => c.id), [id])
})

test('«Ще не зроблено» на повторюваній: цей раз лишається й наступного ранку', () => {
  const k = new Kit(), id = k.card('Полити розсаду', { repeat: repeatOf({ everyDays: 3 }) })
  k.do(finish(k.v, id)!.changes)
  k.do(reopen(k.v, id))
  assert.deepEqual(living(k, id).map(c => c.id), [id])
  k.to(addDays(MON, 1)); k.do(openDay(k.v))
  assert.equal(k.c(id).state, 'open')
})
test('другий раз того ж дня теж записується як зроблений', () => {
  for (const r of [repeatOf({ everyDays: 3 }), repeatOf({ times: 2 })]) {
    const k = new Kit(), id = k.card('Полити розсаду', { repeat: r })
    k.do(finish(k.v, id)!.changes)
    const next = living(k, id)[0]!.id
    k.do(finish(k.v, next)!.changes)
    assert.equal(k.c(next).state, 'done')
    assert.equal(living(k, id).length, 1, 'далі чекає рівно одна')
  }
})

test('відпущена ціль сходить з усіх аркушів', () => {
  const k = new Kit(), { goal, dirs } = k.goal('Город'), a = k.card('Скопати', { directionId: dirs[0]!, estimateMin: 30 }), day = addDays(MON, 1)
  const r = place(k.v, a, { day }); assert.ok(r.ok); k.do(r.changes)
  k.do(releaseGoal(k.v, goal))
  assert.notEqual(k.world.placements[placementId(a, day)]!.offAt, null)
  assert.equal(k.world.goals[goal]!.state, 'released')
})

test('чекала на справу відпущеної цілі: більше не чекає', () => {
  const k = new Kit(), { goal, dirs } = k.goal('Город'), a = k.card('Скопати', { directionId: dirs[0]! }), b = k.card('Повернути лопату')
  k.do(waitOn(k.v, b, { id: a }))
  assert.equal(isLive(k.world, k.c(b), MON), false)
  k.do(releaseGoal(k.v, goal))
  assert.ok(isLive(k.world, k.c(b), MON))
})

test('справа не чекає на власну ціль, і дві цілі не чекають одна на одну', () => {
  const k = new Kit(), a = k.goal('Город'), b = k.goal('Теплиця'), x = k.card('Купити насіння', { directionId: a.dirs[0]! }), y = k.card('Купити плівку', { directionId: b.dirs[0]! })
  assert.equal(canWaitOn(k.v, x, a.goal), false)
  assert.equal(canWaitOn(k.v, x, b.goal), true)
  k.do(waitOn(k.v, x, { id: b.goal }))
  assert.equal(canWaitOn(k.v, y, x), false, 'x чекає на ціль, у якій лежить y')
  assert.equal(canWaitOn(k.v, y, a.goal), false)
})

test('чекала на справу, яку розпиляли: дочекається її частин', () => {
  const k = new Kit(), a = k.card('Звіт', { estimateMin: 120 }), b = k.card('Відпочити')
  k.do(waitOn(k.v, b, { id: a }))
  const r = cut(k.v, a, [{ title: 'Чернетка', min: 60 }, { title: 'Чистовик', min: 60 }], k.id)!
  k.do(r.changes)
  assert.equal(isLive(k.world, k.c(b), MON), false)
  k.do(finish(k.v, r.partIds[0]!)!.changes); k.do(letGo(k.v, r.partIds[1]!))
  assert.ok(isLive(k.world, k.c(b), MON), 'друга частина виявилась зайвою, чекати вже нема чого')
})
test('усі частини відпустили: чекати більше нема на що', () => {
  const k = new Kit(), a = k.card('Звіт', { estimateMin: 120 }), b = k.card('Відпочити')
  k.do(waitOn(k.v, b, { id: a }))
  const r = cut(k.v, a, [{ title: 'Чернетка', min: 60 }, { title: 'Чистовик', min: 60 }], k.id)!
  k.do(r.changes)
  for (const id of r.partIds) k.do(letGo(k.v, id))
  assert.equal(anchorOf(k.world, k.c(b).when!, MON).gone, true)
  assert.ok(isLive(k.world, k.c(b), MON))
})
test('розпиляну подію перенесли: дата йде за частиною, а не за старим записом', () => {
  const k = new Kit(), a = k.card('Екзамен', { estimateMin: 120 }), b = k.card('Поїхати до моря')
  k.do(setEvent(k.v, a, { day: '2026-03-10', min: 600, roadMin: 0 })); k.do(waitOn(k.v, b, { id: a }))
  const r = cut(k.v, a, [{ title: 'Письмова', min: 60 }, { title: 'Усна', min: 60 }], k.id)!
  k.do(r.changes)
  k.do(setEvent(k.v, r.partIds[0]!, { day: '2026-03-12', min: 600, roadMin: 0 })); k.do(setEvent(k.v, r.partIds[1]!, { day: '2026-03-14', min: 600, roadMin: 0 }))
  assert.equal(anchorOf(k.world, k.c(b).when!, MON).day, '2026-03-14')
})

test('«Колись», якій дали строк або ритм, прокидається', () => {
  const k = new Kit(), id = k.card('Навчитись грати на укулеле')
  k.do(sleep(k.v, id, null))
  assert.deepEqual(woken(k.v, k.c(id), { due: '2026-03-20' }), { state: 'open' })
  assert.deepEqual(woken(k.v, k.c(id), { repeat: repeatOf({ days: [2] }), due: '2026-03-04' }), { until: '2026-03-04' })
  assert.deepEqual(woken(k.v, k.c(id), { repeat: repeatOf({ times: 2 }) }), { state: 'open' })
  assert.deepEqual(woken(k.v, k.c(id), { title: 'Укулеле' }), {})
})
