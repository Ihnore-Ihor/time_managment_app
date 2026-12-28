import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addDays, apply, canSetOutside, canSetToday, capacityOf, deadlines, eveningOf, freeToday, guessOf, look, LIMITS, mostFree, noteDone, openDay, place, setHours, setOutside, setStrict, setToday, start, usualFree, dayRec,
  type Day, type Me,
} from '../src/index.ts'
import { Kit } from './kit.ts'

const MON = '2026-03-02', SAT = '2026-03-07', ALL = [0, 1, 2, 3, 4, 5, 6]
const auto = (day: Day = MON, min = 540, me: Partial<Me> = {}) => new Kit(day, min, { free: null, auto: ALL, ...me })
/** Прожити день: відкрити програму й зробити стільки хвилин. */
const lived = (k: Kit, day: Day, min: number) => { k.open(day); k.do(openDay(k.v)); if (min) k.do(noteDone(k.v, 'Щось', min, k.id)) }

test('історії ще немає: початком є записані години, а без них шість у будень і три у вихідний', () => {
  const k = auto()
  assert.deepEqual([guessOf(k.v, 0), guessOf(k.v, 5)], [{ min: 360, days: 0 }, { min: 180, days: 0 }])
  assert.deepEqual([capacityOf(k.v).parts[0], capacityOf(k.v).kind], [{ why: 'guess', min: 250 }, 'work'])
  assert.equal(guessOf(auto(MON, 540, { free: [240, 240, 240, 240, 240, 0, 0] }).v, 0).min, 240)
  // Записаних годин оцінка не чіпає: вимкнув, і все як було.
  const own = new Kit(MON, 540, { free: [240, 240, 240, 240, 240, 0, 0] })
  own.do(setHours(own.v, { auto: ALL })).do(setHours(own.v, { auto: null }))
  assert.deepEqual([own.world.me.free, usualFree(own.v, SAT)], [[240, 240, 240, 240, 240, 0, 0], 0])
})

test('хто робить усе відміряне, тому відміряють більше; мало зроблено, то поволі менше, але не менше трьох годин', () => {
  const run = (made: (ruler: number) => number) => {
    const k = auto(), seen: number[] = []
    for (let i = 0; i < 70; i++) { const d = addDays(MON, i); k.open(d); k.do(openDay(k.v)); if (i % 7 < 5) { seen.push(freeToday(k.v)); k.do(noteDone(k.v, 'Щось', made(capacityOf(k.v).min), k.id)) } }
    return seen
  }
  const full = run(r => r), few = run(() => 40)
  assert.equal(full.at(-1), LIMITS.guessMax)
  assert.equal(few.at(-1), LIMITS.guessMin)
  for (const list of [full, few]) for (let i = 1; i < list.length; i++) assert.ok(Math.abs(list[i]! - list[i - 1]!) <= 180 && list[i]! >= 180 && list[i]! <= 480)
})

test('день, коли до справ не дійшло, про вільний час не каже нічого, а строкам обіцяє менше', () => {
  const k = auto(), due = k.card('Звіт', { due: '2026-03-20', estimateMin: 600 })
  for (let i = 0; i < 7; i++) lived(k, addDays(MON, i), i % 7 === 2 ? 240 : 0)
  k.open('2026-03-09')
  assert.equal(guessOf(k.v, 0).min, 360)
  const have = deadlines(k.v)[0]!.haveMin, own = new Kit('2026-03-09', 540, { free: Array(7).fill(360) }); own.card('Звіт', { due: '2026-03-20', estimateMin: 600 })
  assert.ok(have < deadlines(own.v)[0]!.haveMin * 0.7, `${have}`)
  assert.ok(k.c(due))
})

test('минулий день тримає свою оцінку, а сьогоднішня робота її не міняє', () => {
  const k = auto(); k.do(openDay(k.v))
  assert.equal(dayRec(k.world, MON).guess, 360)
  assert.deepEqual(openDay(k.v), [])
  const was = capacityOf(k.v).min
  k.do(noteDone(k.v, 'Щось', 100, k.id))
  assert.equal(capacityOf(k.v).min, was)
  for (let i = 1; i < 20; i++) lived(k, addDays(MON, i), 30)
  assert.equal(usualFree(k.v, MON), 360)
})

test('годинник: що ближче вечір, то коротший метр, але зовсім він не замикає', () => {
  const k = auto(SAT, 600)
  assert.equal(capacityOf(k.v).min, 125)
  k.to(SAT, 20 * 60)
  assert.deepEqual([capacityOf(k.v).min, capacityOf(k.v).parts.at(-1)!.why], [85, 'evening'])
  k.to(SAT, 23 * 60 + 30)
  assert.equal(capacityOf(k.v).min, 30)
  const note = k.card('Лист', { estimateMin: 20 })
  assert.equal(start(k.v, note, k.id).ok, true)
  // Хто часто працює за північ, тому вечір пізніший: день кінчається, коли людина лягає, а не за годинником.
  const owl = auto()
  for (let i = 0; i < 6; i++) { const id = owl.card('Ніч'); owl.open(addDays(MON, i)).to(addDays(MON, i), 22 * 60).run(id); owl.to(addDays(MON, i), 60); owl.do([{ table: 'sessions', id: `n${owl.n}`, set: { end: owl.now.at } }]) }
  owl.open('2026-03-09')
  assert.equal(eveningOf(owl.v), 1500)
  assert.equal(eveningOf(auto(MON, 540, { endsAt: 1140 }).v), 1140)
})

test('«сьогодні часу більше»: лише коли число було здогадом, до вечора є час, і не далі за вісім годин', () => {
  const k = auto(SAT, 600)
  const big = k.card('Глава', { estimateMin: 150, estimateGuessed: true })
  const r = place(k.v, big)
  assert.equal(r.ok, false)
  const more = !r.ok && r.options.find(o => o.kind === 'more')
  assert.ok(more && more.kind === 'more' && more.freeMin > 180 && more.freeMin <= 480, JSON.stringify(r))
  // Роботу вже почато, а відповісти можна: число казала не людина.
  k.do(noteDone(k.v, 'Щось', 125, k.id)).to(SAT, 13 * 60)
  assert.deepEqual([240, 480, 510].map(m => canSetToday(k.v, m)), [true, true, false])
  const s = start(k.v, big, k.id)
  assert.equal(s.ok, false)
  assert.deepEqual(!s.ok && s.options.find(o => o.kind === 'more'), { kind: 'more', freeMin: 480 })
  k.do(setToday(k.v, 480))
  assert.equal(capacityOf(k.v).min, 335)
  // Програма думає, що о десятій кінець, а людина хоче посидіти до ночі: її слово головніше, та не далі за північ, доки вона не скаже «ще не лягаю».
  const owl = auto(SAT, 600); owl.do(noteDone(owl.v, 'Щось', 125, owl.id)).to(SAT, 21 * 60 + 45)
  assert.equal(mostFree(owl.v, SAT), 300)
  owl.do(setToday(owl.v, 300))
  assert.equal(capacityOf(owl.v).min, 210)
  // Хто назвав годину завершення, у того далі за неї не йде. Перед північчю часу справді немає, то й сказати нема чого.
  const ends = auto(SAT, 600, { endsAt: 22 * 60 }); ends.do(noteDone(ends.v, 'Щось', 125, ends.id)).to(SAT, 21 * 60 + 45)
  assert.ok(mostFree(ends.v, SAT) <= 180)
  const late = auto(SAT, 600); late.do(noteDone(late.v, 'Щось', 125, late.id)).to(SAT, 23 * 60 + 50)
  assert.ok(mostFree(late.v, SAT) <= 180)
  const extra = late.card('Ще', { estimateMin: 60 }), no = start(late.v, extra, late.id)
  assert.ok(!no.ok && no.why === 'shut' && !no.options.some(o => o.kind === 'more'))
  // Найсуворіша межа винятків не має, а години, сказані людиною, після початку не ростуть.
  const hard = auto(SAT, 600); hard.do(setStrict(hard.v, 'hard')).do(noteDone(hard.v, 'Щось', 60, hard.id))
  assert.equal(canSetToday(hard.v, 300), false)
  const own = new Kit(MON); own.do(noteDone(own.v, 'Щось', 60, own.id))
  assert.equal(canSetToday(own.v, 480), false)
  // Сказане можна забрати назад, і знову рахує програма.
  const back = auto(SAT, 600), was = freeToday(back.v); back.do(setToday(back.v, 300)).do(setToday(back.v, null))
  assert.deepEqual([freeToday(back.v), capacityOf(back.v).parts[0]!.why], [was, 'guess'])
})

test('борг за вчора відповіддю «часу більше» не обійти', () => {
  const k = auto(SAT, 600); k.do(setToday(k.v, 180)).do(noteDone(k.v, 'Щось', 300, k.id))
  k.open('2026-03-08')
  const cap = capacityOf(k.v)
  assert.equal(cap.parts.at(-1)!.why, 'yesterday')
  const big = k.card('Глава', { estimateMin: 230, estimateGuessed: true }), r = place(k.v, big)
  const more = !r.ok && r.options.find(o => o.kind === 'more')
  if (more && more.kind === 'more') { k.do(setToday(k.v, more.freeMin)); assert.ok(capacityOf(k.v).parts.some(p => p.why === 'yesterday')) }
})

test('скасовані пари стають вільним часом самі, а день разом не довшає', () => {
  const me = { free: [180, 180, 180, 180, 180, 0, 0], outside: [360, 360, 360, 360, 360, 0, 0] }
  const k = new Kit(MON, 540, me), all = () => capacityOf(k.v).min + (dayRec(k.world, MON).outside ?? 360)
  k.do(noteDone(k.v, 'Щось', 60, k.id)); const was = all(), ruler = capacityOf(k.v).min
  k.do(setOutside(k.v, 180))
  assert.deepEqual([freeToday(k.v), capacityOf(k.v).parts[0]!.why], [360, 'moved'])
  assert.ok(capacityOf(k.v).min > ruler && all() <= was)
  k.do(setOutside(k.v, 360))
  assert.equal(capacityOf(k.v).min, ruler) // туди й назад нічого не додає
  k.do(setOutside(k.v, 0))
  assert.ok(freeToday(k.v) <= LIMITS.guessMax && all() <= was)
  // Години, названі людиною: після початку пар може стати лише менше, інакше ними можна було б накрутити метр.
  const s = new Kit(MON, 540, me); s.do(setToday(s.v, 240)).do(noteDone(s.v, 'Щось', 60, s.id))
  assert.deepEqual([canSetOutside(s.v, 480), canSetOutside(s.v, 180)], [false, true])
  s.do(setOutside(s.v, 180))
  assert.equal(freeToday(s.v), 420)
  // Наперед теж можна: про середу часто відомо вже в понеділок.
  k.do(setOutside(k.v, 0, '2026-03-04')).do(setToday(k.v, 90, '2026-03-05'))
  assert.deepEqual([freeToday(k.v, '2026-03-04'), freeToday(k.v, '2026-03-05'), freeToday(k.v, '2026-03-06')], [480, 90, 180])
  assert.deepEqual(setToday(k.v, 90, '2026-03-01'), [])
})

test('хто щодня робить потроху, той не застрягає у вічному вихідному', () => {
  const k = auto(); let rest = 0
  for (let i = 0; i < 28; i++) { lived(k, addDays(MON, i), 60); if (capacityOf(k.v).kind === 'rest') rest++ }
  assert.equal(rest, 0)
  const hard = auto(); rest = 0
  for (let i = 0; i < 28; i++) { const d = addDays(MON, i); hard.open(d); hard.do(openDay(hard.v)); if (capacityOf(hard.v).kind === 'rest') rest++; hard.do(noteDone(hard.v, 'Щось', Math.min(200, capacityOf(hard.v).min), hard.id)) }
  assert.equal(rest, 4)
})

test('увімкнути підрахунок посеред дня: довшим сьогоднішній метр не стає', () => {
  const k = new Kit(MON, 540, { free: [60, 60, 60, 60, 60, 0, 0] })
  k.do(setToday(k.v, 60)).do([{ table: 'days', id: MON, set: { free: null } }]).do(noteDone(k.v, 'Щось', 20, k.id))
  const was = capacityOf(k.v).min
  k.do(setHours(k.v, { auto: ALL }))
  assert.equal(capacityOf(k.v).min, was)
  assert.equal(look(apply(k.world, []), k.now).memo.guess.size, 0)
})
