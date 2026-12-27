import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addDays, ageOf, canWake, cleanStart, cut, dayState, deadlines, dropDates, finish, goalState, joinBack, keep, letGo, liveCards, LIMITS, noteDone,
  openDay, opponent, place, proposeDay, reopen, restore, setEvent, restUntil, returnsOf, reviewList, said, setFocus, sleep, smaller, stageOf, stuckBecause, stuckMap, stuckToAsk,
  suggestTune, takeOffDays, undo, waitFor, weekHours, weekState, welcome,
} from '../src/index.ts'
import { Kit } from './kit.ts'

const MON = '2026-03-02'
const put = (k: Kit, id: string, ask = {}) => { const r = place(k.v, id, ask); assert.ok(r.ok, JSON.stringify(r)); k.do(r.changes) }

test('картці досить назви, і вона вже корисна', () => {
  const k = new Kit(MON)
  const id = k.card('Щось')
  assert.equal(proposeDay(k.v)[0]!.cardId, id)
  put(k, id)
  k.do(finish(k.v, id)!.changes)
  assert.equal(k.c(id).actualMin, null)
  assert.equal(finish(k.v, id), null, 'двічі не закривається')
})

test('відповідь одним дотиком рахується від побаченого прогнозу', () => {
  const k = new Kit(MON)
  const id = k.card('Звіт', { estimateMin: 60 })
  const r = finish(k.v, id, { said: 'more' })!
  assert.deepEqual([r.shownMin, r.actualMin, r.verdict], [90, 135, 'longer'])
})

test('людина оцінила точніше за програму, і це визнано', () => {
  const k = new Kit(MON)
  const id = k.card('Лист', { estimateMin: 60 })
  k.run(id).wait(58)
  const r = finish(k.v, id)!
  assert.ok(r.playerWon)
  assert.equal(opponent(k.v, { at: 'finished', result: r, cardId: id })?.kind, 'admit')
})

test('розріз: частини ділять оцінку, успадковують ціль і строк, перша стає на місце цілої', () => {
  const k = new Kit(MON)
  const { dirs } = k.goal('Навчання')
  const id = k.card('Лабораторна', { estimateMin: 120, directionId: dirs[0]!, due: '2026-03-06' })
  put(k, id)
  const r = cut(k.v, id, [{ title: 'Дізнатись' }, { title: 'Зробити' }, { title: 'Здати' }, { title: ' ' }], k.id)!
  k.do(r.changes)
  assert.equal(r.as, 'stack')
  assert.equal(k.c(id).state, 'split')
  assert.deepEqual(r.partIds.map(p => [k.c(p).estimateMin, k.c(p).due, k.c(p).directionId]), Array(3).fill([40, '2026-03-06', dirs[0]]))
  assert.deepEqual(dayState(k.v).cards.map(c => c.cardId), [r.partIds[0]])
  for (const p of r.partIds) k.do(finish(k.v, p)!.changes)
  assert.equal(k.c(id).doneDay, MON, 'ціла закрилась сама')
})

test('велика розрізана справа стає напрямком цілі; складається назад, поки нічого не закрито', () => {
  const k = new Kit(MON)
  const { goal, dirs } = k.goal('Диплом')
  const id = k.card('Розділ', { estimateMin: 600, directionId: dirs[0]! })
  const r = cut(k.v, id, [{ title: 'А', min: 240 }, { title: 'Б', min: 240 }, { title: 'В', min: 120 }], k.id)!
  k.do(r.changes)
  assert.equal(r.as, 'direction')
  assert.equal(goalState(k.v, goal)!.directions.length, 2)
  k.do(joinBack(k.v, id))
  assert.equal(k.c(id).state, 'open')
  assert.equal(liveCards(k.v).length, 1)
})

test('задрібне стає переліком, а не картками, і без штрафу', () => {
  const k = new Kit(MON)
  const id = k.card('Кава', { estimateMin: 15 })
  const r = cut(k.v, id, [{ title: 'Вода', min: 2 }, { title: 'Зерно', min: 3 }, { title: 'Чашка', min: 1 }], k.id)!
  k.do(r.changes)
  assert.equal(r.as, 'checks')
  assert.equal(k.c(id).checks.length, 3)
  assert.equal(k.c(id).state, 'open')
})

test('вік рахується лише за дні присутності: перерва додає щонайбільше три дні', () => {
  const k = new Kit(MON)
  const id = k.card('Стара думка', { estimateMin: 30 })
  for (let i = 1; i <= 13; i++) k.open(addDays(MON, i))
  assert.deepEqual([ageOf(k.v, k.c(id)), stageOf(k.v, k.c(id))], [13, 'fresh'])
  k.open(addDays(MON, 60))
  assert.deepEqual([ageOf(k.v, k.c(id)), stageOf(k.v, k.c(id))], [16, 'faded'])
  for (let i = 61; i <= 74; i++) k.open(addDays(MON, i))
  assert.equal(stageOf(k.v, k.c(id)), 'stale')
  assert.equal(proposeDay(k.v).length, 0)
  assert.equal(k.c(id).state, 'open', 'ніщо не зникає саме')
  k.do(keep(k.v, id))
  assert.equal(stageOf(k.v, k.c(id)), 'fresh')
})

test('строк, «чекаю» і сон не старіють; у свій день картка повертається сама', () => {
  const k = new Kit(MON)
  const due = k.card('Податки', { due: addDays(MON, 90) })
  const w = k.card('Відповідь від банку')
  const s = k.card('Колись')
  k.do(waitFor(k.v, w, addDays(MON, 35))).do(sleep(k.v, s))
  for (let i = 1; i <= 34; i++) k.open(addDays(MON, i))
  assert.deepEqual([due, w, s].map(id => stageOf(k.v, k.c(id))), ['fresh', 'fresh', 'fresh'])
  assert.deepEqual(liveCards(k.v).map(c => c.id), [due])
  k.open(addDays(MON, 35))
  assert.deepEqual(liveCards(k.v).map(c => c.id), [due, w])
})

test('повернення після двох тижнів: три справи, без боргу; дрібна перерва екрана не показує', () => {
  const k = new Kit(MON)
  for (let i = 0; i < 9; i++) k.card(`Справа ${i}`, { estimateMin: 30 })
  k.card('Строк минув', { estimateMin: 30, due: addDays(MON, 5) })
  k.open(addDays(MON, 3))
  assert.equal(welcome(k.v), null)
  k.open(addDays(MON, 18))
  const w = welcome(k.v)!
  assert.deepEqual([w.away, w.three.length, w.passed.length], [14, 3, 1])
  const before = k.world
  const clean = cleanStart(k.v)
  k.do(clean)
  assert.equal(liveCards(k.v).length, 0)
  k.do(undo(before, clean))
  assert.equal(liveCards(k.v).length, 10)
  k.do(dropDates(k.v, w.passed))
  assert.equal(reviewList(k.v).length, 0)
})

test('хвороба наперед: межа крихітна, пропозицій нуль, строки названо', () => {
  const k = new Kit(MON)
  const id = k.card('Здати', { due: addDays(MON, 2), estimateMin: 60 })
  put(k, id)
  const r = takeOffDays(k.v, MON, addDays(MON, 3))
  k.do(r.changes)
  assert.deepEqual(r.due, [id])
  assert.equal(proposeDay(k.v).length, 0)
  assert.equal(opponent(k.v, { at: 'open' }), null)
  assert.equal(returnsOf(k.v, k.c(id)), 0)
})

test('повторювана: пропущені рази не накопичуються, id однаковий на двох пристроях', () => {
  const k = new Kit(MON)
  const id = k.card('Полити квіти', { estimateMin: 15, due: MON, repeat: { everyDays: 7, from: 'calendar' } })
  k.open(addDays(MON, 24))
  const a = finish(k.v, id)!.changes
  assert.deepEqual(a, finish(k.v, id)!.changes)
  k.do(a)
  const next = Object.values(k.world.cards).filter(c => c.state !== 'done')
  assert.deepEqual(next.map(c => [c.id, c.due]), [[`${id}~2026-03-30`, '2026-03-30']])
  // другий пристрій закрив її в інший день
  k.do([{ table: 'cards', id: `${id}~2026-04-06`, set: { ...k.c(`${id}~2026-03-30`), id: `${id}~2026-04-06`, due: '2026-04-06' } }])
  k.do(openDay(k.v))
  assert.deepEqual(Object.values(k.world.cards).filter(c => c.state === 'sleeping').map(c => c.due), ['2026-04-06'])
})

test('менша версія, відпустити, повернути', () => {
  const k = new Kit(MON)
  const id = k.card('Прибрати все', { estimateMin: 120 })
  k.do(smaller(k.v, id, 'Прибрати стіл'))
  assert.deepEqual([k.c(id).title, k.c(id).estimateMin], ['Прибрати стіл', 60])
  put(k, id)
  k.do(letGo(k.v, id))
  assert.equal(dayState(k.v).loadMin, 0)
  k.do(restore(k.v, id))
  assert.equal(liveCards(k.v).length, 1)
})

test('питання «чому буксує» лише після трьох справжніх повернень, раз на день, і не в утомі', () => {
  const k = new Kit(MON)
  const id = k.card('Написати ректору', { estimateMin: 30 })
  for (let i = 0; i < 3; i++) {
    k.open(addDays(MON, i))
    put(k, id)
    k.do(noteDone(k.v, 'Інше', 30, k.id))
    assert.equal(stuckToAsk(k.v), null)
  }
  k.open(addDays(MON, 3)).do(openDay(k.v))
  assert.equal(stuckToAsk(k.v), id)
  assert.equal(opponent(k.v, { at: 'open' })?.kind, 'again')
  const low = new Kit(MON); low.world = k.world; low.now = k.now
  low.do([{ table: 'days', id: k.v.day, set: { low: true } }])
  assert.equal(stuckToAsk(low.v), null)
  const r = stuckBecause(k.v, id, 'unclear')
  assert.equal(r.next, 'firstStep')
  k.do(r.changes)
  assert.equal(stuckToAsk(k.v), null)
  assert.deepEqual([stuckMap(k.v).total, stuckMap(k.v).main], [1, null])
})

test('строк попереду, а місця мало: видно за кілька днів, а не в останній', () => {
  const k = new Kit('2026-03-04')
  const { dirs } = k.goal('Курсова')
  for (let i = 0; i < 6; i++) k.card(`Розділ ${i}`, { estimateMin: 120, directionId: dirs[0]!, due: '2026-03-08' })
  const [r] = deadlines(k.v)
  assert.equal(r!.state, 'short')
  assert.ok(r!.shortMin > 120)
  assert.equal(opponent(k.v, { at: 'open' })?.kind, 'deadline')
})

test('порожній світ: жодна функція не падає і не пропонує зайвого', () => {
  const k = new Kit(MON)
  const v = k.v
  assert.deepEqual([deadlines(v), reviewList(v), suggestTune(v), welcome(v), stuckToAsk(v), restUntil(v)], [[], [], null, null, null, null])
  assert.deepEqual([weekState(v).activeDays, weekHours(v).level], [0, 'ok'])
  assert.equal(opponent(v, { at: 'open' }), null)
})

test('опонент: не більше двох реплік на день, та сама тема не частіше ніж раз на тиждень, три відмови вимикають', () => {
  const k = new Kit(MON)
  const id = k.card('Величезна', { estimateMin: 600 })
  put(k, id, { portionMin: 60 })
  const big = k.card('Ще більша', { estimateMin: 170 })
  k.do([{ table: 'me', id: 'me', set: { free: Array(7).fill(1400) } }])
  put(k, big)
  k.do([{ table: 'cards', id: big, set: { estimateMin: 200 } }])
  const m = opponent(k.v, { at: 'placed', cardId: big })!
  assert.equal(m.kind, 'monster')
  k.do(said(k.v, m))
  assert.equal(opponent(k.v, { at: 'placed', cardId: big }), null)
  k.do([{ table: 'me', id: 'me', set: { mute: true } }])
  assert.equal(opponent(k.v, { at: 'closed' }), null)
})

test('четверта активна ціль просить помінятись місцями', () => {
  const k = new Kit(MON)
  for (const t of ['А', 'Б', 'В']) k.goal(t)
  assert.deepEqual([canWake(k.v).ok, canWake(k.v).active.length], [false, LIMITS.activeGoals])
})

test('фокус тижня піднімає справи напрямку в пропозиціях', () => {
  const k = new Kit(MON)
  const { dirs } = k.goal('Ціль', ['Один', 'Два'])
  k.card('З першого', { directionId: dirs[0]!, estimateMin: 30 })
  const two = k.card('З другого', { directionId: dirs[1]!, estimateMin: 30 })
  k.do(setFocus(k.v, [dirs[1]!]))
  assert.deepEqual([proposeDay(k.v)[0]!.cardId, proposeDay(k.v)[0]!.why], [two, 'focus'])
})

test('записане «зробив щойно» з ритмом іде далі: наступний раз чекає свого дня', () => {
  const k = new Kit(MON)
  k.do(noteDone(k.v, 'Пробіжка', 30, k.id, { repeat: { everyDays: 2, from: 'done' } }))
  const [done, next] = Object.values(k.world.cards)
  assert.equal(done!.state, 'done')
  assert.deepEqual([next!.title, next!.state, next!.due], ['Пробіжка', 'sleeping', addDays(MON, 2)])
  assert.equal(Object.keys(k.world.cards).length, 2)
})

test('помилково закриту з ритму відкрили знов: вона не зникає вранці, а наступний раз не подвоюється', () => {
  const k = new Kit(MON)
  const id = k.card('Полити кактус', { repeat: { everyDays: 14, from: 'done' } })
  k.do(finish(k.v, id)!.changes)
  k.do(reopen(k.v, id))
  k.open(addDays(MON, 1))
  k.do(openDay(k.v))
  assert.deepEqual(liveCards(k.v).map(c => c.id), [id])
  k.do(finish(k.v, id)!.changes)
  assert.deepEqual(Object.values(k.world.cards).filter(c => c.state === 'sleeping').map(c => c.due), [addDays(MON, 15)])
})

test('розбуджена подія знов стоїть на своєму дні', () => {
  const k = new Kit(MON), day = addDays(MON, 1)
  const id = k.card('Стоматолог', { estimateMin: 60 })
  k.do(setEvent(k.v, id, { day, min: 840, roadMin: 0 }))
  k.do(sleep(k.v, id))
  assert.equal(dayState(k.v, day).loadMin, 0)
  k.do(restore(k.v, id))
  assert.deepEqual(dayState(k.v, day).cards.map(c => c.cardId), [id])
})
