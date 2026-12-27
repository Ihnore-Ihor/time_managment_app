import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addDays, calendarDay, clockOf, dayState, finish, instantAt, keysOf, later, letGo, nextRing, noticePrefs, openDay, place, placementId, proposeDay,
  deadlines, isLive, pickOne, repeatOf, reviewList, ringing, surface, waitOn, rollEvents, setBell, setEvent, stop, tomorrowBell, undo, waitFor, apply, lowPower, dayBroke,
  type Notice, type NoticePrefs,
} from '../src/index.ts'
import { Kit } from './kit.ts'

const MON = '2026-03-02', TUE = '2026-03-03', WED = '2026-03-04', FRI = '2026-03-06', SAT = '2026-03-07'
const at = (day: string, min: number, roadMin = 0) => ({ day, min, roadMin })
const H = 60
const what = (k: Kit, heard = new Set<string>(), sent = 0) => ringing(k.v, key => heard.has(key), sent)
const names = (k: Kit, list: Notice[]) => list.map(n => `${n.kind}${n.cardId ? ` ${k.c(n.cardId).title}` : ''}`)
const event = (k: Kit, id: string, when: ReturnType<typeof at>) => k.do(setEvent(k.v, id, when))
const put = (k: Kit, id: string, day: string) => { const r = place(k.v, id, { day }); assert.ok(r.ok); if (r.ok) k.do(r.changes) }
const prefs = (k: Kit, notices: Partial<NoticePrefs>) => k.do([{ table: 'me', id: 'me', set: { notices } }])
/** Прожити час так, як це робить сервер: прокидатись лише тоді, коли сказав nextRing. */
function live(k: Kit, until: number): { min: string; n: Notice }[] {
  const heard = new Set<string>(), out: { min: string; n: Notice }[] = []
  let sent = 0, day = k.v.day, guard = 0
  for (;;) {
    if (k.v.day !== day) { day = k.v.day; sent = 0 }
    for (const n of ringing(k.v, x => heard.has(x), sent)) {
      keysOf(n).forEach(x => heard.add(x))
      if (n.kind !== 'event' && n.kind !== 'bell') sent++
      const c = clockOf(k.now.at, k.now.zone)
      out.push({ min: `${c.day.slice(8)} ${String(Math.floor(c.min / 60)).padStart(2, '0')}:${String(c.min % 60).padStart(2, '0')}`, n })
    }
    const next = nextRing(k.v, x => heard.has(x))
    assert.ok(next > k.now.at, 'наступна мить завжди попереду')
    assert.ok(++guard < 500, 'не крутиться на місці')
    if (next > until) return out
    k.now = { ...k.now, at: next }
  }
}

test('подія лягає на свій день одразу, стоїть першою й не питає місця', () => {
  const k = new Kit(MON)
  const big = k.card('Стаття', { estimateMin: 150 })
  put(k, big, TUE)
  const doc = k.card('Лікар', { estimateMin: 60 })
  k.do(setEvent(k.v, doc, at(TUE, 14 * H)))
  const day = dayState(k.v, TUE)
  assert.deepEqual(day.cards.map(c => c.cardId).sort(), [big, doc].sort())
  assert.ok(k.world.placements[placementId(doc, TUE)]!.at < k.world.placements[placementId(big, TUE)]!.at + 86_400_000 * 2)
  assert.ok(day.loadMin > day.capacity.min, 'день чесно каже, що він переповнений')
  assert.ok(!proposeDay(k.v).some(p => p.cardId === doc), 'наперед її не пропонують')
  k.to(TUE)
  k.do(openDay(k.v))
  assert.ok(!pickOne(k.v).some(p => p.cardId === doc), '«дай одну» не радить лікаря о дев’ятій')
  assert.ok(lowPower(k.v).changes.every(c => c.table !== 'placements' || !c.id.startsWith(doc)), 'мало сил не скасовує лікаря')
  assert.ok(dayBroke(k.v).keep.includes(doc))
})

test('перекласти подію на інший день означає перенести її; година лишається', () => {
  const k = new Kit(MON)
  const doc = k.card('Лікар')
  k.do(setEvent(k.v, doc, at(TUE, 14 * H, 20)))
  const before = k.world
  const r = place(k.v, doc, { day: FRI })
  assert.ok(r.ok)
  if (r.ok) k.do(r.changes)
  assert.deepEqual(k.c(doc).at, at(FRI, 14 * H, 20))
  assert.notEqual(k.world.placements[placementId(doc, TUE)]!.offAt, null)
  if (r.ok) assert.deepEqual(apply(k.world, undo(before, r.changes)).cards[doc]!.at, at(TUE, 14 * H, 20))
  // Почати готуватись сьогодні не переносить подію.
  k.run(doc)
  assert.equal(k.c(doc).at!.day, FRI)
  assert.equal(k.world.placements[placementId(doc, FRI)]!.offAt, null)
})

test('нічна подія належить ще вчорашньому дню', () => {
  const k = new Kit(MON)
  const train = k.card('Потяг')
  k.do(setEvent(k.v, train, at(TUE, 2 * H)))
  assert.equal(k.world.placements[placementId(train, MON)]!.offAt, null)
  assert.equal(calendarDay(k.world, MON, 2 * H), TUE)
  assert.equal(instantAt(k.world, at(TUE, 2 * H), k.now.zone), k.to(MON, 2 * H).now.at)
})

test('подія, що повторюється, тримає свій день тижня й сама лягає на аркуш', () => {
  const k = new Kit(MON)
  const lesson = k.card('Урок', { repeat: { everyDays: 7, from: 'done' } })
  k.do(setEvent(k.v, lesson, at(MON, 18 * H)))
  k.to(TUE)
  k.do(finish(k.v, lesson)!.changes) // відмітили аж наступного дня
  const next = Object.values(k.world.cards).find(c => c.id !== lesson)!
  assert.deepEqual([next.at, next.due, next.state], [at('2026-03-09', 18 * H), null, 'sleeping'])
  k.to('2026-03-09')
  k.do(openDay(k.v))
  assert.equal(k.world.placements[placementId(next.id, '2026-03-09')]!.offAt, null)
  const once = openDay(k.v)
  assert.deepEqual(once, [], 'вдруге нічого не міняє')
})

test('подію, що повторюється, забули відмітити: наступного разу вона все одно є і дзвонить', () => {
  const k = new Kit(MON)
  const lesson = k.card('Урок', { repeat: { everyDays: 7, from: 'done' }, checks: [{ id: 'a', title: 'Зошит', done: true }] })
  k.do(setEvent(k.v, lesson, at(MON, 18 * H)))
  k.to('2026-03-18') // два понеділки минули, програму не відкривали
  k.do(openDay(k.v))
  assert.deepEqual(k.c(lesson).at, at('2026-03-23', 18 * H))
  assert.equal(k.c(lesson).checks[0]!.done, false)
  assert.equal(Object.values(k.world.cards).length, 1, 'пропущене не множиться')
  assert.deepEqual(openDay(k.v), [])
  k.to('2026-03-23'); k.do(openDay(k.v))
  assert.equal(k.world.placements[placementId(lesson, '2026-03-23')]!.offAt, null)
  assert.deepEqual(live(k, k.to('2026-03-23').now.at + 12 * H * 60_000).map(x => x.min), ['23 17:45'])
  // Згадали у вівторок: відмічено минулий урок, а наступний нікуди не дівся.
  k.to('2026-03-24'); k.do(openDay(k.v)); k.do(finish(k.v, lesson)!.changes)
  const next = Object.values(k.world.cards).filter(c => c.state !== 'done')
  assert.deepEqual(next.map(c => c.at), [at('2026-03-30', 18 * H)])
  // А якщо відмітили наперед той, що вже має свою картку, лишається ще наступний.
  k.do(finish(k.v, next[0]!.id)!.changes)
  assert.deepEqual(Object.values(k.world.cards).filter(c => c.state !== 'done').map(c => c.at!.day), ['2026-04-06'])
})

test('щоденна подія перед самим світанком дзвонить щодня, хоч програму й не відкривали', () => {
  const k = new Kit(MON)
  const pill = k.card('Ліки', { repeat: { everyDays: 1, from: 'done' } })
  k.do(setEvent(k.v, pill, at(MON, 4 * H + 30)))
  const heard = new Set<string>(), rang: string[] = []
  for (const until = k.now.at + 72 * H * 60_000; k.now.at < until;) {
    k.do(rollEvents(k.world, k.v.day)) // так само робить сервер перед кожним поглядом
    for (const n of ringing(k.v, x => heard.has(x))) { keysOf(n).forEach(x => heard.add(x)); if (n.kind === 'event') rang.push(clockOf(k.now.at, k.now.zone).day) }
    k.now = { ...k.now, at: nextRing(k.v, x => heard.has(x)) }
  }
  assert.deepEqual(rang, [TUE, WED, '2026-03-05'])
})

test('перед подією дзвонить один раз, за п’ятнадцять хвилин до виходу', () => {
  const k = new Kit(MON)
  const doc = k.card('Лікар')
  k.do(setEvent(k.v, doc, at(MON, 14 * H, 30)))
  const got = live(k, k.now.at + 12 * H * 60_000)
  assert.deepEqual(got.map(x => [x.min, x.n.kind]), [['02 13:15', 'event']])
})

test('зроблене, відпущене, перенесене й почате не дзвонить', () => {
  const stage = () => { const k = new Kit(MON); const id = k.card('Дзвінок'); k.do(setEvent(k.v, id, at(MON, 14 * H))); return { k, id } }
  const ring = (k: Kit) => names(k, what(k.to(MON, 13 * H + 45)))
  const a = stage(); assert.deepEqual(ring(a.k), ['event Дзвінок'])
  const b = stage(); b.k.do(finish(b.k.v, b.id)!.changes); assert.deepEqual(ring(b.k), [])
  const c = stage(); c.k.do(letGo(c.k.v, c.id)); assert.deepEqual(ring(c.k), [])
  const d = stage(); d.k.do(setEvent(d.k.v, d.id, at(TUE, 14 * H))); assert.deepEqual(ring(d.k), [])
  const e = stage(); e.k.to(MON, 13 * H + 40).run(e.id); assert.deepEqual(ring(e.k), [])
  const f = stage(); f.k.to(MON, 14 * H + 6); assert.deepEqual(what(f.k), [], 'запізніле не дзвонить')
})

test('подія за десять хвилин від запису дзвонить на початку, а не одразу', () => {
  const k = new Kit(MON)
  const id = k.card('Дзвінок')
  k.do(setEvent(k.v, id, at(MON, 9 * H + 10)))
  assert.deepEqual(live(k, k.now.at + 120 * 60_000).map(x => x.min), ['02 09:10'])
})

test('власний вибір у картці сильніший за налаштування', () => {
  const k = new Kit(MON)
  const id = k.card('Захист', { remind: [120, 10] })
  k.do(setEvent(k.v, id, at(MON, 16 * H)))
  assert.deepEqual(live(k, k.now.at + 10 * H * 60_000).map(x => x.min), ['02 14:00', '02 15:50'])
  const q = new Kit(MON)
  const quiet = q.card('Захист', { remind: [] })
  q.do(setEvent(q.v, quiet, at(MON, 16 * H)))
  assert.deepEqual(live(q, q.now.at + 10 * H * 60_000), [])
  const off = new Kit(MON)
  prefs(off, { event: false })
  event(off, off.card('Лікар'), at(MON, 16 * H))
  event(off, off.card('Потяг', { remind: [30] }), at(MON, 17 * H))
  assert.deepEqual(names(off, live(off, off.now.at + 10 * H * 60_000).map(x => x.n)), ['event Потяг'])
})

test('власне нагадування дзвонить і в тишу, і у вихідний; відкладене також', () => {
  const k = new Kit(SAT, 10 * H)
  const id = k.card('Ліки')
  k.do(setBell(k.v, id, { day: SAT, min: 23 * H }))
  assert.deepEqual(names(k, what(k.to(SAT, 23 * H))), ['bell Ліки'])
  k.do(later(k.v, id, 10))
  assert.deepEqual(what(k), [])
  assert.deepEqual(names(k, what(k.wait(10))), ['bell Ліки'])
  k.do(tomorrowBell(k.v, id))
  assert.deepEqual(k.c(id).bell, { day: '2026-03-09', min: 540 }, 'завтра неділя, тож понеділок')
})

test('кілька пропущених нагадувань про ту саму подію звучать одним', () => {
  const k = new Kit(MON)
  event(k, k.card('Потяг', { remind: [60, 30, 15] }), at(MON, 14 * H))
  const got = what(k.to(MON, 13 * H + 50))
  assert.equal(got.length, 1)
  assert.match(got[0]!.id, /:15$/)
})

/* ---------- раз на день ---------- */

const closed = (k: Kit, day: string) => { k.to(day, 9 * H); return k } // програму ще не відкривали

test('ранковий список: події дня, строк сьогодні й завтра, повернене з чекання', () => {
  const k = new Kit(MON)
  event(k, k.card('Лікар'), at(TUE, 14 * H))
  k.card('Звіт', { due: TUE, estimateMin: 30 })
  k.card('Лист', { due: WED, estimateMin: 15 })
  { const id = k.card('Відповідь Олени'); k.do(waitFor(k.v, id, TUE)) }
  k.card('Колись')
  closed(k, TUE)
  const [n] = what(k)
  assert.equal(n!.kind, 'day')
  assert.deepEqual(n!.items.map(i => `${i.why} ${k.c(i.cardId!).title}`), ['event Лікар', 'last Звіт', 'eve Лист', 'back Відповідь Олени'])
})

test('порожнього списку не буває, і якщо програму вже відкрито, він мовчить', () => {
  const k = closed(new Kit(MON), TUE)
  assert.deepEqual(what(k), [])
  k.card('Звіт', { due: TUE })
  assert.equal(what(k).length, 1)
  k.do(openDay(k.v))
  assert.deepEqual(what(k), [])
})

test('дрібне нагадує напередодні, велике тоді, коли ще встигаєш без надриву', () => {
  const first = (estimateMin: number, due: string) => {
    const k = new Kit(MON)
    const id = k.card('Справа', { due, estimateMin })
    const got: string[] = []
    const heard = new Set<string>()
    for (let d = TUE; d <= due; d = addDays(d, 1)) {
      closed(k, d)
      for (const n of what(k, heard)) { keysOf(n).forEach(x => heard.add(x)); got.push(...n.items.map(i => `${d} ${i.why}`)) }
    }
    void id
    return got
  }
  assert.deepEqual(first(30, '2026-03-20'), ['2026-03-19 eve', '2026-03-20 last'])
  const big = first(600, '2026-03-20')
  assert.match(big[0]!, / start$/)
  assert.ok(big[0]! < '2026-03-14', `десять годин роботи не лишають на останні дні: ${big}`)
  assert.equal(big.filter(x => x.endsWith('start')).length, 1, 'кажемо один раз, а не щоранку')
  assert.ok(first(600, '2026-04-20')[0]! > '2026-04-01', 'і не за місяць')
})

test('строк у понеділок: кажемо в п’ятницю, а не у вихідний', () => {
  const k = new Kit(MON)
  k.card('Звіт', { due: '2026-03-09', estimateMin: 30 })
  assert.deepEqual(what(closed(k, FRI))[0]!.items.map(i => i.why), ['eve'])
  assert.deepEqual(what(closed(k, SAT)), [])
  assert.deepEqual(what(closed(k, '2026-03-08')), [])
  assert.deepEqual(what(closed(k, '2026-03-09'))[0]!.items.map(i => i.why), ['last'])
})

test('те, що вже стоїть на дні до строку або вже почате, не нагадуємо', () => {
  const k = new Kit(MON)
  const a = k.card('Звіт', { due: FRI, estimateMin: 30 })
  put(k, a, FRI)
  assert.deepEqual(what(closed(k, '2026-03-05')), [])
  const b = new Kit(MON)
  const big = b.card('Диплом', { due: '2026-03-12', estimateMin: 600 })
  b.run(big).wait(40).do(stop(b.v))
  for (const d of [TUE, WED, '2026-03-05']) assert.deepEqual(what(closed(b, d)), [], d)
})

test('строк цілі звучить як ціль, а не як десять справ', () => {
  const k = new Kit(MON)
  const { goal, dirs } = k.goal('Диплом')
  k.do([{ table: 'goals', id: goal, set: { due: '2026-03-13' } }])
  for (let i = 0; i < 5; i++) k.card(`Розділ ${i}`, { directionId: dirs[0]!, estimateMin: 120 })
  const [n] = what(closed(k, TUE))
  assert.deepEqual(n!.items.map(i => [i.why, i.goalId, i.cardId]), [['start', goal, null]])
  k.do([{ table: 'goals', id: goal, set: { state: 'asleep' } }])
  assert.deepEqual(what(k), [], 'ціль спить, її дати мовчать')
})

test('рання подія попереджає напередодні: завтрашній список до неї не встигне', () => {
  const k = new Kit(MON)
  event(k, k.card('Літак'), at(WED, 7 * H, 90))
  const [n] = what(closed(k, TUE))
  assert.deepEqual(n!.items.map(i => [i.why, i.day]), [['event', WED]])
  // Дзвінок о 5:15 приходить навіть у тишу: годину назвала людина.
  assert.deepEqual(names(k, what(k.to(WED, 5 * H + 15))), ['event Літак'])
})

test('цілі доби в картці приходять ранковим списком', () => {
  const k = new Kit(MON)
  event(k, k.card('Весілля', { remind: [3 * 1440, 60] }), at(FRI, 15 * H))
  assert.deepEqual(what(closed(k, TUE))[0]!.items.map(i => i.why), ['event'])
  assert.deepEqual(what(closed(k, WED)), [])
  const d = new Kit(MON)
  d.card('Візитки', { due: FRI, remind: [3 * 1440] })
  assert.deepEqual(what(closed(d, TUE))[0]!.items.map(i => i.why), ['eve'])
  assert.deepEqual(what(closed(d, '2026-03-05')), [], 'напередодні людина не просила')
})

test('«за день» звучить і тоді, коли програму зранку вже відкрили: на аркуші завтрашнього немає', () => {
  const k = new Kit(MON), id = k.card('Виступ', { remind: [1440, 60] })
  event(k, id, at(WED, 14 * H))
  k.open(TUE, 8 * H).do(openDay(k.v))
  assert.deepEqual(what(k), [], 'о восьмій ще рано')
  assert.equal(clockOf(nextRing(k.v), k.now.zone).min, 9 * H)
  const [n, ...more] = what(k.to(TUE))
  assert.deepEqual([n!.kind, n!.cardId, n!.items.length, more.length], ['bell', id, 1, 0])
  assert.match(n!.id, /^bell:.+:\d{4}-\d\d-\d\dT\d{4}$/, 'програма впізнає його за назвою')
  assert.deepEqual(what(k, new Set(keysOf(n!))), [], 'двічі не звучить')
  assert.equal(what(k.to(TUE, 19 * H)).length, 1, 'хто відкрив програму аж увечері, теж дізнається')
  assert.deepEqual(what(k.to(WED, 9 * H)).flatMap(x => x.items.map(i => i.key.slice(-2))), ['d0'], 'наступного дня «завтра» вже ні до чого')
  // Список, який уже прозвучав на іншому пристрої, вдруге тим самим не озивається.
  const list = what(closed(new Kit(MON).do([{ table: 'cards', id, set: k.c(id) }]), TUE))[0]!
  assert.equal(list.kind, 'day')
  assert.deepEqual(what(k.to(TUE, 10 * H), new Set(keysOf(list))), [])
})

test('«за день» для строку й для дня без години: не заважають ні вимикачі, ні вихідний; щойно поставлене мовчить', () => {
  const k = new Kit(MON)
  prefs(k, { morning: false, due: false, hazy: false })
  k.card('Внесок', { due: WED, remind: [1440] })
  k.card('Заява', { due: WED })
  const id = k.card('Екскурсія', { remind: [0, 1440] })
  k.do(setEvent(k.v, id, { day: WED, min: 720, roadMin: 0, noHour: true }))
  assert.deepEqual(what(closed(k, TUE))[0]!.items.map(i => i.why), ['event', 'eve'])
  k.do([{ table: 'days', id: TUE, set: { kind: 'off' } }])
  assert.deepEqual(what(k)[0]!.items.map(i => i.why), ['event', 'eve'])
  k.do([{ table: 'days', id: TUE, set: { seen: true } }])
  assert.deepEqual(names(k, what(k)).sort(), ['bell Внесок', 'bell Екскурсія'])
  assert.deepEqual(what(k.to(WED)).map(n => n.items.map(i => i.key.slice(-2))), [['d0']], 'того дня просили лише про екскурсію')
  const now = new Kit(TUE, 22 * H)
  now.card('Внесок', { due: WED, remind: [1440] })
  assert.deepEqual(what(now), [], 'поставлене о десятій вечора не дзвонить тієї ж миті')
})

test('з двох нагадувань, пропущених разом, раніше не озивається після пізнішого', () => {
  const k = new Kit(MON), id = k.card('Лікар', { remind: [15, 60] })
  event(k, id, at(TUE, 14 * H))
  k.to(TUE, 13 * H + 50)
  const first = what(k)
  assert.equal(first.length, 1)
  assert.deepEqual(what(k, new Set(first.flatMap(keysOf))), [])
})

test('повернулось у вихідні: каже перший робочий ранок, якщо програму не відкривали', () => {
  const k = new Kit(FRI)
  k.card('Відповідь', { state: 'waiting', until: SAT })
  const next = '2026-03-09'
  assert.deepEqual(what(closed(k, next))[0]?.items.map(i => i.why), ['back'])
  k.do([{ table: 'days', id: '2026-03-08', set: { seen: true } }])
  assert.deepEqual(what(k), [])
})

test('відпочинок: вихідний, хвороба, мало сил, закритий день і 11 годин після пізньої роботи', () => {
  const k = new Kit(MON)
  k.card('Звіт', { due: WED, estimateMin: 30 })
  closed(k, TUE)
  assert.equal(what(k).length, 1)
  const with_ = (set: object) => { const x = new Kit(MON); x.world = { ...k.world, days: { ...k.world.days, [TUE]: { ...k.v.world.days[MON]!, id: TUE, seen: false, ...set } } }; return closed(x, TUE) }
  assert.deepEqual(what(with_({ kind: 'off' })), [])
  assert.deepEqual(what(with_({ low: true })), [])
  assert.deepEqual(what(with_({ closedAt: 1 })), [])
  const night = new Kit(MON, 22 * H)
  night.card('Звіт', { due: WED, estimateMin: 30 })
  const late = night.card('Пізня робота', { estimateMin: 60 })
  night.run(late).wait(90).do(stop(night.v)) // до 23:30
  assert.deepEqual(what(closed(night, TUE)), [], 'о дев’ятій ще рано')
  assert.equal(what(night.to(TUE, 10 * H + 31)).length, 1)
})

test('тиша зсуває список програми, і через північ, і вдень', () => {
  const k = new Kit(MON)
  prefs(k, { morningMin: 7 * H, quietFrom: 22 * H, quietTo: 8 * H })
  k.card('Звіт', { due: TUE })
  assert.deepEqual(what(k.to(TUE, 7 * H + 30)), [])
  assert.equal(what(k.to(TUE, 8 * H)).length, 1)
  prefs(k, { morningMin: 13 * H, quietFrom: 12 * H, quietTo: 14 * H })
  assert.deepEqual(what(k.to(TUE, 13 * H + 30)), [])
  assert.equal(what(k.to(TUE, 14 * H)).length, 1)
})

/* ---------- поки йде таймер ---------- */

test('метр скінчився: один раз на день, і лише поки таймер іде', () => {
  const k = new Kit(MON)
  k.run(k.card('Стаття', { estimateMin: 240 })).wait(200)
  k.run(k.card('Лист', { estimateMin: 90 }))
  const { ceil } = dayState(k.v).capacity
  const got = live(k, k.now.at + 9 * H * 60_000).filter(x => x.n.signal === 'shut')
  assert.equal(got.length, 1)
  assert.ok(Math.abs((got[0]!.n.at - new Kit(MON).now.at) / 60_000 - ceil) <= 1, 'саме тоді, коли скінчився')
  k.do(stop(k.v))
  assert.deepEqual(what(k), [])
})

test('забутий таймер питає сам, міра справи мовчить, доки не ввімкнуть', () => {
  const k = new Kit(MON)
  k.run(k.card('Лист', { estimateMin: 15 }))
  assert.deepEqual(live(k, k.now.at + 5 * H * 60_000).map(x => x.n.signal), ['forgot'])
  const t = new Kit(MON)
  prefs(t, { timer: true })
  t.run(t.card('Лист', { estimateMin: 15 }))
  assert.deepEqual(live(t, t.now.at + 5 * H * 60_000).map(x => x.n.signal), ['box', 'forgot'])
})

test('денний запас: від себе не більше двох, події понад нього', () => {
  const k = new Kit(MON)
  prefs(k, { timer: true, perDay: 1 })
  k.run(k.card('Лист', { estimateMin: 30 }))
  event(k, k.card('Лікар'), at(MON, 11 * H))
  assert.deepEqual(live(k, k.now.at + 3 * H * 60_000).map(x => x.n.kind), ['event', 'limit'], 'єдине місце береже межу дня')
  assert.equal(noticePrefs(k.world).leadMin, 15)
})

test('усе вимкнено: тиша, крім того, що людина попросила сама', () => {
  const k = new Kit(MON)
  prefs(k, { event: false, morning: false, due: false, limit: false, timer: false })
  event(k, k.card('Лікар'), at(TUE, 14 * H))
  k.card('Звіт', { due: TUE })
  { const id = k.card('Ліки'); k.do(setBell(k.v, id, { day: TUE, min: 20 * H })) }
  assert.deepEqual(names(k, live(k, k.now.at + 48 * H * 60_000).map(x => x.n)), ['bell Ліки'])
})

test('перехід на літній час і чужий пояс не зсувають годину', () => {
  const k = new Kit('2026-03-27', 9 * H) // у ніч на 29 березня стрілки йдуть уперед
  event(k, k.card('Потяг'), at('2026-03-29', 10 * H))
  assert.deepEqual(live(k, k.now.at + 4 * 24 * H * 60_000).filter(x => x.n.kind === 'event').map(x => x.min), ['29 09:45'])
  const z = new Kit(MON)
  event(z, z.card('Дзвінок'), at(TUE, 14 * H))
  z.now = { ...z.now, zone: 'America/New_York' }
  assert.deepEqual(live(z, z.now.at + 3 * 24 * H * 60_000).filter(x => x.n.kind === 'event').map(x => x.min), ['03 13:45'], 'за місцевим годинником')
})

/* ---------- подія минула, а її не відмітили ---------- */

test('подію, що минула, наступного дня не пропонують робити, і часу до строку цілі вона не просить', () => {
  const k = new Kit(MON), { goal, dirs } = k.goal('Курс')
  k.do([{ table: 'goals', id: goal, set: { due: '2026-03-20' } }])
  const past = k.card('Перший залік', { directionId: dirs[0]!, estimateMin: 180 }), next = k.card('Конспект', { directionId: dirs[0]!, estimateMin: 60 })
  event(k, past, at(TUE, 10 * H))
  k.open(TUE, 8 * H).do(openDay(k.v)).open(WED).do(openDay(k.v))
  assert.deepEqual(proposeDay(k.v).map(p => p.cardId), [next])
  assert.deepEqual(deadlines(k.v).map(r => r.cardIds), [[next]])
  assert.equal(surface(k.v).up.filter(id => id === next).length, 1)
  assert.deepEqual(reviewList(k.v).map(r => [r.cardId, r.why]), [[past, 'passed']], 'про неї питає огляд тижня')
})

test('справа «після уроку» дочікується його, хоч сам урок щотижневий і його не відмітили', () => {
  const k = new Kit(MON), lesson = k.card('Урок', { repeat: { everyDays: 7, from: 'calendar', days: [1] } }), after = k.card('Розібрати записи')
  event(k, lesson, at(TUE, 18 * H))
  k.do(waitOn(k.v, after, { id: lesson }))
  k.open(TUE).do(openDay(k.v))
  assert.equal(isLive(k.world, k.c(after), TUE), false)
  k.open(WED).do(openDay(k.v))
  assert.equal(k.c(lesson).at!.day, '2026-03-10')
  assert.equal(isLive(k.world, k.c(after), WED), true)
  assert.deepEqual(openDay(k.v), [], 'повторний виклик нічого не міняє')
})

test('хто сів готуватися до події зранку, про вихід усе одно почує', () => {
  const k = new Kit(MON), id = k.card('Виступ', { estimateMin: 60 })
  event(k, id, at(MON, 14 * H, 30))
  k.to(MON, 11 * H).run(id)
  assert.deepEqual(names(k, what(k.to(MON, 13 * H + 15))).filter(n => n.startsWith('event')), ['event Виступ'])
})

test('забутий на ніч таймер не будить сервер щохвилини, а після тиші питає сам', () => {
  const k = new Kit(MON, 20 * H), id = k.card('Текст', { estimateMin: 60 })
  k.run(id)
  let wakes = 0
  const heard = new Set<string>(), said: string[] = []
  for (const end = k.now.at + 40 * H * 60_000; k.now.at < end; wakes++) {
    for (const n of what(k, heard)) { keysOf(n).forEach(x => heard.add(x)); said.push(`${n.signal} ${clockOf(k.now.at, k.now.zone).min}`) }
    k.now = { ...k.now, at: nextRing(k.v, x => heard.has(x)) }
  }
  assert.deepEqual(said, [`forgot ${8 * H}`])
  assert.ok(wakes < 15, `прокинувся ${wakes} разів`)
})

test('щомісячний строк нагадує про новий місяць, навіть якщо минулий забули відмітити', () => {
  const k = new Kit(MON)
  k.card('Внесок', { due: MON, repeat: repeatOf({ date: 2 }) })
  const on = (day: string) => what(closed(k, day)).flatMap(n => n.items.map(i => `${i.why} ${i.day}`))
  assert.deepEqual(on('2026-03-31'), [])
  assert.deepEqual(on('2026-04-01'), ['eve 2026-04-02'])
  assert.deepEqual(on('2026-04-02'), ['last 2026-04-02'])
})

test('справа, що чекає на когось, теж має встигнути до свого строку', () => {
  const k = new Kit(MON), id = k.card('Звіт', { estimateMin: 3000, due: FRI, state: 'waiting', until: WED })
  assert.deepEqual(deadlines(k.v).map(r => [r.cardIds[0], r.state]), [[id, 'short']])
})

test('«за день», вибране вже після тієї миті, не лишає без жодного нагадування', () => {
  const k = new Kit(MON, 18 * H)
  const doc = k.card('Лікар', { remind: [24 * H] }), report = k.card('Звіт', { due: TUE, remind: [24 * H] })
  k.do(setEvent(k.v, doc, at(TUE, 14 * H)))
  assert.deepEqual(ringing(k.v, () => false, 0), [])
  assert.deepEqual(ringing(k.to(TUE).v, () => false, 0).flatMap(n => n.items).filter(i => i.cardId === report).map(i => i.why), ['last'])
  assert.deepEqual(ringing(k.open(TUE, 13 * H + 45).v, () => false, 0).filter(n => n.kind === 'event').map(n => n.cardId), [doc])
})

test('«за день» додається до звичного нагадування, а хвилини його замінюють', () => {
  const rings = (remind: number[] | null, notices: Partial<NoticePrefs> = {}) => {
    const k = new Kit(MON), id = k.card('Огляд', { remind })
    prefs(k, notices)
    event(k, id, at(FRI, 14 * H))
    return live(k, k.now.at + 6 * 24 * H * 60_000).filter(x => x.n.cardId === id && x.n.kind === 'event').map(x => x.min)
  }
  assert.deepEqual(rings(null), rings([1440]))
  assert.equal(rings([1440]).length, 1)
  assert.deepEqual(rings([3 * 1440, 1440]), rings([1440]))
  assert.deepEqual(rings([1440, 60]), rings([60]), 'власна година замість звичних 15 хвилин')
  assert.deepEqual(rings([1440], { event: false }), [], 'звичні вимкнено: лише те, про що просили')
  assert.deepEqual(rings([]), [])
})

test('строк завтра звучить і тоді, коли програму зранку вже відкрили', () => {
  const k = new Kit(MON), id = k.card('Заява', { due: WED }), { goal } = k.goal('Збірка')
  k.card('Лист', { due: TUE }); k.card('Папка', { due: WED, state: 'sleeping', until: TUE })
  k.do([{ table: 'goals', id: goal, set: { due: WED } }])
  k.open(TUE, 8 * H)
  assert.deepEqual(what(k), [], 'о восьмій ще рано')
  assert.equal(clockOf(nextRing(k.v), k.now.zone).min, 9 * H)
  const [n, ...more] = what(k.to(TUE))
  assert.deepEqual([n!.kind, more.length, n!.items.map(i => i.why)], ['day', 0, ['eve', 'eve', 'eve']], 'одне сповіщення на всі, без сьогоднішнього: його видно на аркуші')
  assert.deepEqual(what(k, new Set(keysOf(n!))), [], 'двічі не звучить')
  assert.deepEqual(what(k.to(TUE, 14 * H)), [], 'після обіду ранкове вже ні до чого')
  // Записане цього ж ранку після дев'ятої, справа зі своїм днем і вихідний мовчать.
  k.to(TUE).do([{ table: 'goals', id: goal, set: { state: 'done' } }])
  put(k, id, TUE)
  k.to(TUE, 9 * H + 30).card('Довідка', { due: WED })
  assert.deepEqual(what(k)[0]!.items.map(i => k.c(i.cardId!).title), ['Папка'])
  k.do([{ table: 'days', id: TUE, set: { kind: 'off' } }])
  assert.deepEqual(what(k), [])
})
