import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  accept, apply, borrow, borrowDays, canFire, canSetToday, capacityOf, closeDay, dayBroke, dayState, finish, freeToday, laterDay, LIMITS, look, lowPower, noteDone, openDay, overOf,
  pickOne, place, placeMany, powerBack, pressing, proposeDay, returnsOf, setToday, start, stop, swap, undo, type Option, type Outcome, type World,
} from '../src/index.ts'
import { Kit } from './kit.ts'

const MON = '2026-03-02'
const put = (k: Kit, id: string, ask = {}) => {
  const r = place(k.v, id, ask)
  assert.ok(r.ok, JSON.stringify(r))
  k.do(r.changes)
  return r
}
const options = (r: Outcome): Option['kind'][] => (r.ok ? [] : r.options.map(o => o.kind))
const runOn = (k: Kit, id: string) => { const r = start(k.v, id, k.id); return r.ok ? r.changes : [] }
const work = (k: Kit, min: number, title = 'Робота') => {
  const id = k.card(title, { estimateMin: 30 })
  k.run(id)
  // довгі відрізки ріжемо, щоб таймер не вважався забутим
  for (let left = min; left > 0; left -= 60) k.wait(Math.min(60, left)).do(stop(k.v)).do(left > 60 ? runOn(k, id) : [])
  return id
}

test('межа: 70 % вільних годин, вихідний окремо, усе пояснено', () => {
  const k = new Kit(MON)
  assert.deepEqual(capacityOf(k.v), { day: MON, kind: 'work', min: 240, ceil: 300, homeMin: 0, pushesLeft: 2, parts: [{ why: 'usual', min: 240 }] })
  assert.equal(capacityOf(k.v, '2026-03-07').kind, 'rest')
  k.do([{ table: 'me', id: 'me', set: { free: [600, 0, 600, 600, 600, 0, 0] } }])
  assert.equal(capacityOf(k.v).min, 420)
  assert.equal(capacityOf(k.v, '2026-03-03').kind, 'rest')
})

test('до межі без питань, за межею вибір, за стелею «все одно» немає', () => {
  const k = new Kit(MON)
  put(k, k.card('А', { estimateMin: 120 }))
  const c = k.card('В', { estimateMin: 60 })
  const r = place(k.v, c)
  assert.ok(!r.ok)
  assert.ok(options(r).includes('push') && options(r).includes('swap') && options(r).includes('later'))
  assert.ok(!place(k.v, c, { push: false }).ok)
  put(k, c, { push: true })
  assert.equal(dayState(k.v).level, 'over')
  const g = k.card('Г', { estimateMin: 120 })
  const d = place(k.v, g, { push: true })
  assert.ok(!d.ok && !options(d).includes('push'))
})

test('кожна відмова має вихід, який справді працює', () => {
  const k = new Kit(MON)
  put(k, k.card('А', { estimateMin: 120 }))
  put(k, k.card('Б', { estimateMin: 30 }))
  const c = k.card('В', { estimateMin: 120 })
  const r = place(k.v, c)
  assert.ok(!r.ok && r.options.length > 0)
  for (const o of r.options) {
    if (o.kind === 'swap') {
      const w = apply(k.world, swap(k.v, c, o.cardIds))
      assert.ok(dayState(lookOf(w, k)).loadMin <= 245)
    }
    if (o.kind === 'bite') assert.ok(place(k.v, c, { portionMin: o.portionMin }).ok)
    if (o.kind === 'later') { assert.equal(o.portionMin, undefined, 'завтра справа ляже вся'); assert.ok(place(k.v, c, { day: o.day }).ok) }
  }
})

test('«на завтра» не обіцяє місця, якого немає: спершу день, куди справа ляже вся, інакше чесний шматок', () => {
  const k = new Kit(MON), late = (id: string) => { const r = place(k.v, id); assert.ok(!r.ok); return r.options.find(o => o.kind === 'later') }
  put(k, k.card('А', { estimateMin: 150 })); put(k, k.card('Б', { estimateMin: 120 }), { day: '2026-03-03' })
  const c = k.card('В', { estimateMin: 120 }), big = k.card('Г', { estimateMin: 900 })
  assert.deepEqual(late(c), { kind: 'later', day: '2026-03-04' }, 'завтра є лише година, а післязавтра весь день')
  const o = late(big)!
  assert.ok(o.kind === 'later' && o.portionMin! >= 60)
  assert.ok(place(k.v, big, { day: o.day, portionMin: o.portionMin }).ok)
  k.do([{ table: 'cards', id: c, set: { due: '2026-03-03' } }])
  const d = late(c)!
  assert.ok(d.kind === 'later' && d.day === '2026-03-03' && place(k.v, c, { day: d.day, portionMin: d.portionMin }).ok, 'строк завтра: туди, скільки влізе')
})
const lookOf = (w: World, k: Kit) => look(w, k.now)

test('перебрати можна двічі за сім днів, третій раз ні', () => {
  const k = new Kit(MON)
  for (const [i, day] of [MON, '2026-03-04', '2026-03-06'].entries()) {
    k.open(day)
    put(k, k.card(`А${i}`, { estimateMin: 120 }))
    const b = k.card(`Б${i}`, { estimateMin: 60 })
    const r = place(k.v, b, { push: true })
    assert.equal(r.ok, i < 2, `спроба ${i + 1}`)
    if (r.ok) k.do(r.changes)
  }
  k.open('2026-03-10')
  assert.equal(capacityOf(k.v).pushesLeft, 1)
  k.open('2026-03-16')
  assert.equal(capacityOf(k.v).pushesLeft, 2)
})

test('завтра менше рівно на перепрацьоване, не нижче половини, без накопичення', () => {
  const k = new Kit(MON)
  work(k, 280)
  k.open('2026-03-03')
  assert.equal(overOf(k.v, MON), 40)
  assert.deepEqual(capacityOf(k.v).parts, [{ why: 'usual', min: 240 }, { why: 'yesterday', min: -40, from: MON }])
  k.open('2026-03-04')
  assert.equal(capacityOf(k.v).min, 240)
  const h = new Kit(MON)
  h.do(noteDone(h.v, 'Дванадцять годин', 720, h.id)).open('2026-03-03')
  assert.equal(capacityOf(h.v).min, 120)
})

test('сміливий план, якого не виконали, завтра нічого не коштує', () => {
  const k = new Kit(MON)
  put(k, k.card('А', { estimateMin: 120 }))
  put(k, k.card('Б', { estimateMin: 60 }), { push: true })
  assert.ok(capacityOf(k.v, '2026-03-03').min < 240, 'поки план живий, завтра менше')
  k.open('2026-03-03')
  assert.equal(capacityOf(k.v).min, 240)
})

test('третя важка картка займає в півтора раза більше, і вага падає на найменшу', () => {
  const k = new Kit(MON, 540, { free: [900, 900, 900, 900, 900, 0, 0] })
  for (const m of [60, 60, 30]) put(k, k.card(`Важка ${m}`, { estimateMin: m, type: 'craft' }))
  assert.deepEqual(dayState(k.v).cards.map(c => c.heavyMin), [0, 0, 20])
})

test('велика справа не блокує день: можна взяти шматок', () => {
  const k = new Kit(MON)
  const id = k.card('Дипломна', { estimateMin: 40 * 60 })
  const r = place(k.v, id)
  assert.ok(!r.ok && options(r).includes('bite') && options(r).includes('cut'))
  put(k, id, { portionMin: 60 })
  assert.equal(dayState(k.v).loadMin, 60)
})

test('зроблене швидше звільняє місце, повільніше займає', () => {
  const k = new Kit(MON)
  const id = k.card('Лист', { estimateMin: 60 })
  put(k, id)
  assert.equal(dayState(k.v).loadMin, 90)
  k.run(id).wait(20)
  k.do(finish(k.v, id)!.changes)
  assert.equal(dayState(k.v).loadMin, 20)
})

test('почати раптове можна завжди, поки не зроблено до стелі', () => {
  const k = new Kit(MON)
  put(k, k.card('План', { estimateMin: 170 }))
  const fire = k.card('Горить', { estimateMin: 120 })
  assert.ok(start(k.v, fire, k.id).ok)
  k.do(noteDone(k.v, 'Довгий день', 300, k.id))
  const r = start(k.v, fire, k.id)
  assert.ok(!r.ok && r.why === 'shut' && r.options.length > 0)
  assert.ok(noteDone(k.v, 'І ще зробив', 60, k.id).length === 1, 'записати правду можна й за стелею')
})

test('вихідний: дрібне без питань, більше лише ціною іншого дня', () => {
  const k = new Kit('2026-03-08') // неділя
  put(k, k.card('Купити хліб', { estimateMin: 30 }))
  const id = k.card('Курсова', { estimateMin: 180, due: '2026-03-09' })
  const r = place(k.v, id)
  assert.ok(!r.ok && r.why === 'rest' && options(r).includes('borrow'))
  const pay = borrowDays(k.v)
  assert.equal(pay.at(-1), '2026-03-09', 'день зі строком пропонується останнім')
  k.do(borrow(k.v, 420, pay[0]!))
  assert.deepEqual([capacityOf(k.v).min, capacityOf(k.v).ceil], [295, 420])
  put(k, id)
  assert.equal(capacityOf(k.v, pay[0]).kind, 'rest')
  assert.deepEqual(borrowDays(k.v), [], 'двічі той самий день не позичають')
  k.open('2026-03-10')
  assert.deepEqual(borrowDays(k.v), [], 'поки не віддано й не минув тиждень')
  assert.equal(proposeDay(k.v).length, 0, 'у день, яким платять, програма мовчить')
  k.open('2026-03-16')
  assert.ok(borrowDays(k.v).length > 0)
})

test('позичений день не коштує вдруге: завтрашня межа та сама', () => {
  const k = new Kit('2026-03-08')
  k.do(borrow(k.v, 480, '2026-03-12')).do(noteDone(k.v, 'Курсова', 470, k.id)).open('2026-03-09')
  assert.equal(capacityOf(k.v).min, 240)
})

test('мало сил: лишаються легкі, решта йде тихо й не рахується поверненням', () => {
  const k = new Kit(MON)
  const heavy = k.card('Звіт', { estimateMin: 60, type: 'craft' })
  const easy = k.card('Подзвонити', { estimateMin: 15, type: 'talk' })
  put(k, heavy); put(k, easy)
  const low = lowPower(k.v)
  k.do(low.changes)
  assert.deepEqual(dayState(k.v).cards.map(c => c.cardId), [easy])
  assert.equal(capacityOf(k.v).min, 120)
  assert.equal(returnsOf(k.v, k.c(heavy)), 0)
  k.do(powerBack(k.v))
  assert.equal(dayState(k.v).cards.length, 2)
  assert.equal(capacityOf(k.v).min, 240)
})

test('мало сил і легкого немає: пекуче пропонується шматком на 10 хвилин', () => {
  const k = new Kit(MON)
  const id = k.card('Захист', { estimateMin: 180, type: 'craft', due: '2026-03-03' })
  put(k, id, { portionMin: 60 })
  const low = lowPower(k.v)
  assert.equal(low.picks.length, 0)
  assert.deepEqual([low.bite?.cardId, low.bite?.portionMin], [id, 10])
})

test('день пішов не так: лишається те, що влізе, решта не винна', () => {
  const k = new Kit(MON, 540, { endsAt: 18 * 60 })
  const due = k.card('Здати форму', { estimateMin: 30, due: MON })
  const a = k.card('А', { estimateMin: 60 })
  const b = k.card('Б', { estimateMin: 30 })
  for (const id of [a, b, due]) put(k, id)
  k.to(MON, 16 * 60 + 30)
  k.do(noteDone(k.v, 'Чуже термінове', 180, k.id))
  const r = dayBroke(k.v)
  k.do(r.changes)
  assert.ok(r.keep.includes(due))
  assert.ok(r.back.length >= 1 && r.back.every(id => returnsOf(k.v, k.c(id)) === 0))
})

test('уранці незакрите тихо повертається й перше серед пропозицій; повторний виклик нічого не міняє', () => {
  const k = new Kit(MON)
  const done = k.card('Зроблено', { estimateMin: 30 })
  const left = k.card('Не встиг', { estimateMin: 30 })
  put(k, done); put(k, left)
  k.run(done).wait(30).do(finish(k.v, done)!.changes)
  k.to('2026-03-03')
  k.do(openDay(k.v))
  assert.deepEqual(openDay(k.v), [])
  assert.equal(returnsOf(k.v, k.c(left)), 1)
  assert.equal(dayState(k.v).loadMin, 0)
  const p = proposeDay(k.v)
  assert.deepEqual([p[0]!.cardId, p[0]!.why], [left, 'leftover'])
})

test('день, коли не зроблено нічого, не рахується картці провиною', () => {
  const k = new Kit(MON)
  const id = k.card('Не вийшло', { estimateMin: 30 })
  put(k, id)
  k.to('2026-03-03').do(openDay(k.v))
  assert.equal(returnsOf(k.v, k.c(id)), 0)
})

test('пропозиція дня не заповнює все й не тягне дві важкі поверх двох', () => {
  const k = new Kit(MON)
  for (let i = 0; i < 12; i++) k.card(`Т${i}`, { estimateMin: 30, type: i % 2 ? 'craft' : 'routine' })
  k.do(accept(k.v, proposeDay(k.v)))
  const st = dayState(k.v)
  assert.ok(st.cards.length <= 5 && st.loadMin <= 240 * 0.85 + 5)
  assert.ok(st.cards.filter(c => k.c(c.cardId).type === 'craft').length <= 2)
})

test('порожня програма нічого не вигадує', () => {
  const k = new Kit(MON)
  assert.deepEqual([proposeDay(k.v), pickOne(k.v), dayState(k.v).level], [[], [], 'empty'])
})

test('закритий день: більше нічого не пропонує; завтра все як завжди', () => {
  const k = new Kit(MON)
  k.card('Щось', { estimateMin: 30 })
  k.do(closeDay(k.v).changes)
  assert.deepEqual([proposeDay(k.v), pickOne(k.v)], [[], []])
  k.open('2026-03-03')
  assert.equal(proposeDay(k.v).length, 1)
})

test('вечір: у решту дня не влізе більше, ніж лишилось часу', () => {
  const k = new Kit(MON, 17 * 60, { endsAt: 19 * 60 })
  assert.equal(capacityOf(k.v).min, 85)
  assert.equal(capacityOf(k.v, '2026-03-03').min, 240)
})

test('на минулий день покласти не можна; на майбутній можна, строк поважається', () => {
  const k = new Kit('2026-03-04')
  const id = k.card('А', { estimateMin: 60, due: '2026-03-05' })
  assert.ok(!place(k.v, id, { day: '2026-03-03' }).ok)
  assert.ok(place(k.v, id, { day: '2026-03-05' }).ok)
  assert.equal(laterDay(k.v, k.c(id), '2026-03-04'), '2026-03-05')
  assert.equal(laterDay(k.v, k.c(id), '2026-03-05'), null)
})

test('повернути: будь-яка дія скасовується', () => {
  const k = new Kit(MON)
  const id = k.card('А', { estimateMin: 60 })
  const before = k.world
  const r = place(k.v, id)
  assert.ok(r.ok)
  k.do(r.changes)
  k.do(undo(before, r.changes))
  assert.equal(dayState(k.v).loadMin, 0)
  assert.deepEqual(k.c(id), before.cards[id])
})

test('восьмигодинна робота поза програмою лишає близько півтори години, а не чотири', () => {
  const k = new Kit(MON, 540, { outside: [480, 480, 480, 480, 480, 0, 0] })
  assert.deepEqual(capacityOf(k.v).parts, [{ why: 'outside', min: 95 }])
  k.do([{ table: 'days', id: MON, set: { outside: 720 } }])
  assert.equal(capacityOf(k.v).min, 45, 'на побут лишається завжди')
})

test('«щось горить»: одна справа понад стелю, завтра половина, не частіше двох разів на тиждень', () => {
  const k = new Kit(MON)
  const fire = k.card('Впав сервер', { estimateMin: 60 })
  const other = k.card('Ще щось', { estimateMin: 60 })
  k.do(noteDone(k.v, 'День', 310, k.id))
  assert.ok(!start(k.v, fire, k.id).ok)
  const r = start(k.v, fire, k.id, { fire: true })
  assert.ok(r.ok)
  k.do(r.changes).wait(40).do(finish(k.v, fire)!.changes)
  assert.ok(!start(k.v, other, k.id, { fire: true }).ok)
  k.open('2026-03-03')
  assert.deepEqual(capacityOf(k.v).parts.at(-1), { why: 'fire', min: -120, from: MON })
  k.do([{ table: 'days', id: '2026-03-03', set: { fireId: 'x' } }]).open('2026-03-04')
  assert.equal(canFire(k.v), false)
})

test('шість робочих днів поспіль: сьомий сам стає вихідним', () => {
  const k = new Kit(MON, 540, { free: [345, 345, 345, 345, 345, 345, 345] })
  for (let i = 0; i < 6; i++) k.open(`2026-03-0${2 + i}`).do(noteDone(k.v, 'Робота', 60, k.id))
  k.open('2026-03-08')
  assert.deepEqual([capacityOf(k.v).kind, capacityOf(k.v).parts[0]!.why], ['rest', 'run'])
  k.open('2026-03-09')
  assert.equal(capacityOf(k.v).kind, 'work')
})

test('межу на сьогодні можна збільшити лише до початку роботи', () => {
  const k = new Kit(MON)
  k.do(setToday(k.v, 480))
  assert.equal(capacityOf(k.v).min, 335)
  k.do(noteDone(k.v, 'Щось', 60, k.id))
  assert.deepEqual(setToday(k.v, 900), [])
  k.do(setToday(k.v, 200))
  assert.equal(capacityOf(k.v).min, 140)
})

test('початкове число рівне: шість годин, метр близько чотирьох, і без збереженого, і у вибраному кроці', () => {
  assert.equal(LIMITS.freeWork % 60, 0)
  assert.equal(LIMITS.freeWork % LIMITS.freeStep, 0)
  const k = new Kit(MON, 540, { free: null })
  assert.equal(capacityOf(k.v).min, 250)
  assert.equal(freeToday(k.v), 360)
  // Збережене давнішою програмою лишається, як було.
  assert.equal(capacityOf(new Kit(MON, 540, { free: [345, 345, 345, 345, 345, 0, 0] }).v).min, 240)
})

test('вільний час сьогодні: уточнений, звичний, за змінами, у вихідний нуль', () => {
  const k = new Kit(MON, 540, { free: [300, 300, 300, 300, 300, 0, 0] })
  assert.equal(freeToday(k.v), 300)
  k.do(setToday(k.v, 150))
  assert.equal(freeToday(k.v), 150)
  k.open('2026-03-07')
  assert.equal(freeToday(k.v), 0)
  k.do(setToday(k.v, 90))
  assert.deepEqual([freeToday(k.v), capacityOf(k.v).kind], [90, 'work'])
  assert.equal(freeToday(new Kit(MON, 540, { shifts: { from: MON, days: [{ free: 60, outside: 600 }, { free: 300, outside: 0 }] } }).v), 60)
})

test('почату роботу не назвати вихідним: короткий день від цього став би довшим', () => {
  const k = new Kit(MON, 540, { free: [60, 60, 60, 60, 60, 0, 0] })
  assert.equal(canSetToday(k.v, 0), true)
  k.do(noteDone(k.v, 'Щось', 20, k.id))
  const was = capacityOf(k.v).min
  assert.deepEqual([0, 30, 60, 90].map(m => canSetToday(k.v, m)), [false, true, true, false])
  assert.deepEqual(setToday(k.v, 0), [])
  assert.equal(capacityOf(k.v).min, was)
  // Сьомий день поспіль став вихідним сам. Після початку роботи звичні години його вже не подовжать.
  const run = new Kit(MON, 540, { free: Array(7).fill(360) })
  for (let i = 0; i < 6; i++) run.open(`2026-03-0${2 + i}`).do(noteDone(run.v, 'Робота', 60, run.id))
  run.open('2026-03-08')
  assert.deepEqual([freeToday(run.v), canSetToday(run.v, 360)], [0, true])
  run.do(noteDone(run.v, 'Дрібне', 10, run.id))
  assert.equal(canSetToday(run.v, 360), false)
})

/* ---------- перевірка живої програми, 2026-12-24 ---------- */

const order = (k: Kit, day = k.v.day) => (k.v.byDay.get(day) ?? []).filter(p => p.offAt === null).sort((a, b) => a.at - b.at).map(p => p.cardId)

test('прийнята пропозиція лягає в тому ж порядку, в якому її показано', () => {
  const k = new Kit(MON)
  k.card('В', { estimateMin: 30, pull: 1 }); k.card('Б', { estimateMin: 30, due: MON }); k.card('А', { estimateMin: 30, due: '2026-03-03' })
  const picks = proposeDay(k.v)
  assert.equal(picks.length, 3)
  k.do(accept(k.v, picks))
  assert.deepEqual(order(k), picks.map(p => p.cardId))
  const m = new Kit(MON), ids = ['а', 'б', 'в'].map((t, i) => m.card(t, { estimateMin: 15, pull: (i - 1) as -1 | 0 | 1 }))
  const r = placeMany(m.v, ids)
  m.do(r.changes)
  assert.deepEqual(order(m), r.placed)
})

test('справу, що вже стоїть на іншому дні, на сьогодні не пропонуємо, хіба строк минає раніше', () => {
  const k = new Kit(MON), TUE = '2026-03-03', THU = '2026-03-05'
  const a = k.card('На вівторок', { estimateMin: 30, pull: 1 }), b = k.card('Вільна', { estimateMin: 30 }), c = k.card('Строк у вівторок', { estimateMin: 30 })
  put(k, a, { day: TUE }); put(k, c, { day: THU })
  assert.deepEqual(proposeDay(k.v).map(p => p.cardId), [b])
  k.do([{ table: 'cards', id: c, set: { due: TUE } }])
  assert.deepEqual(proposeDay(k.v).map(p => p.cardId), [c, b])
})

test('для дня наперед теж є пропозиція, без того, що вже має місце', () => {
  const k = new Kit(MON), TUE = '2026-03-03'
  const a = k.card('Сьогоднішня', { estimateMin: 30, pull: 1 }), b = k.card('Інша', { estimateMin: 30 })
  put(k, a)
  const picks = proposeDay(k.v, 4, [], TUE)
  assert.deepEqual(picks.map(p => p.cardId), [b])
  k.do(accept(k.v, picks, TUE))
  assert.deepEqual(order(k, TUE), [b])
  assert.deepEqual(proposeDay(k.v, 4, [], '2026-03-07'), []) // субота
})

test('ціла справа стоїть лише в одному дні: перенесли на завтра, сьогодні звільнилось', () => {
  const k = new Kit(MON), TUE = '2026-03-03'
  const a = k.card('Лист', { estimateMin: 60 })
  put(k, a); put(k, a, { day: TUE })
  assert.deepEqual([order(k), order(k, TUE)], [[], [a]])
  put(k, a)
  assert.deepEqual([order(k), order(k, TUE)], [[a], []])
  // шматок сьогодні й решта завтра уживаються
  put(k, a, { day: TUE }); put(k, a, { portionMin: 30 })
  assert.deepEqual([order(k), order(k, TUE)], [[a], [a]])
})

test('зроблена раніше справа не лишається на завтрашньому аркуші', () => {
  const k = new Kit(MON), TUE = '2026-03-03'
  const a = k.card('Лист', { estimateMin: 60 })
  put(k, a, { day: TUE }); put(k, a, { portionMin: 30 })
  k.do(finish(k.v, a)!.changes)
  assert.deepEqual(dayState(k.v, TUE).cards, [])
  assert.deepEqual(dayState(k.v).cards.map(c => c.cardId), [a])
})

test('напружена неділя: програма не мовчить про завтрашній строк, але вихідний лишає вихідним', () => {
  const k = new Kit('2026-03-08') // неділя
  const a = k.card('Курсова', { estimateMin: 240, due: '2026-03-09' }), b = k.card('Чек', { estimateMin: 15, due: '2026-03-08' })
  k.card('Колись', { estimateMin: 30 }); k.card('У середу', { estimateMin: 30, due: '2026-03-11' }); k.card('Минуло', { estimateMin: 30, due: '2026-03-06' })
  assert.deepEqual(proposeDay(k.v), [])
  assert.deepEqual(pressing(k.v).map(c => c.id), [b, a])
  put(k, b)
  assert.deepEqual(pressing(k.v).map(c => c.id), [a])
  put(k, a, { portionMin: 60 })
  assert.deepEqual(pressing(k.v), [])
})
