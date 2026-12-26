/** Справи без точного дня: не губляться, не дзвонять без кінця й самі оживають, коли щось стає відомо. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addDays, answered, around, askAbout, asks, cleanStart, cut, dated, dayState, deadlines, dropDates, finish, forecastOf, hazeAsk, isLive, isMonth, isSeason, isNews, keysOf, letGo, link,
  look, monthSpan, morningItems, nextMonth, nextRing, notYet, openDay, place, proposeDay, restore, reviewList, ringing, scout, seasonSpan, setEvent, sleep, soon, stageOf,
  sumForecast, tell, undo, apply, waitFor, waitOn, weekday, weekStarts, type Change, type Day, type Notice,
} from '../src/index.ts'
import { Kit } from './kit.ts'

const MON = '2026-03-02', TUE = '2026-03-03', WED = '2026-03-04'
const why = (k: Kit, id: string) => askAbout(k.v, k.c(id))?.why ?? null
const now = (k: Kit) => { const a = hazeAsk(k.v); return a ? `${a.why} ${k.c(a.cardId).title}` : null }
const at = (day: Day, min = 600) => ({ day, min, roadMin: 0 })
/** Щоранку, коли програму ще не відкривали: що дзвонить за ці дні. Відповідає мовчанням. */
function mornings(k: Kit, days: number, heard = new Set<string>(), act?: (n: Notice, k: Kit) => Change[] | void): { day: Day; n: Notice }[] {
  const out: { day: Day; n: Notice }[] = []
  for (let i = 0; i < days; i++) {
    for (const n of ringing(k.v, x => heard.has(x))) { keysOf(n).forEach(x => heard.add(x)); out.push({ day: k.v.day, n }); const ch = act?.(n, k); if (ch) k.do(ch) }
    k.to(addDays(k.v.day, 1))
  }
  return out
}

test('приблизний час: місяці й пори року, і через Новий рік теж', () => {
  assert.deepEqual(monthSpan('2026-12-26', 1), { from: '2027-01-01', to: '2027-01-31' })
  assert.deepEqual(nextMonth('2026-12-26', 1), { from: '2027-02-01', to: '2027-02-28' })
  assert.deepEqual(nextMonth('2026-12-26', 11), { from: '2026-12-01', to: '2026-12-31' })
  assert.deepEqual(seasonSpan('2026-12-26', 2), { from: '2027-06-01', to: '2027-08-31' })
  assert.deepEqual(seasonSpan('2026-01-10', 0), { from: '2025-12-01', to: '2026-02-28' })
  assert.deepEqual(seasonSpan('2026-07-10', 2), { from: '2026-06-01', to: '2026-08-31' })
  assert.deepEqual(seasonSpan('2026-07-10', 2, true), { from: '2027-06-01', to: '2027-08-31' })
  for (const s of [monthSpan('2028-02-10', 0), monthSpan('2026-11-30', 5)]) assert.ok(isMonth(s))
  for (let i = 0; i < 4; i++) assert.ok(isSeason(seasonSpan('2026-05-31', i)) && !isMonth(seasonSpan('2026-05-31', i)))
})

test('записатися до стоматолога: важливо, а дня немає. Не тоне, питають щоразу рідше', () => {
  const k = new Kit(MON)
  const id = k.card('Записатися до стоматолога'), other = k.card('Полагодити полицю')
  k.do(soon(k.v, id))
  assert.equal(now(k), null, 'щойно сказали: питати ще нема про що')
  const gaps: number[] = []
  let last = k.v.day
  for (let i = 0; i < 200; i++) {
    k.open(addDays(k.v.day, 1))
    if (why(k, id) !== 'soon' || hazeAsk(k.v)?.cardId !== id) continue
    gaps.push((Date.parse(k.v.day) - Date.parse(last)) / 86_400_000)
    last = k.v.day
    k.do(notYet(k.v, id))
    assert.equal(hazeAsk(k.v), null, 'після відповіді цього дня тихо')
  }
  assert.ok(gaps[0]! >= 3 && gaps[0]! <= 5, `${gaps}`)
  assert.ok(gaps.length <= 9 && gaps.every((g, i) => i === 0 || g >= Math.min(30, gaps[i - 1]!) - 3), `щоразу рідше: ${gaps}`)
  assert.notEqual(stageOf(k.v, k.c(id)), 'stale', 'обіцяли не загубити')
  assert.equal(stageOf(k.v, k.c(other)), 'stale')
})

test('коли прийшов час запитання, справа ще й проситься на день; покладена чи з датою мовчить', () => {
  const k = new Kit(MON)
  for (let i = 0; i < 8; i++) k.card(`Дрібне ${i}`, { estimateMin: 60 })
  const id = k.card('Записатися до стоматолога', { estimateMin: 15 })
  k.do(soon(k.v, id)).open(addDays(MON, 3))
  assert.equal(proposeDay(k.v)[0]?.cardId, id)
  assert.equal(proposeDay(k.v)[0]?.why, 'soon')
  const r = place(k.v, id, { day: addDays(MON, 4) })
  assert.ok(r.ok); if (r.ok) k.do(r.changes)
  assert.equal(why(k, id), null)
  // День минув, а не зроблено: обіцянка не загубити діє далі.
  k.open(addDays(MON, 8)).do(openDay(k.v))
  assert.equal(why(k, id), 'soon')
  k.do(setEvent(k.v, id, at(addDays(MON, 12))))
  assert.equal(why(k, id), null)
  assert.equal(why(k.open(addDays(MON, 14)), id), null, 'про минулу подію питає огляд, а не туман')
  k.do(dropDates(k.v, [id]))
  assert.equal(why(k, id), 'soon')
})

test('зʼїздити в місто колись: спить, ніколи не дзвонить і не питає, раз на тиждень одна в огляді', () => {
  const k = new Kit(MON)
  const a = k.card('Зʼїздити в Кременець'), b = k.card('Навчитись варити сир')
  k.do(sleep(k.v, a)).wait(5).do(sleep(k.v, b))
  assert.deepEqual(mornings(k, 90), [])
  assert.equal(asks(k.v).length, 0)
  k.open(k.v.day)
  assert.deepEqual(reviewList(k.v).map(x => [x.cardId, x.why]), [[a, 'dream']])
  assert.equal(stageOf(k.v, k.c(a)), 'fresh')
  // «Хай лежить» відсуває її за інші.
  k.do([{ table: 'cards', id: a, set: { touchedAt: k.now.at, touchedDay: k.v.day } }])
  assert.deepEqual(reviewList(k.v).map(x => x.cardId), [b])
})

test('у якийсь момент подорож починає плануватись: перший крок, а далі запитання, що зʼясувалось', () => {
  const k = new Kit(MON)
  const trip = k.card('Зʼїздити в Кременець')
  k.do(sleep(k.v, trip))
  const step = scout(k.v, trip, 'Подивитись, коли є вільні вихідні', k.id)!
  k.do(step.changes)
  assert.equal(k.c(trip).state, 'waiting')
  assert.ok(isLive(k.world, k.c(step.id), k.v.day) && !isLive(k.world, k.c(trip), k.v.day))
  assert.equal(forecastOf(k.v, k.c(step.id)).basis, 'box')
  k.open(addDays(MON, 4))
  assert.equal(now(k), 'soon Подивитись, коли є вільні вихідні', 'сам крок теж не губиться')
  k.do(finish(k.v, step.id)!.changes)
  assert.equal(now(k), 'over Зʼїздити в Кременець')
  assert.ok(isLive(k.world, k.c(trip), k.v.day), 'жива одразу, відповідати не обовʼязково')
  k.do(around(k.v, trip, monthSpan(k.v.day, 2)))
  assert.equal(k.c(trip).state, 'sleeping')
  assert.equal(now(k), null)
})

test('поїздка з друзями після останнього екзамену: дата екзамену стає відома, і поїздка сама про це дізнається', () => {
  const k = new Kit('2026-05-04')
  const exam = k.card('Останній екзамен'), trip = k.card('Поїздка з друзями')
  k.do(soon(k.v, exam)).do(waitOn(k.v, trip, { id: exam }))
  assert.equal(k.c(trip).state, 'waiting')
  assert.ok(!proposeDay(k.v).some(p => p.cardId === trip))
  assert.equal(why(k, trip), null)
  // Дату оголосили.
  k.open('2026-05-20').do(setEvent(k.v, exam, at('2026-06-24')))
  assert.equal(now(k), 'known Поїздка з друзями')
  assert.equal(hazeAsk(k.v)!.day, '2026-06-24')
  assert.ok(isNews(hazeAsk(k.v)!))
  // «Спитай, коли мине».
  k.do(notYet(k.v, trip))
  for (let d = '2026-05-20'; d <= '2026-06-24'; d = addDays(d, 1)) { k.open(d); assert.equal(why(k, trip), null, d) }
  assert.ok(!isLive(k.world, k.c(trip), '2026-06-24'))
  k.open('2026-06-25')
  assert.ok(isLive(k.world, k.c(trip), k.v.day), 'екзамен позаду, поїздка вільна, навіть якщо його не відмітили')
  assert.equal(now(k), 'over Поїздка з друзями')
})

test('екзамен пересунули: поїздка, що вже має дату, каже про це один раз', () => {
  const k = new Kit('2026-05-04')
  const exam = k.card('Останній екзамен'), trip = k.card('Поїздка з друзями')
  k.do(waitOn(k.v, trip, { id: exam })).do(setEvent(k.v, exam, at('2026-06-24'))).do(setEvent(k.v, trip, { ...at('2026-06-28'), noHour: true }))
  assert.equal(k.c(trip).when?.id, exam, 'звʼязок не губиться, коли зʼявилась дата')
  assert.equal(now(k), null)
  k.do(setEvent(k.v, exam, at('2026-06-26')))
  assert.equal(now(k), null, 'усе ще до поїздки')
  k.do(setEvent(k.v, exam, at('2026-07-01')))
  assert.equal(now(k), 'clash Поїздка з друзями')
  k.do(notYet(k.v, trip))
  assert.equal(now(k), null)
  k.do(setEvent(k.v, exam, at('2026-07-03')))
  assert.equal(now(k), 'clash Поїздка з друзями', 'пересунули ще раз: це вже інша новина')
  k.do(setEvent(k.v, trip, at('2026-07-10')))
  assert.equal(now(k), null)
})

test('поклали на день наперед: екзамен пересунули пізніше, і про це сказано; план теж є датою', () => {
  const k = new Kit('2026-05-04')
  const exam = k.card('Останній екзамен', { estimateMin: 60 }), trip = k.card('Поїздка', { estimateMin: 60 })
  const put = (id: string, day: Day) => { const r = place(k.v, id, { day }); assert.ok(r.ok); if (r.ok) k.do(r.changes) }
  k.do(waitOn(k.v, trip, { id: exam }))
  put(exam, '2026-06-10')
  assert.deepEqual([now(k), hazeAsk(k.v)!.day], ['known Поїздка', '2026-06-10'])
  put(trip, '2026-06-12')
  assert.equal(now(k), null)
  assert.equal(k.c(trip).state, 'waiting')
  put(exam, '2026-06-16')
  assert.equal(now(k), 'clash Поїздка')
  k.do(answered(k.v, trip))
  assert.equal(now(k), null)
})

test('дата екзамену відома, поїздка приблизно в серпні: про неї питають за три тижні, а не лише коли серпень настав', () => {
  const k = new Kit('2026-05-04')
  const exam = k.card('Останній екзамен', { estimateMin: 60 }), trip = k.card('Поїздка', { estimateMin: 60 })
  k.do(waitOn(k.v, trip, { id: exam }))
  k.do(tell(k.v, trip, '2026-06-10'))
  k.do(around(k.v, trip, monthSpan('2026-08-01', 0)))
  assert.equal(now(k), null)
  k.open('2026-06-11')
  assert.equal(k.c(trip).when!.from, '2026-08-01')
  assert.equal(why(k, trip), null)
  k.open('2026-07-13')
  assert.equal(why(k, trip), 'ahead')
  k.do(notYet(k.v, trip))
  assert.equal(why(k, trip), null)
  k.open('2026-08-03')
  assert.ok(isLive(k.world, k.c(trip), k.v.day))
  assert.equal(why(k, trip), 'begins')
})

test('умова словами: справа з датою, схожа на неї, знаходиться сама, але вирішує людина', () => {
  const k = new Kit('2026-05-04')
  const trip = k.card('Поїздка з друзями')
  k.do(waitOn(k.v, trip, { what: 'після останнього екзамену' }))
  const first = k.card('Екзамен з матану', { due: '2026-06-10' })
  assert.equal(now(k), 'match Поїздка з друзями')
  k.do(notYet(k.v, trip))
  assert.equal(now(k), null)
  const last = k.card('Екзамен з фізики')
  k.card('Останній день знижок', { due: '2026-06-30' })
  k.do(setEvent(k.v, last, at('2026-06-24')))
  assert.equal(hazeAsk(k.v)?.otherId, last, 'спільне слово «останній» нічого не каже')
  assert.deepEqual(k.c(trip).when!.not, [first])
  k.do(link(k.v, trip, last))
  assert.equal(now(k), 'known Поїздка з друзями')
})

test('умова словами: дату можна назвати одразу, без окремої справи', () => {
  const k = new Kit(MON)
  const buy = k.card('Купити навушники')
  k.do(waitOn(k.v, buy, { what: 'коли буде зарплата' }))
  assert.equal(why(k, buy), null)
  k.open(addDays(MON, 7))
  assert.equal(now(k), null, 'перший день після перерви без запитань')
  assert.equal(why(k, buy), 'still')
  k.do(tell(k.v, buy, addDays(MON, 10)))
  assert.equal(now(k), 'known Купити навушники')
  const before = k.world
  k.do(around(k.v, buy, monthSpan(MON, 1)))
  assert.equal(why(k, buy), null, 'відповіли приблизним часом: дату вже знають')
  k.world = before
  k.do(answered(k.v, buy)).open(addDays(MON, 11))
  assert.equal(now(k), 'over Купити навушники')
})

test('«уже відомо коли» про справу без дати ставить дату їй самій, без години', () => {
  const k = new Kit('2026-05-04')
  const exam = k.card('Останній екзамен'), trip = k.card('Поїздка')
  k.do(waitOn(k.v, trip, { id: exam })).open('2026-05-11')
  assert.equal(why(k, trip), 'still')
  k.do(tell(k.v, trip, '2026-06-24'))
  assert.deepEqual(k.c(exam).at, { day: '2026-06-24', min: 720, roadMin: 0, noHour: true })
  assert.equal(now(k), 'known Поїздка')
  // Подія без години: лежить на своєму дні, не дзвонить за чверть години до вигаданого полудня.
  k.to('2026-06-24')
  assert.deepEqual(ringing(k.v).map(n => [n.kind, n.items[0]?.why]), [['day', 'event']])
  k.to('2026-06-24', 11 * 60 + 45)
  assert.ok(!ringing(k.v).some(n => n.kind === 'event'))
  assert.ok(morningItems(k.to('2026-06-24', 13 * 60).v).some(i => i.cardId === exam), 'після полудня вона ще сьогодні')
})

test('чекаю на друзів, а коли відповідять, невідомо: перше запитання за три дні', () => {
  const k = new Kit(MON)
  const trip = k.card('Поїздка')
  k.do(waitOn(k.v, trip, { what: '' })).open(addDays(MON, 2))
  assert.equal(now(k), null)
  k.open(addDays(MON, 3))
  assert.equal(now(k), 'still Поїздка')
  k.do(notYet(k.v, trip))
  assert.equal(k.c(trip).when!.ask, addDays(MON, 10))
})

test('на що чекали, відпустили: справа не зависає назавжди', () => {
  const k = new Kit(MON)
  const exam = k.card('Залік'), trip = k.card('Поїздка')
  k.do(waitOn(k.v, trip, { id: exam })).do(letGo(k.v, exam))
  assert.equal(now(k), 'gone Поїздка')
  assert.ok(isLive(k.world, k.c(trip), k.v.day))
  k.do(notYet(k.v, trip))
  assert.equal(k.c(trip).when!.what, 'Залік')
  assert.ok(!isLive(k.world, k.c(trip), k.v.day))
})

test('десь у червні: спить, питає наперед, оживає, добігає кінця й ніколи не стає простроченою', () => {
  const k = new Kit(MON)
  const id = k.card('Сплав річкою')
  k.do(around(k.v, id, nextMonth(MON, 5)))
  assert.deepEqual([k.c(id).state, k.c(id).until, k.c(id).when!.ask], ['sleeping', '2026-06-01', '2026-05-11'])
  const seen: string[] = []
  for (let d = MON; d < '2026-09-01'; d = addDays(d, 1)) {
    k.open(d)
    const a = hazeAsk(k.v)
    if (a?.cardId === id) { seen.push(`${d.slice(5)} ${a.why}`); k.do(notYet(k.v, id)) }
    assert.equal(isLive(k.world, k.c(id), d), d >= '2026-06-01')
    assert.ok(!reviewList(k.v).some(x => x.cardId === id && x.why === 'passed'))
  }
  assert.deepEqual(seen.map(s => s.split(' ')[1]), ['ahead', 'begins', 'ends'], `${seen}`)
  assert.equal(stageOf(k.open('2026-10-20').v, k.c(id)), 'stale', 'після свого часу старіє, як звичайна')
})

test('влітку, але після екзаменів: треба обидва', () => {
  const k = new Kit(MON)
  const exam = k.card('Останній екзамен', { due: '2026-05-20' }), trip = k.card('Карпати')
  k.do(around(k.v, trip, seasonSpan(MON, 2))).do(waitOn(k.v, trip, { id: exam }))
  assert.equal(k.c(trip).when!.from, '2026-06-01')
  assert.ok(!isLive(k.world, k.c(trip), '2026-05-25'))
  k.open('2026-05-25')
  assert.equal(why(k, trip), 'ahead', 'обидві дати відомі: є час домовитись')
  k.do(notYet(k.v, trip))
  assert.equal(why(k, trip), null, 'літо ще не почалось')
  k.do(finish(k.v, exam)!.changes).open('2026-06-01')
  assert.ok(isLive(k.world, k.c(trip), '2026-06-01'))
  assert.equal(now(k), 'over Карпати')
  // І навпаки: приблизний час додається до вже наявної умови, а не стирає її.
  const other = k.card('Байдарки')
  k.do(waitOn(k.v, other, { what: 'коли потеплішає' })).do(around(k.v, other, monthSpan(k.v.day, 1)))
  assert.deepEqual([k.c(other).state, k.c(other).when!.what, k.c(other).when!.from], ['waiting', 'коли потеплішає', '2026-07-01'])
})

test('узяти зараз можна завжди: чекання зникає, приблизний час лишається, скасування повертає все', () => {
  const k = new Kit(MON)
  const exam = k.card('Екзамен'), trip = k.card('Поїздка', { estimateMin: 30 })
  k.do(waitOn(k.v, trip, { id: exam }))
  const was = k.world, r = place(k.v, trip)
  assert.ok(r.ok)
  if (r.ok) {
    k.do(r.changes)
    assert.deepEqual([k.c(trip).state, k.c(trip).when], ['open', null])
    assert.deepEqual(apply(k.world, undo(was, r.changes)).cards[trip], was.cards[trip])
  }
  k.do(around(k.v, trip, monthSpan(MON, 3))).do(restore(k.v, trip))
  assert.equal(k.c(trip).when!.from, '2026-06-01')
  assert.ok(isLive(k.world, k.c(trip), MON))
})

test('коло чекань неможливе', () => {
  const k = new Kit(MON)
  const a = k.card('А'), b = k.card('Б'), c = k.card('В')
  k.do(waitOn(k.v, a, { id: b })).do(waitOn(k.v, b, { id: c }))
  assert.deepEqual(waitOn(k.v, c, { id: a }), [])
  assert.deepEqual(waitOn(k.v, a, { id: a }), [])
})

test('чекати можна й на ціль', () => {
  const k = new Kit(MON)
  const { goal } = k.goal('Диплом'), trip = k.card('Відпочинок')
  k.do(waitOn(k.v, trip, { id: goal }))
  k.do(tell(k.v, trip, '2026-06-10'))
  assert.equal(k.world.goals[goal]!.due, '2026-06-10')
  assert.equal(now(k), 'known Відпочинок')
  k.do(notYet(k.v, trip)).do([{ table: 'goals', id: goal, set: { state: 'done' } }])
  assert.equal(now(k), 'over Відпочинок')
})

test('сповіщення: одна справа без дня на тиждень, лише зранку, кожне запитання раз', () => {
  const k = new Kit(MON)
  k.to(TUE)
  for (let i = 0; i < 6; i++) { const id = k.card(`Важливе ${i}`); k.do(soon(k.v, id)) }
  for (let i = 0; i < 20; i++) k.card(`Просто думка ${i}`)
  for (let i = 0; i < 5; i++) { const id = k.card(`Колись ${i}`); k.do(sleep(k.v, id)) }
  const all = mornings(k, 70)
  assert.equal(all.length, 6, 'шість справ, по одній на тиждень, і тиша')
  for (const { day, n } of all) {
    assert.equal(n.kind, 'day')
    assert.deepEqual(n.items.map(i => i.why), ['ask'])
    assert.equal(weekday(day), 0, 'перший робочий ранок тижня')
  }
  assert.equal(new Set(all.flatMap(x => x.n.items.map(i => i.cardId))).size, 6)
})

test('сповіщення: дата стала відома, тож сказати варто наступного ж ранку, але не у вихідний і не в утомі', () => {
  const k = new Kit(MON)
  const exam = k.card('Екзамен'), trip = k.card('Поїздка')
  k.to(TUE).do(waitOn(k.v, trip, { id: exam })).do(setEvent(k.v, exam, at('2026-04-20')))
  k.to(WED)
  assert.deepEqual(ringing(k.v).flatMap(n => n.items.map(i => [i.why, i.ask?.why, i.cardId])), [['ask', 'known', trip]])
  assert.deepEqual(ringing(k.do([{ table: 'days', id: WED, set: { low: true } }]).v), [])
  k.to('2026-03-07')
  assert.deepEqual(ringing(k.v), [], 'субота')
  k.do([{ table: 'me', id: 'me', set: { notices: { hazy: false } } }]).to('2026-03-09')
  assert.deepEqual(ringing(k.v), [], 'вимкнено')
  assert.ok(nextRing(k.v) > k.now.at)
})

test('перший робочий день тижня: понеділок, а як він вихідний, то вівторок', () => {
  const k = new Kit(MON)
  assert.ok(weekStarts(k.v) && !weekStarts(k.to(TUE).v))
  k.do([{ table: 'days', id: MON, set: { kind: 'off' } }])
  assert.ok(weekStarts(k.v))
})

test('звичайні справи без дня: в самій програмі одне запитання на тиждень, і ніколи сповіщення', () => {
  const k = new Kit(MON)
  for (let i = 0; i < 12; i++) k.card(`Думка ${i}`)
  let n = 0
  for (let i = 0; i < 42; i++) {
    k.open(addDays(k.v.day, 1))
    const a = hazeAsk(k.v)
    if (!a) continue
    assert.equal(a.why, 'plain')
    n++
    k.do(notYet(k.v, a.cardId))
  }
  assert.ok(n >= 3 && n <= 5, `${n}`)
  assert.equal(asks(k.v).length, 0)
})

test('дошки цілі не питають, на коли вони: порядок задає ціль', () => {
  const k = new Kit(MON)
  const { dirs } = k.goal('Права')
  k.card('Вивчити знаки', { directionId: dirs[0]! })
  for (let i = 1; i < 25; i++) k.open(addDays(MON, i))
  assert.equal(hazeAsk(k.v), null)
})

test('невідома тривалість: у день кладеться типова, а запас до строку більший', () => {
  const k = new Kit(MON)
  const known = k.card('Відома', { estimateMin: 45 }), blind = k.card('Невідома')
  const sum = (id: string) => sumForecast([{ card: k.c(id), leftMin: 60 }], k.v.history)
  assert.ok(sum(blind).safe > sum(known).safe * 1.3)
  const f = forecastOf(k.v, k.c(blind))
  assert.equal(f.min, 45)
  const g = forecastOf(k.v, k.c(known))
  assert.ok(f.high / f.low > g.high / g.low)
  const r = place(k.v, blind); assert.ok(r.ok); if (r.ok) k.do(r.changes)
  assert.equal(dayState(k.v).loadMin, 45)
})

test('справа чекає, але строк має: про строк програма знає', () => {
  const k = new Kit(MON)
  const id = k.card('Подати заявку', { estimateMin: 120, due: '2026-03-12' })
  k.do(waitOn(k.v, id, { what: 'довідка з університету' }))
  assert.deepEqual(deadlines(k.v).map(d => d.cardIds), [[id]])
  assert.equal(askAbout(k.to('2026-03-10').v, k.c(id)), null, 'є строк: про «коли» не питаємо')
  k.to('2026-03-11')
  assert.ok(morningItems(k.v).some(i => i.why === 'eve' && i.cardId === id))
  assert.ok(dated(k.c(id)))
})

test('розрізати справу, що чекає: перша частина доступна вже, решта чекає того самого', () => {
  const k = new Kit(MON)
  const exam = k.card('Екзамен'), trip = k.card('Поїздка', { estimateMin: 240 })
  k.do(waitOn(k.v, trip, { id: exam }))
  const parts = cut(k.v, trip, [{ title: 'Узгодити дати', min: 30 }, { title: 'Купити квитки', min: 60 }, { title: 'Зібрати речі', min: 60 }], k.id)!
  k.do(parts.changes)
  assert.deepEqual(parts.partIds.map(id => isLive(k.world, k.c(id), k.v.day)), [true, false, false])
  assert.equal(k.c(parts.partIds[1]!).when!.id, exam)
})

test('сон до дня не забуває обіцянки не загубити; чиста вода теж', () => {
  const k = new Kit(MON)
  const id = k.card('Записатися до стоматолога'), junk = k.card('Стара думка')
  k.do(soon(k.v, id)).do(sleep(k.v, id, addDays(MON, 10)))
  assert.equal(k.open(addDays(MON, 5)).v && why(k, id), null)
  k.open(addDays(MON, 10))
  assert.equal(why(k, id), 'soon')
  k.do(cleanStart(k.v))
  assert.deepEqual([k.c(junk).state, isLive(k.world, k.c(id), k.v.day)], ['sleeping', true])
  k.do(waitFor(k.v, id, addDays(MON, 20)))
  assert.equal(look(k.world, k.now).world.cards[id]!.when!.ask, addDays(MON, 20))
})
