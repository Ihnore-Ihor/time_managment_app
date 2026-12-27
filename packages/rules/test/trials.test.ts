/** Те, що знайшли випробування важкими днями. Подробиці: research/stress/README.md */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  accept, addDays, canFire, capacityOf, closeDay, coldStart, deadlines, finish, forecastOf, goalDates, instantOf, isEasy, kindOf, LIMITS, lowPower, noteDone, openDay,
  opponent, place, placeMany, proposeDay, returnsOf, reviewList, rhythm, setCare, setFree, setHours, setStrict, setToday, start, stop, STRICT, stuckToAsk, suggestTune, weekHours, welcome,
} from '../src/index.ts'
import { Kit } from './kit.ts'

const MON = '2026-03-02'
const closed = (k: Kit, day: string, min: number, set = {}) =>
  k.card('Колишня', { state: 'done', doneDay: day, doneAt: instantOf(day, 600, k.now.zone, 240), actualMin: min, actualFrom: 'timer', shownMin: min, ...set })

test('строк зранку: сам день строку не рахується як робочий, а «впритул» кажуть заздалегідь', () => {
  const k = new Kit('2026-03-06')
  for (let i = 0; i < 3; i++) k.card(`Частина ${i}`, { estimateMin: 60, due: '2026-03-09' })
  const [r] = deadlines(k.v)
  assert.equal(r!.haveMin, 240) // лише п'ятниця: вихідні й сам понеділок не рахуються
  assert.equal(opponent(k.v, { at: 'open' })?.kind, 'deadline')
  const t = new Kit('2026-03-05')
  for (let i = 0; i < 4; i++) t.card(`Частина ${i}`, { estimateMin: 60, due: '2026-03-09' })
  assert.equal(deadlines(t.v)[0]!.state, 'tight')
  assert.equal(opponent(t.v, { at: 'open' })?.kind, 'tight')
})

test('третя важка справа пропонується лише тоді, коли строк уже пече', () => {
  const calm = new Kit(MON)
  for (let i = 0; i < 4; i++) calm.card(`Важка ${i}`, { type: 'craft', estimateMin: 30 })
  assert.equal(proposeDay(calm.v).length, 2)
  const hot = new Kit(MON)
  for (let i = 0; i < 4; i++) hot.card(`Важка ${i}`, { type: 'craft', estimateMin: 30, due: addDays(MON, 1) })
  assert.ok(proposeDay(hot.v).length >= 3)
  hot.do(accept(hot.v, proposeDay(hot.v)))
  assert.ok(capacityOf(hot.v).min >= hot.v.byDay.get(MON)!.length * 30)
})

test('48 годин на тиждень діють і тоді, коли вся робота всередині програми', () => {
  const k = new Kit(MON, 540, { free: [960, 960, 960, 960, 960, 960, 960] })
  const week = Array.from({ length: 6 }, (_, i) => capacityOf(k.v, addDays(MON, i)).min).reduce((a, b) => a + b)
  assert.ok(week <= 2880 + 15, String(week))
  assert.equal(capacityOf(k.v).parts[0]!.why, 'max')
})

test('змінний графік: вихідні там, де їх назвали, а не в суботу; вільний день не менший за вихідний', () => {
  const shifts = { from: MON, days: [{ free: 60, outside: 720 }, { free: 120, outside: 240 }, { free: 180, outside: 480 }, { free: 300, outside: 0 }, { free: 0, outside: 0 }] }
  const k = new Kit(MON, 1260, { shifts })
  assert.deepEqual([0, 1, 4, 5, 9].map(i => kindOf(k.v, addDays(MON, i))), ['work', 'work', 'rest', 'work', 'rest'])
  assert.equal(capacityOf(k.v, addDays(MON, 5)).min, capacityOf(k.v, MON).min)
  assert.ok(capacityOf(k.v, addDays(MON, 3)).min >= 120)
  assert.equal(kindOf(k.v, addDays(MON, -1)), 'rest') // цикл рахується і назад
})

test('кілька порожніх днів поспіль: пропозиція маленька, легке перше, без запитань', () => {
  const k = new Kit(MON)
  const cup = k.card('Чашки', { type: 'routine', estimateMin: 15 })
  k.card('Звіт', { type: 'craft', estimateMin: 120 })
  k.card('Лист', { type: 'talk', estimateMin: 30 })
  k.open(addDays(MON, 1)).open(addDays(MON, 2))
  assert.equal(coldStart(k.v), true)
  const p = proposeDay(k.v)
  assert.equal(p[0]!.cardId, cup)
  assert.ok(p.length === 2 && p.reduce((t, x) => t + x.costMin, 0) <= 60)
  assert.equal(opponent(k.v, { at: 'open' }), null)
  k.do(noteDone(k.v, 'Дрібниця', 5, k.id))
  assert.equal(coldStart(k.v), false)
})

test('справу почали з таймером, а закрили без нього: поправка не вчиться, що все швидко', () => {
  const k = new Kit(MON)
  const id = k.card('Довга', { estimateMin: 180 })
  k.run(id).wait(40); k.do(stop(k.v)); k.wait(180)
  const f = finish(k.v, id)!
  assert.equal(f.verdict, 'unknown')
  k.do(f.changes)
  assert.equal(k.v.history.known, 0)
  assert.equal(k.v.worked.get(MON), f.shownMin) // день вважає, що решту прогнозу зроблено
  // Зупинив і за хвилину закрив: це справжній час.
  const b = k.card('Швидка', { estimateMin: 60 })
  k.run(b).wait(20); k.do(stop(k.v)); k.wait(1)
  assert.equal(finish(k.v, b)!.actualMin, 20)
})

test('дрібне до 15 хвилин показується як є, поки історія не скаже іншого', () => {
  const k = new Kit(MON)
  const small = k.card('Дрібна', { estimateMin: 15 })
  assert.equal(forecastOf(k.v, k.c(small)).min, 15)
  for (let i = 1; i <= 12; i++) closed(k, addDays(MON, -i), 45, { estimateMin: 15 })
  assert.ok(forecastOf(k.v, k.c(small)).min >= 30)
  const hour = k.card('Година', { estimateMin: 60 })
  assert.equal(forecastOf(k.v, k.c(hour)).min, 90) // велике від дрібного не вчиться: старт 1,4
})

test('багато справ одразу: лягає, що влазить, решта без жодного запитання лишається на місці', () => {
  const k = new Kit(MON)
  const ids = Array.from({ length: 14 }, (_, i) => k.card(`Ідея ${i}`, { estimateMin: 60, due: i === 13 ? MON : null }))
  const r = placeMany(k.v, [...ids, 'немає'])
  k.do(r.changes)
  assert.equal(r.placed[0], ids[13]) // строк сьогодні перший
  assert.equal(r.placed.length + r.rest.length, 15)
  assert.ok(k.v.byDay.get(MON)!.length === r.placed.length && r.placed.length >= 2)
})

test('порада зменшити межу звучить лише тоді, коли планів було багато, а не просто мало справ', () => {
  for (const [est, want] of [[45, null], [240, 'lower']] as const) {
    const k = new Kit(MON)
    for (let i = 0; i < 12; i++) {
      const day = addDays(MON, i)
      k.open(day)
      if (capacityOf(k.v).kind !== 'work') continue
      const id = k.card(`Справа ${i}`, { estimateMin: est, timebox: true })
      k.do(accept(k.v, [{ cardId: id, portionMin: null, costMin: est, why: 'any' }]))
      k.run(id).wait(45); k.do(finish(k.v, id)!.changes)
    }
    k.open(addDays(MON, 14))
    assert.equal(suggestTune(k.v)?.kind ?? null, want)
  }
})

test('порада про метр називає лише ті години, які людина й сама може вибрати', () => {
  // Скільки щодня зроблено запланованого, скільки прилетіло збоку, звичні години, чого чекати.
  for (const [own, extra, free, want] of [[45, 0, 360, 'lower'], [250, 0, 360, 'raise'], [240, 0, 345, 'raise'], [120, 65, 360, 'reserve'], [130, 80, 300, 'reserve']] as const) {
    const k = new Kit(MON, 540, { free: [free, free, free, free, free, 0, 0] })
    for (let i = 0; i < 12; i++) {
      k.open(addDays(MON, i))
      if (capacityOf(k.v).kind !== 'work') continue
      const id = k.card(`Справа ${i}`, { estimateMin: want === 'lower' ? 240 : own, timebox: true })
      k.do(accept(k.v, [{ cardId: id, portionMin: null, costMin: own, why: 'any' }]))
      k.run(id).wait(own); k.do(finish(k.v, id)!.changes)
      if (extra) k.wait(1).do(noteDone(k.v, 'Збоку', extra, k.id))
    }
    k.open(addDays(MON, 14))
    const t = suggestTune(k.v)
    assert.equal(t?.kind, want, `${own}+${extra} з ${free}`)
    assert.ok(t && 'free' in t && t.free % LIMITS.freeStep === 0 && (want === 'raise' ? t.free > free : t.free < free), JSON.stringify(t))
  }
})

test('чотири тижні поспіль вичерпано запас: одне запитання про межу чи обсяг', () => {
  const k = new Kit('2026-03-30')
  for (let w = 1; w <= 4; w++) for (const d of [0, 2]) closed(k, addDays('2026-03-30', -7 * w + d), 290)
  assert.deepEqual(suggestTune(k.v), { kind: 'overrun', weeks: 4 })
})

test('суворість: м’яка лише нагадує, міцна не лишає винятків, увечері замок не послаблюють', () => {
  const k = new Kit(MON)
  const a = k.card('Робота'), b = k.card('Ще')
  closed(k, MON, 310)
  assert.equal(start(k.v, a, k.id).ok, false)
  assert.deepEqual(setStrict(k.v, 'soft'), [])
  k.do(setStrict(k.v, 'hard'))
  assert.equal(canFire(k.v), false)
  assert.equal(capacityOf(k.v).ceil, capacityOf(k.v).min)
  k.open(addDays(MON, 1)); k.do(setStrict(k.v, 'soft'))
  assert.equal(k.world.me.tune.blockAt, STRICT.soft.blockAt)
  closed(k, k.v.day, 400)
  assert.equal(start(k.v, b, k.id).ok, true)
})

test('повторювана має норму із запасом, а не серію', () => {
  const k = new Kit(MON)
  const daily = { everyDays: 1, from: 'calendar' } as const
  let id = k.card('Рух', { repeat: daily, due: MON, estimateMin: 15 })
  for (const d of [0, 1, 3, 4, 6]) {
    k.open(addDays(MON, d))
    k.do(finish(k.v, id)!.changes)
    id = Object.values(k.world.cards).find(c => c.state === 'sleeping')!.id
  }
  assert.deepEqual(rhythm(k.v, id), { done: 5, enough: 5, spare: 2 })
  assert.equal(rhythm(k.v, closed(k, MON, 5)), null)
})

test('пропущена повторювана не стає боргом: ні в огляді, ні після перерви', () => {
  const k = new Kit(MON)
  k.card('Полив', { repeat: { everyDays: 2, from: 'calendar' }, due: addDays(MON, 1), estimateMin: 15 })
  k.open(addDays(MON, 9))
  assert.deepEqual([welcome(k.v)!.passed, reviewList(k.v)], [[], []])
})

test('ціль показує дві дати, коли є з чого рахувати, і мовчить, поки рано', () => {
  const k = new Kit(MON)
  const { goal, dirs } = k.goal('Курс')
  for (let i = 0; i < 6; i++) k.card(`Далі ${i}`, { directionId: dirs[0]!, estimateMin: 60 })
  assert.equal(goalDates(k.v, goal), null)
  for (let i = 1; i <= 8; i++) closed(k, addDays(MON, -2 * i), 80, { directionId: dirs[0]!, estimateMin: 60 })
  const g = goalDates(k.v, goal)!
  assert.ok(g.likely > MON && g.safe > g.likely)
  assert.ok(g.safe < addDays(MON, 60))
})

test('змучена середа: сім обіцянок', () => {
  const k = new Kit('2026-03-04', 1000)
  // 1. Записати справу можна самою назвою. 2. Почати: один дотик, без планування дня.
  const id = k.card('Чай')
  const s = start(k.v, id, k.id)
  assert.ok(s.ok)
  // 3. Закрити: один дотик, без жодної відповіді.
  k.do(s.changes).wait(10); k.do(finish(k.v, id)!.changes)
  // 4. День без планування рахується так само.
  assert.equal(k.v.worked.get('2026-03-04'), 10)
  // 5. «Мало сил» лишає тільки легке.
  k.card('Важке', { type: 'craft', estimateMin: 120 }); k.card('Легке', { type: 'routine', estimateMin: 15 })
  const low = lowPower(k.v)
  k.do(low.changes)
  assert.ok(low.picks.length > 0 && low.picks.every(p => isEasy(k.v, k.c(p.cardId))))
  assert.equal(opponent(k.v, { at: 'open' }), null)
  // 6. Закрити день можна будь-коли. 7. Пропущений тиждень не стає купою.
  k.do(closeDay(k.v).changes).to('2026-03-12')
  k.do(openDay(k.v))
  assert.ok(welcome(k.v)!.three.length <= 3)
  assert.equal(stuckToAsk(k.v), null)
  assert.ok(Object.values(k.world.cards).every(c => returnsOf(k.v, c) === 0))
})

test('вечірні двері: підняти сьогоднішню межу після роботи не вдається жодним шляхом', () => {
  const k = new Kit(MON)
  closed(k, MON, 200)
  const was = capacityOf(k.v).min
  for (const c of [setToday(k.v, 900), setFree(k.v, 900), setStrict(k.v, 'soft')]) {
    const t = new Kit(MON); t.world = k.world; t.now = k.now; t.do(c)
    assert.ok(capacityOf(t.v).min <= was)
  }
  void place
})

test('побут не з’їдає місце цілей: межа робочих годин його не стосується, лише вільний час', () => {
  // Офіс 8 годин, увечері вільно 5: під план 3,5 год, з них на роботу лишається менше.
  const k = new Kit(MON, 1080, { free: [300, 300, 300, 300, 300, 0, 0], outside: [480, 480, 480, 480, 480, 0, 0] })
  const { dirs: home } = k.goal('Дім'); const { dirs: own } = k.goal('Своє')
  k.do([{ table: 'goals', id: k.world.directions[home[0]!]!.goalId, set: { kind: 'base' } }])
  const cap = capacityOf(k.v)
  assert.deepEqual([cap.min, cap.homeMin], [95, 115])
  const wash = k.card('Прання й вечеря', { directionId: home[0]!, estimateMin: 90, timebox: true })
  const work = k.card('Курс', { directionId: own[0]!, estimateMin: 90, timebox: true })
  assert.ok(place(k.v, wash).ok)
  k.do(place(k.v, wash).ok ? accept(k.v, [{ cardId: wash, portionMin: null, costMin: 90, why: 'any' }]) : [])
  assert.equal(place(k.v, work).ok, true)
  // Обидві зроблено: перепрацювання немає, у години тижня йде лише курс.
  k.do(accept(k.v, [{ cardId: work, portionMin: null, costMin: 90, why: 'any' }]))
  for (const id of [wash, work]) { k.run(id).wait(90); k.do(finish(k.v, id)!.changes) }
  assert.equal(closeDay(k.v).end.calm, true)
  assert.equal(weekHours(k.v).min, 5 * 480 + 90)
  // Понад робочу межу курсу вже не можна, а посуд іще можна.
  const more = k.card('Ще курс', { directionId: own[0]!, estimateMin: 60 })
  const dish = k.card('Посуд', { directionId: home[0]!, estimateMin: 20, timebox: true })
  assert.deepEqual([place(k.v, more).ok, place(k.v, dish).ok], [false, true])
})

test('прибирання в неділю: чотири години побуту без жодного запитання, роботи лише дві', () => {
  const k = new Kit('2026-03-08')
  const { goal, dirs } = k.goal('Дім')
  k.do([{ table: 'goals', id: goal, set: { kind: 'base' } }])
  for (let i = 0; i < 4; i++) k.card(`Кімната ${i}`, { directionId: dirs[0]!, estimateMin: 60, timebox: true })
  const all = placeMany(k.v, Object.keys(k.world.cards))
  assert.equal(all.placed.length, 4)
  k.do(all.changes)
  const fifth = k.card('П’ята', { directionId: dirs[0]!, estimateMin: 60, timebox: true })
  assert.equal(place(k.v, fifth).ok, false)
})

test('багато догляду вдома: робоча стеля тижня стає сорок годин', () => {
  const k = new Kit(MON, 540, { free: Array(7).fill(300), outside: [360, 360, 360, 360, 360, 0, 0] })
  const was = capacityOf(k.v).min
  k.do(setCare(k.v, true))
  assert.ok(capacityOf(k.v).min < was)
  k.do(setCare(k.v, false))
  assert.equal(capacityOf(k.v).min, was)
})

test('графік посеред дня: сьогоднішній метр довшим не стане, завтрашній уже новий', () => {
  const k = new Kit(MON, 540, { free: [240, 240, 240, 240, 240, 0, 0] }), id = k.card('Справа', { estimateMin: 60 })
  k.do(setHours(k.v, { free: Array(7).fill(300) }))
  assert.equal(capacityOf(k.v).min, 210, 'до початку роботи діє одразу')
  k.run(id).wait(20)
  k.do(setHours(k.v, { free: Array(7).fill(600) }))
  assert.equal(capacityOf(k.v).min, 210)
  assert.ok(capacityOf(k.v, addDays(MON, 1)).min > 210)
  k.do([{ table: 'days', id: MON, set: { free: null, outside: null } }]).do(setHours(k.v, { free: Array(7).fill(120) }))
  assert.equal(capacityOf(k.v).min, 85, 'вкоротити можна будь-коли')
})

test('змінний графік: два дні роботи, два вдома', () => {
  const k = new Kit(MON, 540, { free: Array(7).fill(300) }), on = { free: 60, outside: 600 }, off = { free: 300, outside: 0 }
  k.do(setHours(k.v, { shifts: { from: MON, days: [on, on, off, off] } }))
  const mins = [0, 1, 2, 3, 4, 5].map(i => capacityOf(k.v, addDays(MON, i)).min)
  assert.deepEqual(mins, [40, 40, 210, 210, 40, 40], 'у день зміни лишається тільки дрібне')
})
