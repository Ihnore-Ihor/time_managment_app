import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addDays, aimedEnd, apply, capacityOf, closeDay, dayAt, dayRec, dayState, daysBetween, eveningOf, instantOf, look, LIMITS, minuteOfDay, mostFree, nextRing, nextUp, nights, noteDone, noteUp, openDay, place, prefsNow, resumeTrips, ringing, sayMore,
  saidToday, setEnd, setToday, setUpTo, startDay, timer, today, upTos, usualEnd, backTo,
  type Day, type Me, type Min,
} from '../src/index.ts'
import { Kit, rng } from './kit.ts'

const MON = '2026-03-02', TUE = '2026-03-03', WED = '2026-03-04', ALL = [0, 1, 2, 3, 4, 5, 6], H = 60
const auto = (day: Day = MON, min = 540, me: Partial<Me> = {}) => new Kit(day, min, { free: null, auto: ALL, ...me })

/** Перевести годинник на min хвилин від півночі, з якої почався день: 27 * H це третя ночі після нього. */
const at = (k: Kit, day: Day, min: Min) => { k.now = { ...k.now, at: instantOf(day, min, k.now.zone, 0) }; return k }
/** Людина торкнулась програми: та сама черга, що й у програмі. Повертає день, який вона бачить. */
const touch = (k: Kit): Day => { k.do(openDay(k.v)); k.do(noteUp(k.v)); return k.v.day }
const visit = (k: Kit, day: Day, ...mins: Min[]): Day[] => mins.map(m => touch(at(k, day, m)))
/** Кілька вечорів поспіль, що кінчались о такій годині. Повертає день після них. */
const evenings = (k: Kit, from: Day, ...ends: Min[]): Day => { ends.forEach((end, i) => { const d = addDays(from, i); visit(k, d, 14 * H); for (let m = 20 * H; m < end; m += 90) visit(k, d, m); visit(k, d, end) }); return addDays(from, ends.length) }

test('нічого ще не відомо: вечір о десятій, як і було', () => {
  const k = auto()
  assert.deepEqual([usualEnd(k.v), eveningOf(k.v), aimedEnd(k.v)], [1320, 1320, null])
  assert.equal(prefsNow(k.v).quietFrom, 21 * H)
})

test('рівний пізній режим: дві ночі, і вечір уже не о десятій; о 22:06 метр не впирається в північ', () => {
  const k = auto(), after = evenings(k, MON, 27.5 * H)
  assert.equal(usualEnd(at(k, after, 22 * H).v), 1320) // одна ніч ще нічого не доводить
  const wed = evenings(k, after, 27.5 * H)
  at(k, wed, 22 * H + 6); touch(k)
  assert.equal(usualEnd(k.v), 27.5 * H)
  assert.equal(capacityOf(k.v).min, 225) // 70 % від того, що справді лишилось до пів на четверту, а не від двох годин до півночі
  const day = capacityOf(at(k, wed, 14 * H).v).min; at(k, wed, 22 * H + 6)
  assert.ok(capacityOf(k.v).min <= day) // пізно не означає більше
  assert.ok(mostFree(k.v, k.v.day) >= 300)
  // А справжній вечір настає перед його власним кінцем.
  at(k, wed, 26.5 * H); touch(k)
  assert.equal(capacityOf(k.v).parts.at(-1)!.why, 'evening')
  assert.ok(capacityOf(k.v).min < 60)
})

test('те саме видно й зі старих даних, де жодного нового поля ще немає', () => {
  const k = auto()
  for (let i = 0; i < 4; i++) { const d = addDays(MON, i); at(k, d, 23 * H); k.do(openDay(k.v)); k.card(`Думка ${i}`); at(k, d, 27 * H + 20); k.do(noteDone(k.v, 'Щось', 30, k.id)) }
  at(k, addDays(MON, 4), 22 * H)
  assert.deepEqual([...nights(k.v).values()], [1640, 1640, 1640, 1640])
  assert.equal(usualEnd(k.v), 1650)
})

test('до сьомої ранку: день не міняється о четвертій, а метр не починається наново', () => {
  const k = auto(), night = evenings(k, MON, 31 * H, 31 * H, 31 * H)
  assert.equal(usualEnd(at(k, night, 21 * H).v), 31 * H)
  const t = k.card('Стаття', { estimateMin: 60 }); at(k, night, 22 * H); touch(k); { const r = place(k.v, t); assert.ok(r.ok); k.do(r.changes) }
  k.do(noteDone(k.v, 'Щось', 100, k.id))
  const left = dayState(k.v).freeMin
  assert.deepEqual(visit(k, night, 25 * H, 27.9 * H, 28.1 * H, 30 * H, 31 * H), Array(5).fill(night))
  assert.equal(nextUp(k.v), addDays(night, 1))
  assert.ok(dayState(k.v).cards.some(c => c.cardId === t)) // аркуш не перегорнувся, справа на місці
  assert.ok(dayState(k.v).freeMin <= left) // і нового запасу часу ніч не дала
  // Поспав до другої дня: настав новий день.
  assert.equal(visit(k, night, 38 * H)[0], addDays(night, 1))
  assert.equal(nextUp(k.v), null)
})

test('навіть перша така ніч: хто торкався програми до світанку, у того день триває', () => {
  const k = auto(MON, 20 * H)
  assert.deepEqual(visit(k, MON, 20 * H, 23 * H, 26 * H, 28.5 * H, 31 * H), Array(5).fill(MON))
  assert.equal(visit(k, MON, 36 * H)[0], TUE)
})

test('«Почати вівторок» одним дотиком, і назад день не вертається', () => {
  const k = auto(MON, 20 * H); visit(k, MON, 20 * H, 23.5 * H, 26.5 * H, 29.5 * H)
  k.do(startDay(k.v))
  assert.deepEqual([k.v.day, nextUp(k.v), startDay(k.v)], [TUE, null, []])
  assert.equal(visit(k, MON, 30 * H)[0], TUE)
  // І поїздку, закриту до того, як день перегорнули, програма не вважає закритою не тим днем.
  assert.equal(dayAt(k.now.at, k.now.zone, 240), TUE)
})

test('хаотичний режим: о десятій, о пʼятій, о першій дня; на одне неспання один аркуш', () => {
  const k = auto(MON, 10 * H), seen: Day[] = []
  seen.push(...visit(k, MON, 10 * H, 15 * H, 19 * H, 22 * H)) // ліг о десятій
  seen.push(...visit(k, TUE, 9 * H, 14 * H, 20 * H, 23 * H, 26 * H, 29 * H)) // о пʼятій ранку середи
  seen.push(...visit(k, WED, 15 * H, 20 * H, 23 * H, 26 * H, 29 * H, 32 * H, 33.9 * H)) // до ранку четверга й далі
  assert.deepEqual(seen, [...Array(4).fill(MON), ...Array(6).fill(TUE), ...Array(7).fill(WED)])
  // Хто ліг о пʼятій ранку, той о десятій вечора ще не сонний, хоч би що казали попередні ночі.
  const c = auto(MON, 20 * H); visit(c, MON, 20 * H, 23 * H, 26 * H, 29 * H, 32 * H)
  at(c, TUE, 20 * H)
  assert.equal(eveningOf(c.v), 26 * H)
})

test('звичайний режим не змінюється: ранок є новим днем, хоч би коли людина лягла чи визирнула вночі', () => {
  const day = (...mins: Min[]) => { const k = auto(MON, 9 * H); visit(k, MON, 9 * H); return visit(k, MON, ...mins).at(-1) }
  assert.equal(day(22 * H, 30 * H), TUE) // спав від десятої до шостої
  assert.equal(day(25 * H, 30.5 * H), TUE) // ліг о першій, встав о пів на сьому
  assert.equal(day(23 * H, 27.9 * H, 31 * H), TUE) // визирнув перед четвертою
  assert.equal(day(23 * H, 28.2 * H), TUE) // встав на ранній потяг
  assert.equal(day(18.5 * H, 27 * H, 28.1 * H), TUE) // пекар: ліг рано, встав о третій
  const baker = auto(MON, 9 * H); for (let i = 0; i < 10; i++) { visit(baker, addDays(MON, i), 13 * H, 19 * H, 27.4 * H, 29 * H, 31 * H); assert.equal(baker.v.day, addDays(MON, i + 1)) }
  assert.equal(usualEnd(at(baker, '2026-03-13', 12 * H).v), 1320)
  const lark = auto(MON, 9 * H), after = evenings(lark, MON, ...Array(20).fill(21.5 * H))
  assert.deepEqual([usualEnd(at(lark, after, 12 * H).v), prefsNow(lark.v).morningMin, prefsNow(lark.v).quietFrom], [1320, 540, 21 * H])
})

test('одна безсонна ніч звичного вечора не зсуває, а новий режим програма помічає за тиждень-півтора', () => {
  const k = auto(), a = evenings(k, MON, ...Array(14).fill(22.5 * H), 29 * H)
  assert.ok(usualEnd(at(k, a, 12 * H).v) <= 23 * H)
  const l = auto(); let d = evenings(l, MON, ...Array(14).fill(28.5 * H)), n = 0
  while (usualEnd(at(l, d, 15 * H).v) > 25 * H && n < 30) { d = evenings(l, d, 24.5 * H); n++ }
  assert.ok(n >= 3 && n <= 11, `${n}`)
})

test('«закінчую о шостій ранку» означає ніч після дня, а не цей ранок', () => {
  for (const [end, left] of [[3.5 * H, 5.4], [4 * H, 5.9], [6 * H, 7.9], [22.5 * H, 0.4]] as const) {
    const k = auto(MON, 22 * H + 6, { endsAt: end })
    assert.ok(Math.abs(mostFree(k.v, MON) - Math.floor(left * 2) * 30) < 1, `${end}: ${mostFree(k.v, MON)}`)
    assert.equal(capacityOf(k.v).min > 0, true)
  }
  // Пізніша година нині нічого не послаблює, якщо роботу вже почато; рання діє одразу.
  const k = auto(MON, 20 * H, { endsAt: 22 * H }); k.do(noteDone(k.v, 'Щось', 30, k.id))
  k.do(setEnd(k.v, 5 * H)); assert.equal(eveningOf(k.v), 22 * H)
  const m = auto(MON, 20 * H, { endsAt: 5 * H }); m.do(noteDone(m.v, 'Щось', 30, m.id))
  m.do(setEnd(m.v, 23 * H)); assert.equal(eveningOf(m.v), 23 * H)
})

test('«Ще не лягаю»: один дотик відсуває вечір лише на сьогодні, а відміряного не додає', () => {
  const k = auto(MON, 10 * H), noon = capacityOf(k.v).min
  at(k, MON, 22 * H + 6); touch(k)
  assert.equal(capacityOf(k.v).min, 30)
  assert.deepEqual(upTos(k.v), [23 * H, 24 * H, 26 * H, 28 * H])
  k.do(setUpTo(k.v, 28 * H))
  assert.equal(eveningOf(k.v), 28 * H)
  assert.ok(capacityOf(k.v).min >= 240 && capacityOf(k.v).min <= noon)
  // Мовчав до світанку, але ж казав, що не ляже: день той самий.
  assert.equal(visit(k, MON, 27 * H, 28.5 * H).at(-1), MON)
  k.open(TUE, 14 * H); assert.ok(eveningOf(k.v) <= 22.5 * H)
  // Хто сам назвав годину кінця, того серед ночі не переконуємо.
  assert.deepEqual(upTos(at(auto(MON, 540, { endsAt: 22 * H }), MON, 22.5 * H).v), [])
  assert.deepEqual(upTos(auto(MON, 12 * H).v), [])
})

test('відкрито аж серед ночі: хто каже, що не лягає, тому віримо, а мовчазний ранок є ранком', () => {
  const k = auto(MON, 14 * H); touch(k); at(k, MON, 27 * H)
  touch(k); assert.equal(dayRec(k.world, MON).up, null)
  k.do(setUpTo(k.v, 30 * H)); assert.ok(dayRec(k.world, MON).up)
  assert.equal(visit(k, MON, 28.5 * H)[0], MON)
})

test('лягати раніше: на півгодини від того, як виходить насправді, і без докору за пізню ніч', () => {
  const k = auto(MON, 540, { aimEnd: 23 * H }), d = evenings(k, MON, 27.5 * H, 27.5 * H, 27.5 * H)
  at(k, d, 22 * H); assert.equal(aimedEnd(k.v), 27 * H); assert.equal(eveningOf(k.v), 27 * H)
  // Слухається щовечора: доходить до мети й там лишається.
  let day = d, n = 0; const goal = () => eveningOf(at(k, day, 20 * H).v)
  while (goal() > 23 * H && n < 60) { const e = goal(); day = evenings(k, day, e); n++ }
  assert.ok(n >= 15 && n <= 40, `${n}`)
  day = evenings(k, day, goal()); assert.equal(goal(), 23 * H)
  // Одна пізня ніч нічого не зриває, а якщо режим з'їхав, відлік іде звідти.
  day = evenings(k, day, 28 * H); assert.ok(goal() <= 23.5 * H, `${goal()}`)
  day = evenings(k, day, 27 * H, 27 * H, 27 * H); assert.equal(goal(), 26.5 * H)
  // Мети не названо: нічого не міняється.
  k.do([{ table: 'me', id: 'me', set: { aimEnd: null } }]); assert.equal(aimedEnd(k.v), null)
})

test('лягати раніше: вечір вкорочує план, але нічого не замикає', () => {
  const k = new Kit(MON, 540, { aimEnd: 23 * H }), whole = capacityOf(k.v).min
  at(k, MON, 21 * H); assert.ok(capacityOf(k.v).min < whole)
  at(k, MON, 25 * H); assert.equal(capacityOf(k.v).min, 30)
})

test('нагадування про вечір: лише коли просили, раз, за пів години, і мовчить після «Досить»', () => {
  const k = auto(MON, 540, { aimEnd: 23 * H, endsAt: null }); touch(k)
  const beds = () => ringing(k.v).filter(n => n.kind === 'bed').map(n => n.id)
  at(k, MON, 22 * H + 45); assert.deepEqual(beds(), [])
  k.do([{ table: 'me', id: 'me', set: { notices: { bed: true } } }])
  assert.deepEqual([beds(), ringing(k.v, key => key === `bed:${MON}`).length], [[`bed:${MON}`], 0])
  at(k, MON, 20 * H); assert.equal(nextRing(k.v), instantOf(MON, 22.5 * H, k.now.zone, 0))
  k.do(setUpTo(k.v, 26 * H)); at(k, MON, 22 * H + 45); assert.deepEqual(beds(), [])
  at(k, MON, 25 * H + 40); assert.deepEqual(beds(), [`bed:${MON}`])
  k.do(closeDay(k.v).changes); assert.deepEqual(beds(), [])
})

test('сповіщення: пізній ранок настає пізніше, а вибрана людиною година не рухається', () => {
  const k = auto(); let d = evenings(k, MON, 28 * H, 28 * H, 28 * H, 28 * H)
  at(k, d, 14 * H)
  assert.deepEqual([prefsNow(k.v).quietFrom, prefsNow(k.v).quietTo, prefsNow(k.v).morningMin], [4 * H, 12 * H, 13 * H])
  k.card('Податки', { due: addDays(d, 1), touchedAt: 0 })
  d = evenings(k, d, 28 * H)
  const first = () => { let n = 0; at(k, d, 4.1 * H); while (n++ < 200) { const r = ringing(k.v).find(x => x.kind === 'day'); if (r) return minuteOfDay(k.now); k.wait(15) } return -1 }
  assert.ok(Math.abs(first() - 13 * H) <= 15, `${first()}`)
  k.do([{ table: 'me', id: 'me', set: { notices: { morningMin: 7 * H, quietFrom: 23 * H, quietTo: 6 * H } } }])
  assert.deepEqual([prefsNow(k.v).quietFrom, prefsNow(k.v).morningMin], [23 * H, 7 * H])
})

test('поки день триває після світанку, будильник не дзвонить у минуле, а денний запас не починається наново', () => {
  const k = auto(MON, 20 * H); visit(k, MON, 20 * H, 23 * H, 26 * H, 29 * H, 32.5 * H)
  assert.equal(k.v.day, MON)
  for (const m of [32.6, 33.5, 34]) { at(k, MON, m * H); assert.ok(nextRing(k.v) > k.now.at) }
  at(k, MON, 32.6 * H)
  assert.equal(saidToday(k.v, [[`limit:${MON}`, instantOf(MON, 31 * H, k.now.zone, 0)]]), 1)
  // Подія ранку нової доби дзвонить своєю чергою, хоч аркуш ще вчорашній.
  k.card('Лікар', { at: { day: TUE, min: 9 * H, roadMin: 0 }, touchedAt: 0 })
  at(k, MON, 32.8 * H); assert.ok(ringing(k.v).some(n => n.kind === 'event'))
})

test('таймер, пущений до світанку, не стає забутим о четвертій', () => {
  const k = auto(MON, 20 * H); visit(k, MON, 20 * H, 23 * H, 26 * H)
  const c = k.card('Креслення', { estimateMin: 120 }); at(k, MON, 26.5 * H); k.do(setUpTo(k.v, 32 * H)); k.run(c); at(k, MON, 28.3 * H); touch(k)
  assert.notEqual(timer(k.v)!.signal, 'forgot')
  assert.equal(timer(k.v)!.min, 108)
})

test('поїздку, закриту людиною на світанку, програма не відкриває знову', () => {
  const k = auto(MON, 20 * H); visit(k, MON, 20 * H, 23 * H, 26 * H, 28.5 * H)
  const trip = k.card('Поїздка', { at: { day: MON, min: 600, roadMin: 0, to: WED } })
  k.do([{ table: 'cards', id: trip, set: { state: 'done', doneAt: k.now.at, doneDay: k.v.day } }])
  assert.deepEqual(resumeTrips(k.world, k.v.day, k.now.zone), [])
})

test('копія з файла не вирішує, чи лягала людина', () => {
  const k = auto(MON, 20 * H), file = k.world; visit(k, MON, 20 * H, 23 * H, 26 * H, 29 * H)
  const back = apply(k.world, backTo(k.v, file))
  assert.equal(today(back, k.now), MON)
})

test('сказаний серед вечора час рахується, доки людина сидить', () => {
  const k = auto(MON, 21 * H); touch(k); k.do(setUpTo(k.v, 28 * H)).do(setToday(k.v, 300))
  assert.equal(capacityOf(k.v).min, 210)
  assert.equal(look(k.world, k.now).day, MON)
})

test('будь-які ночі: день не йде назад, не тягнеться довше за півтори доби, а після шести годин сну він новий', () => {
  for (let seed = 1; seed <= 150; seed++) {
    const r = rng(seed), k = auto(MON, 10 * H); let up = 10 * H, day = touch(k), begun = k.now.at
    for (let i = 0; i < 12; i++) {
      const bed = up + (12 + r() * 10) * H // неспання від 12 до 22 годин
      for (let m = up; m < bed; m += (0.2 + r() * 3.5) * H) {
        const now = touch(at(k, MON, m))
        assert.ok(now >= day, `${seed}: день пішов назад`)
        if (now > day) begun = k.now.at
        assert.ok(k.now.at - begun < 36 * H * 60_000, `${seed}: день завдовжки ${(k.now.at - begun) / 3_600_000}`)
        const gone = daysBetween(now, dayAt(k.now.at, k.now.zone, 240)); assert.ok(gone === 0 || gone === 1)
        if (gone) assert.ok(minuteOfDay(k.now) >= 240 && minuteOfDay(k.now) <= 18 * H, `${seed}: ${minuteOfDay(k.now)}`)
        day = now
      }
      up = bed + (6 + r() * 4) * H
    }
    assert.ok(usualEnd(k.v) >= LIMITS.nightAt && usualEnd(k.v) <= LIMITS.nightMax)
  }
})

test('перша пізня ніч: справа не влазить, і серед виходів є «ще не лягаю» саме до тієї години, якої досить', () => {
  const k = auto(); visit(k, MON, 14 * H, 22 * H, 23.5 * H); at(k, MON, 24.5 * H); touch(k)
  const id = k.card('Звіт', { estimateMin: 60 }), r = place(k.v, id), more = !r.ok ? r.options.find(o => o.kind === 'more') : null
  assert.ok(more?.kind === 'more' && more.upTo === 28 * H, JSON.stringify(r))
  k.do(sayMore(k.v, more))
  assert.equal(place(k.v, id).ok, true)
  assert.equal(dayRec(k.world, MON).free, null) // скільки часу на справи, далі рахує програма
  // Хто назвав годину сам, тому серед ночі її не пропонуємо рухати.
  const said = auto(MON, 540, { endsAt: 22 * H }); visit(said, MON, 14 * H, 22 * H); at(said, MON, 24.5 * H)
  const no = place(said.v, said.card('Звіт', { estimateMin: 60 }))
  assert.ok(!no.ok && !no.options.some(o => o.kind === 'more'))
})
