/** Справи не на один день: потроху до строку, недороблене, ритми, поїздки, перерва всередині справи. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  accept, addDays, awayHits, askLeft, capacityOf, closeDay, comeBack, dayState, deadlines, endOffDays, enough, eventDays, finish, firstPace, firstTurn, forecastOf, isEventOn, keysOf, kindOf, leftOf, look, metToday,
  morningItems, openDay, paceState, partly, place, portionOf, proposeDay, repeatOf, rhythm, ringing, setEvent, setPace, setToday, sleep, smaller, spentOn, stop, swap, takeOff, takeOffDays, tellLeft, timer, todayParts, turnFrom, undo, apply, weekday,
  type Card, type Day, type Happening, type Repeat,
} from '../src/index.ts'
import { Kit } from './kit.ts'

const MON = '2026-03-02', TUE = '2026-03-03', WED = '2026-03-04', THU = '2026-03-05', FRI = '2026-03-06', NEXT = '2026-03-09'
const trip = (day: Day, to: Day, set: Partial<Happening> = {}): Happening => ({ day, min: 540, roadMin: 0, noHour: true, to, ...set })
/** Прожити день так, як пропонує програма: відкрити, взяти, зробити. */
function live(k: Kit, day: Day, work: boolean): { id: string; min: number }[] {
  k.open(day)
  k.do(openDay(k.v))
  const picks = proposeDay(k.v)
  k.do(accept(k.v, picks))
  if (work) for (const p of picks) { k.run(p.cardId).wait(p.costMin); k.do(stop(k.v)) }
  k.do(closeDay(k.v.day === day ? k.v : k.v).changes)
  return picks.map(p => ({ id: p.cardId, min: p.costMin }))
}
const exam = (k: Kit, set: Partial<Card> = {}) => k.card('Підготовка до тесту', { estimateMin: 600, timebox: true, due: addDays(MON, 8), pace: { min: null, days: null }, ...set })

/* ---------- потроху ---------- */

test('підготовка до тесту: тиждень потроху, а не весь перший день', () => {
  const k = new Kit(MON), id = exam(k) // 10 годин, тест за вісім днів у вівторок
  const s = paceState(k.v, k.c(id))!
  assert.deepEqual(s.days.map(d => d.day), [MON, TUE, WED, THU, FRI, NEXT], 'вихідні й сам день тесту вільні')
  assert.ok(s.days.at(-1)!.min < s.days[0]!.min, 'перед самим тестом легше, а не важче')
  assert.ok(s.days.every(d => d.min <= 120), JSON.stringify(s.days))
  assert.equal(s.days.reduce((t, d) => t + d.min, 0), 600)
  assert.equal(s.shortMin, 0)
  const p = proposeDay(k.v)
  assert.deepEqual(p.map(x => [x.cardId, x.portionMin, x.why]), [[id, 120, 'pace']])
  k.do(accept(k.v, p))
  assert.equal(dayState(k.v).loadMin, 120, 'день займає лише сьогоднішня частка')
})

test('пропущений день не робить наступний подвійним', () => {
  const k = new Kit(MON), id = exam(k)
  const got: Record<Day, number> = {}
  for (const [day, work] of [[MON, true], [TUE, false], [WED, true], [THU, true], [FRI, true], [NEXT, true]] as const) got[day] = live(k, day, work).find(x => x.id === id)?.min ?? 0
  assert.equal(got[MON], 120)
  assert.ok(got[WED]! >= got[TUE]! && got[WED]! <= got[TUE]! * 1.35, `після пропуску лише трохи більше: ${JSON.stringify(got)}`)
  assert.ok(got[NEXT]! <= got[WED]!, 'під кінець легше, а не важче')
  assert.ok(k.v.spent.get(id)! >= 599, `усе встигли: ${k.v.spent.get(id)}`)
  for (const d of Object.keys(got)) assert.ok((k.v.worked.get(d) ?? 0) <= capacityOf(k.v, d).min + 10, 'межу дня не обійдено')
})

test('два пропущені дні поспіль теж не ведуть понад межу дня, а про нестачу сказано чесно', () => {
  const k = new Kit(MON), id = exam(k, { estimateMin: 1500 }) // 25 годин на шість днів: замало днів
  assert.ok(paceState(k.v, k.c(id))!.shortMin > 0, 'видно одразу, а не напередодні')
  assert.ok(deadlines(k.v).some(r => r.cardIds.includes(id) && r.state !== 'ok'))
  for (const d of [MON, TUE]) live(k, d, false)
  k.open(WED); k.do(openDay(k.v))
  const part = portionOf(k.v, k.c(id))
  assert.ok(part <= capacityOf(k.v).min, `${part} > ${capacityOf(k.v).min}`)
  const p = proposeDay(k.v)
  k.do(accept(k.v, p))
  assert.ok(dayState(k.v).loadMin <= capacityOf(k.v).min + 5)
})

test('стільки-то на день: число тримається, поки людина його не змінить, а нестачу видно зразу', () => {
  const k = new Kit(MON), id = exam(k, { pace: { min: 60, days: null } })
  assert.equal(portionOf(k.v, k.c(id)), 60)
  const s = paceState(k.v, k.c(id))!
  assert.equal(s.shortMin, 240, 'шість днів по годині, а треба десять')
  assert.equal(s.needMin, 100)
  k.do(setPace(k.v, id, { min: null, days: null }))
  assert.equal(paceState(k.v, k.c(id))!.shortMin, 0)
})

test('одне слово «потроху»: порівну, коли є що ділити, інакше година або пів години на день', () => {
  const k = new Kit(MON), c = (set: Partial<Card>) => firstPace(k.c(k.card('Справа', set))).min
  assert.deepEqual([c({ due: FRI, estimateMin: 300 }), c({ due: FRI }), c({ estimateMin: 300 }), c({})], [null, 60, 60, 30])
})
test('скільки всього, не відомо: по годині щодня до тесту', () => {
  const k = new Kit(MON), id = exam(k, { estimateMin: null, timebox: false, pace: { min: 60, days: null } })
  assert.equal(leftOf(k.v, k.c(id)), 360, 'шість робочих днів по годині')
  assert.equal(forecastOf(k.v, k.c(id)).basis, 'pace')
  live(k, MON, true)
  k.to(TUE)
  assert.equal(leftOf(k.v, k.c(id)), 300)
  k.open(addDays(MON, 8)); k.do(openDay(k.v))
  assert.equal(portionOf(k.v, k.c(id)), 60, 'у день тесту ще можна повторити')
})

test('без строку: читати потроху. Не дзвонить, не копичиться, день не займає більше за частку', () => {
  const k = new Kit(MON), id = k.card('Читати книжку', { pace: { min: 30, days: [1, 3] } })
  assert.equal(proposeDay(k.v).length, 0, 'понеділок не її день')
  k.open(TUE)
  assert.deepEqual(proposeDay(k.v).map(p => p.portionMin), [30])
  k.do(accept(k.v, proposeDay(k.v)))
  assert.equal(dayState(k.v).loadMin, 30)
  k.run(id).wait(31); k.do(stop(k.v))
  assert.ok(metToday(k.v, k.c(id)))
  assert.equal(k.c(id).state, 'open', 'справа живе далі')
  assert.ok(dayState(k.v).cards.find(c => c.cardId === id)!.done, 'а сьогоднішнє зроблено')
  assert.equal(proposeDay(k.v).length, 0)
  k.open(WED)
  assert.equal(morningItems(k.v).length, 0)
  assert.equal(proposeDay(k.v).length, 0)
  k.open(addDays(TUE, 9)); k.do(openDay(k.v))
  assert.deepEqual(proposeDay(k.v).map(p => p.portionMin), [30], 'три пропущені рази нічого не додали')
})

test('у день, який людина назвала сама, береться й тоді, коли він вихідний', () => {
  const k = new Kit('2026-03-07'), id = k.card('Гітара', { pace: { min: 45, days: [5] } })
  assert.equal(kindOf(k.v, k.v.day), 'rest')
  assert.equal(portionOf(k.v, k.c(id)), 45)
  assert.deepEqual(todayParts(k.v).map(p => p.cardId), [id], 'показати можна')
  assert.equal(proposeDay(k.v).length, 0, 'а готового дня у вихідний програма не складає')
  const r = place(k.v, id)
  assert.ok(r.ok && r.loadMin === 45)
})

test('«На сьогодні»: справа лягає часткою, а не цілою; обмін і «потім» теж', () => {
  const k = new Kit(MON), id = exam(k), other = k.card('Інше', { estimateMin: 200, timebox: true })
  const r = place(k.v, id)
  assert.ok(r.ok); if (r.ok) k.do(r.changes)
  assert.equal(k.world.placements[`${id}@${MON}`]!.portionMin, 120)
  const no = place(k.v, other)
  assert.equal(no.ok, false)
  k.do(swap(k.v, other, [id]))
  assert.equal(dayState(k.v).loadMin, 200)
  k.do(swap(k.v, id, [other]))
  assert.equal(k.world.placements[`${id}@${MON}`]!.portionMin, 120)
})

test('велика справа не влазить: серед виходів є «потроху», і воно справді влазить', () => {
  const k = new Kit(MON), id = k.card('Курсова', { estimateMin: 700, timebox: true, due: addDays(MON, 14) })
  const r = place(k.v, id)
  assert.equal(r.ok, false)
  const o = !r.ok && r.options.find(x => x.kind === 'pace')
  assert.ok(o && o.kind === 'pace' && o.portionMin <= 120 && o.days >= 6, JSON.stringify(o))
  k.do(setPace(k.v, id, { min: null, days: null }))
  const yes = place(k.v, id)
  assert.ok(yes.ok && yes.loadMin === (o as { portionMin: number }).portionMin)
  const near = k.card('На завтра', { estimateMin: 600, timebox: true, due: TUE })
  const n = place(k.v, near)
  assert.ok(!n.ok && !n.options.some(x => x.kind === 'pace'), 'завтрашнього на дні не поділиш')
})

test('ціла справа, яку перевели на «потроху», більше не займає весь день', () => {
  const k = new Kit(MON), id = k.card('Велике', { estimateMin: 230, timebox: true, due: addDays(MON, 8) })
  const r = place(k.v, id); assert.ok(r.ok); if (r.ok) k.do(r.changes)
  assert.equal(dayState(k.v).loadMin, 230)
  k.do(setPace(k.v, id, { min: null, days: null }))
  assert.ok(dayState(k.v).loadMin <= 60)
  assert.deepEqual(setPace(k.v, 'немає', null), [])
})

test('«Решту потім» закриває шматок, а не справу; далі можна й ще', () => {
  const k = new Kit(MON), id = exam(k)
  k.do(accept(k.v, proposeDay(k.v)))
  k.run(id).wait(50)
  k.do(enough(k.v, id, k.id))
  assert.equal(k.c(id).state, 'open')
  assert.equal(timer(k.v), null)
  const row = dayState(k.v).cards[0]!
  assert.deepEqual([row.done, row.portionMin, row.costMin], [true, 50, 50])
  assert.equal(closeDay(k.v).end.leftIds.length, 0, 'ввечері не числиться недоробленим')
  assert.equal(todayParts(k.v).length + proposeDay(k.v).length, 0)
  k.run(id)
  assert.ok(timer(k.v)!.leftMin > 0 && timer(k.v)!.signal !== 'box', 'узялись знову: це ще один шматок')
  k.wait(20); k.do(stop(k.v))
  assert.equal(Math.round(spentOn(k.v, id, MON)), 70)
})

test('без таймера «досить» записує весь шматок або те, що сказали', () => {
  const k = new Kit(MON), id = exam(k)
  k.do(accept(k.v, proposeDay(k.v)))
  k.do(enough(k.v, id, k.id))
  assert.equal(spentOn(k.v, id, MON), 120)
  k.open(TUE); k.do(openDay(k.v)); k.do(accept(k.v, proposeDay(k.v)))
  k.do(enough(k.v, id, k.id, 40))
  assert.equal(spentOn(k.v, id, TUE), 40)
  assert.equal(leftOf(k.v, k.c(id)), 440)
})

test('під час роботи сьогоднішня частка не тане', () => {
  const k = new Kit(MON), id = exam(k), was = portionOf(k.v, k.c(id))
  k.run(id).wait(60)
  assert.equal(portionOf(k.v, k.c(id)), was)
  assert.equal(timer(k.v)!.leftMin, was - 60)
})

test('останній залишок не лишається на окремий день, і тоді справа вже ціла', () => {
  const k = new Kit(MON), id = k.card('Звіт', { estimateMin: 70, timebox: true, due: FRI, pace: { min: 60, days: null } })
  assert.equal(portionOf(k.v, k.c(id)), 70)
  assert.deepEqual(proposeDay(k.v).map(p => p.portionMin), [null], 'закриється сьогодні цілою')
})

test('«потроху» із зовсім новою справою: оцінка невідома, та поділ тримається меж', () => {
  const k = new Kit(MON), id = k.card('Щось', { due: addDays(MON, 8), pace: { min: null, days: null } })
  assert.ok(portionOf(k.v, k.c(id)) >= 15)
  const free = k.card('Без нічого')
  k.do(setPace(k.v, free, { min: null, days: [] }))
  assert.deepEqual(k.c(free).pace, { min: 30, days: null }, 'ділити порівну немає до чого, тож стільки-то на день')
})

test('менша версія справи «по годині щодня» зменшує частку, а не вигадує оцінку', () => {
  const k = new Kit(MON), id = k.card('Читати', { pace: { min: 60, days: null } })
  k.do(smaller(k.v, id))
  assert.equal(k.c(id).pace!.min, 30); assert.equal(k.c(id).estimateMin, null)
})

test('години «потроху» не вчать програму, скільки триває справа без оцінки', () => {
  const k = new Kit(MON), id = k.card('Курс', { pace: { min: 60, days: null } }), was = k.v.history.blind
  k.do(finish(k.v, id, { min: 2400 })!.changes)
  assert.equal(k.v.history.blind, was)
})

/* ---------- частка дня поруч з іншим ---------- */

test('аркуш уже не порожній: сьогоднішня частка чекає поруч, поки її не взяли', () => {
  const k = new Kit(MON), id = exam(k), other = k.card('Інше', { estimateMin: 30 }), rep = k.card('Полити квіти', { due: MON, repeat: { everyDays: 3, from: 'done' }, estimateMin: 10 })
  const r = place(k.v, other); assert.ok(r.ok); if (r.ok) k.do(r.changes)
  assert.deepEqual(todayParts(k.v).map(p => p.cardId).sort(), [id, rep].sort())
  k.do(accept(k.v, todayParts(k.v)))
  assert.deepEqual(todayParts(k.v), [])
})

test('ранкове «сьогодні стільки»: у робочий день, до строку, не більше ніж тричі без відповіді', () => {
  const k = new Kit(MON), id = exam(k, { due: addDays(MON, 14) })
  k.card('Без строку', { pace: { min: 30, days: null } })
  assert.deepEqual(morningItems(k.v).map(i => [i.why, i.cardId, i.min]), [['part', id, 75]])
  const heard = new Set<string>(), days: Day[] = []
  for (let d = TUE; d < addDays(MON, 14); d = addDays(d, 1)) {
    k.to(d)
    for (const n of ringing(k.v, x => heard.has(x))) { keysOf(n).forEach(x => heard.add(x)); if (n.items.some(i => i.why === 'part')) days.push(d) }
  }
  assert.ok(days.every(d => weekday(d) < 5), 'у вихідний тихо')
  assert.equal(new Set(days).size, days.length)
  k.to(TUE)
  k.do(accept(k.v, proposeDay(k.v)).concat(enough(k.v, id, k.id)))
  k.do(enough(k.v, id, k.id))
  assert.ok(!morningItems(k.v).some(i => i.why === 'part'), 'зроблене не нагадується')
})

/* ---------- чесний залишок ---------- */

test('«готуватися з такого-то дня»: доти зранку про частку мовчимо, а того дня справа звучить один раз', () => {
  const k = new Kit('2026-03-02')
  k.card('Готуватись', { estimateMin: 600, due: '2026-03-12', state: 'sleeping', until: '2026-03-06', pace: { min: null, days: null } })
  const on = (day: string) => { const x = new Kit('2026-03-01'); x.world = k.world; return morningItems(x.to(day).v).map(i => i.why) }
  assert.deepEqual(on('2026-03-04'), [])
  assert.deepEqual(on('2026-03-06'), ['part'])
})

test('міра вийшла, а справа ні: програма не бреше про «ще 15 хвилин»', () => {
  const k = new Kit(MON), id = k.card('Звіт', { estimateMin: 120 }), f = forecastOf(k.v, k.c(id)).min
  k.run(id).wait(f)
  const late = leftOf(k.v, k.c(id))
  assert.ok(late >= f * 0.3 && late <= f * 0.5, `${late} після ${f}`)
  k.wait(60)
  assert.ok(leftOf(k.v, k.c(id)) >= late, 'довше тягнеться, не менше лишилось')
  let was = Infinity
  const z = new Kit(MON), y = z.card('Рівно', { estimateMin: 120 })
  z.run(y)
  for (let i = 0; i < f; i += 5) { const l = leftOf(z.v, z.c(y)); assert.ok(l <= was + 15, 'без стрибків угору'); was = l; z.wait(5) }
})

test('«Скільки ще?»: частка рахується зі справжнього темпу, хвилини через звичну поправку', () => {
  const k = new Kit(MON), id = k.card('Звіт', { estimateMin: 60 })
  k.run(id).wait(120); k.do(stop(k.v))
  assert.ok(askLeft(k.v, k.c(id)))
  k.do(tellLeft(k.v, id, 'half'))
  assert.equal(leftOf(k.v, k.c(id)), 120, 'половина за дві години означає ще дві')
  assert.equal(askLeft(k.v, k.c(id)), false, 'щойно відповіли')
  k.do(tellLeft(k.v, id, 'almost'))
  assert.equal(leftOf(k.v, k.c(id)), 30)
  k.do(tellLeft(k.v, id, 'begun'))
  assert.equal(leftOf(k.v, k.c(id)), 360)
  k.do(tellLeft(k.v, id, 60))
  assert.ok(leftOf(k.v, k.c(id)) > 60 && leftOf(k.v, k.c(id)) <= 90, 'сказана година затягується так само, як завжди')
  k.run(id).wait(80); k.do(stop(k.v))
  assert.ok(askLeft(k.v, k.c(id)), 'і ця міра добігла кінця: можна спитати ще раз')
  const r = finish(k.v, id)!
  assert.equal(r.actualMin, 200)
  assert.equal(r.playerWon, false, 'виправлену дорогою оцінку перемогою не рахуємо')
  k.do(r.changes)
  assert.equal(k.c(id).estimateMin, 60, 'учиться програма на першій оцінці')
})

test('«Не до кінця» без таймера: зроблене рахується в день, решта лишається справі', () => {
  const k = new Kit(MON), id = k.card('Звіт', { estimateMin: 120, timebox: true })
  k.do(accept(k.v, proposeDay(k.v)))
  k.do(partly(k.v, id, 'half', k.id))
  assert.deepEqual([k.c(id).state, spentOn(k.v, id, MON), leftOf(k.v, k.c(id))], ['open', 60, 60])
  assert.deepEqual([metToday(k.v, k.c(id)), dayState(k.v).loadMin, dayState(k.v).cards[0]!.done], [true, 60, true], 'день пам’ятає лише зроблене')
  k.do(closeDay(k.v).changes); k.open(TUE); k.do(openDay(k.v))
  const p = proposeDay(k.v)[0]!
  assert.deepEqual([p.cardId, p.portionMin, p.costMin], [id, null, 60], 'завтра лягає сама решта')
  k.run(id).wait(60); k.do(stop(k.v)); k.do(finish(k.v, id)!.changes)
  assert.equal(k.c(id).actualMin, 120)
})
test('«Не до кінця» після таймера й для шматка: рахується справжній темп', () => {
  const k = new Kit(MON), id = k.card('Звіт', { estimateMin: 60 })
  k.run(id).wait(80); k.do(partly(k.v, id, 'half', k.id))
  assert.equal(timer(k.v), null, 'таймер спинився')
  assert.ok(Math.abs(leftOf(k.v, k.c(id)) - 80) <= 5, `половина за 80 хвилин означає ще стільки ж: ${leftOf(k.v, k.c(id))}`)
  const e = exam(k), r = place(k.v, e)
  assert.ok(r.ok); k.do(r.changes)
  const part = portionOf(k.v, k.c(e))
  k.do(partly(k.v, e, 300, k.id))
  assert.equal(spentOn(k.v, e, MON), part, 'без таймера вважаємо зробленим сьогоднішній шматок, а не всю різницю')
  assert.ok(leftOf(k.v, k.c(e)) >= 300)
})
test('межа часу й подія лишаються межею: про них не питають', () => {
  const k = new Kit(MON), box = k.card('Пошта', { estimateMin: 30, timebox: true })
  k.run(box).wait(40)
  assert.equal(leftOf(k.v, k.c(box)), 15)
  assert.equal(askLeft(k.v, k.c(box)), false)
})

test('сказаний залишок діє й на строк, і на частку дня', () => {
  const k = new Kit(MON), id = exam(k)
  k.run(id).wait(120); k.do(stop(k.v))
  k.do(tellLeft(k.v, id, 'begun')) // десять годин виявились дванадцятьма: ще шість
  assert.equal(leftOf(k.v, k.c(id)), 480, 'межа часу лишається межею: сказане про частку її не міняє')
  k.do([{ table: 'cards', id, set: { timebox: false } }])
  assert.equal(leftOf(k.v, k.c(id)), 360)
  k.open(TUE)
  assert.equal(portionOf(k.v, k.c(id)), 85)
})

test('пропозиція дає всю сьогоднішню частку, а не вісім десятих: інакше бракувало б щодня', () => {
  const k = new Kit(MON), id = k.card('Підготовка до тесту', { estimateMin: 1200, timebox: true, due: addDays(MON, 8), pace: { min: null, days: null } })
  const first = paceState(k.v, k.c(id))!.days[0]!.min, picks = proposeDay(k.v)
  assert.equal(first, capacityOf(k.v).min, 'днів обмаль: щодня повна межа')
  assert.deepEqual(picks.map(p => [p.cardId, p.costMin]), [[id, first]])
  k.card('Дрібне', { estimateMin: 30 })
  k.do(accept(k.v, proposeDay(k.v)))
  assert.ok(dayState(k.v).loadMin <= capacityOf(k.v).min, 'але не понад неї')
})

test('поїздка минула: закрилась сама останнім своїм днем і серед справ більше не стоїть', () => {
  const k = new Kit(MON), id = k.card('Карпати'), g = k.card('Гості', { estimateMin: 60 })
  k.do(setEvent(k.v, id, trip(TUE, THU))); k.do(setEvent(k.v, g, trip(TUE, WED, { along: true })))
  k.open(THU); k.do(openDay(k.v))
  assert.equal(k.c(id).state, 'open', 'останній день ще триває'); assert.equal(k.c(g).state, 'done')
  k.open(FRI); k.do(openDay(k.v))
  assert.deepEqual([k.c(id).state, k.c(id).doneDay, k.c(id).actualMin], ['done', THU, null])
  assert.ok(!proposeDay(k.v).some(p => p.cardId === id))
  assert.deepEqual(openDay(k.v), [], 'повторний виклик нічого не міняє')
})

test('поїздку продовжили, а інший пристрій закрив її за старим кінцем: відкривається знову; закрита людиною лишається', () => {
  const k = new Kit(MON), id = k.card('Конференція')
  k.do(setEvent(k.v, id, trip(MON, TUE)))
  k.open(WED); k.do(openDay(k.v))
  assert.equal(k.c(id).state, 'done')
  k.do([{ table: 'cards', id, set: { at: trip(MON, THU) } }]) // так лягають поруч дві зміни, що не бачили одна одну
  k.do(openDay(k.v))
  assert.deepEqual([k.c(id).state, k.c(id).doneDay], ['open', null])
  k.do(finish(k.v, id)!.changes); k.do(openDay(k.v))
  assert.equal(k.c(id).state, 'done', 'людина закінчила раніше')
  k.open(THU); k.do(openDay(k.v))
  assert.equal(k.c(id).state, 'done')
})

test('подія, відкладена до дня перед нею, свого дня стоїть на аркуші; відкладена на потім не стоїть', () => {
  const k = new Kit(MON), id = k.card('Майстер вікон')
  const at: Happening = { day: THU, min: 600, roadMin: 0 }, there = () => (k.v.byDay.get(THU) ?? []).some(p => p.cardId === id && p.offAt === null)
  k.do(setEvent(k.v, id, at)); k.do(sleep(k.v, id, WED))
  assert.equal(k.c(id).state, 'sleeping')
  k.open(THU); k.do(openDay(k.v))
  assert.ok(there())
  const n = new Kit(MON), late = n.card('Лекція')
  n.do(setEvent(n.v, late, at)); n.do(sleep(n.v, late, FRI))
  assert.ok(!(n.v.byDay.get(THU) ?? []).some(p => p.offAt === null))
  // Поїздка: сон закінчується посередині, і з аркушів сходять лише дні до того.
  const t = new Kit(MON), away = t.card('Відрядження')
  t.do(setEvent(t.v, away, trip(TUE, FRI))); t.do(sleep(t.v, away, THU))
  assert.deepEqual([...t.v.byDay].filter(([, l]) => l.some(p => p.offAt === null)).map(([d]) => d).sort(), [THU, FRI])
})

/* ---------- ритми ---------- */

const wd = (days: number[], from: Repeat['from'] = 'calendar'): Repeat => ({ everyDays: 3, from, days })

test('щовівторка й щочетверга', () => {
  const k = new Kit(TUE), id = k.card('Пробіжка', { repeat: wd([1, 3]), due: TUE })
  k.do(finish(k.v, id)!.changes)
  const next = k.c(`${id}~${THU}`)
  assert.deepEqual([next.due, next.until, next.state], [THU, THU, 'sleeping'])
  // Четвер пропущено: у п'ятницю ще можна, у вівторок ідеться вже про вівторок.
  k.open(FRI); k.do(openDay(k.v))
  assert.equal(k.c(next.id).due, THU)
  k.open('2026-03-10'); k.do(openDay(k.v))
  assert.equal(k.c(next.id).due, '2026-03-10')
  assert.deepEqual(openDay(k.v), [])
  k.do(finish(k.v, next.id)!.changes)
  assert.equal(k.c(`${id}~2026-03-12`).due, '2026-03-12')
  assert.equal(Object.values(k.world.cards).filter(c => c.state !== 'done').length, 1, 'у ланцюжку завжди одна')
})

test('ритм зі слів людини: зайве прибрано, для давнішої програми є приблизний проміжок', () => {
  assert.deepEqual(repeatOf({ days: [3, 1, 3, 9] }), { everyDays: 4, from: 'calendar', days: [1, 3] })
  assert.deepEqual(repeatOf({ days: [0, 1, 2, 3, 4, 5, 6] }), { everyDays: 1, from: 'done' })
  assert.deepEqual(repeatOf({ times: 3 }), { everyDays: 2, from: 'done', times: 3 })
  assert.deepEqual(repeatOf({ date: 40 }), { everyDays: 30, from: 'calendar', date: 31 })
  assert.deepEqual(repeatOf({ date: 7, month: 0 }), { everyDays: 365, from: 'calendar', date: 7, month: 0 })
  assert.deepEqual(repeatOf({ everyDays: 10, from: 'calendar' }), { everyDays: 10, from: 'calendar' })
  assert.deepEqual([firstTurn(repeatOf({ days: [1, 3] }), MON), firstTurn(repeatOf({ times: 3 }), MON), firstTurn(repeatOf({ date: 1 }), MON)], [TUE, null, '2026-04-01'])
})
test('пропущений раз не кричить, як справжній строк', () => {
  const k = new Kit(FRI), run = k.card('Пробіжка', { repeat: wd([1, 3]), due: THU }), real = k.card('Подати заяву', { due: FRI })
  assert.equal(proposeDay(k.v)[0]!.cardId, real)
  assert.equal(proposeDay(k.v).find(p => p.cardId === run)?.why, 'rhythm')
})

test('тричі на тиждень, у які дні, байдуже', () => {
  const k = new Kit(MON), root = k.card('Зал', { repeat: { everyDays: 2, from: 'done', times: 3 } })
  const did: Day[] = []
  for (let d = MON; d < addDays(MON, 14); d = addDays(d, 1)) {
    k.open(d); k.do(openDay(k.v))
    const c = Object.values(k.world.cards).find(x => x.state !== 'done')!
    if (c.state === 'open' || c.until! <= d) { did.push(d); k.do(finish(k.v, c.id)!.changes) }
  }
  assert.deepEqual(did, [MON, WED, FRI, NEXT, '2026-03-11', '2026-03-13'], 'рази розходяться самі, і щотижня їх рівно три')
  assert.deepEqual(rhythm(k.v, root), { done: 3, enough: 3, spare: 0 })
})

test('тричі на тиждень: початок пропущено, тож кілька останніх днів поспіль, але нового тижня борг не переходить', () => {
  const k = new Kit(FRI), id = k.card('Зал', { repeat: { everyDays: 2, from: 'done', times: 3 }, estimateMin: 60 })
  assert.equal(proposeDay(k.v)[0]!.why, 'rhythm')
  k.do(finish(k.v, id)!.changes)
  const c = () => Object.values(k.world.cards).find(x => x.state !== 'done')!
  assert.equal(c().until, '2026-03-07')
  k.open(NEXT); k.do(openDay(k.v))
  k.do(finish(k.v, c().id)!.changes)
  assert.equal(c().until, '2026-03-11', 'новий тиждень рахується з нуля')
})

test('двічі за день рахується раз', () => {
  const k = new Kit(MON), id = k.card('Зал', { repeat: { everyDays: 2, from: 'done', times: 3 } })
  k.do(finish(k.v, id)!.changes)
  const c = () => Object.values(k.world.cards).find(x => x.state !== 'done')!
  k.do(finish(k.v, c().id)!.changes)
  assert.equal(c().until, WED)
})

test('щомісяця першого й останнього числа, раз на рік', () => {
  const m = (date: number, month?: number): Repeat => ({ everyDays: month === undefined ? 30 : 365, from: 'calendar', date, month })
  assert.equal(turnFrom(m(31), '2026-01-31', '2026-02-01'), '2026-02-28')
  assert.equal(turnFrom(m(31), '2026-01-31', '2026-03-01'), '2026-03-31')
  assert.equal(turnFrom(m(29, 1), '2026-02-28', '2026-03-01'), '2027-02-28')
  assert.equal(turnFrom(m(29, 1), '2027-02-28', '2027-03-01'), '2028-02-29')
  const k = new Kit('2026-03-03'), id = k.card('Оренда', { repeat: m(1), due: '2026-03-01' })
  assert.equal(proposeDay(k.v)[0]!.why, 'due', 'оренда лишається строком і після першого числа')
  k.do(finish(k.v, id)!.changes)
  assert.equal(k.c(`${id}~2026-04-01`).due, '2026-04-01')
})

test('ритм, якого стара програма не знала, має запасний проміжок; старий запис читається, як був', () => {
  const k = new Kit(MON), id = k.card('Старе', { repeat: { everyDays: 3, from: 'done' } })
  k.do([{ table: 'cards', id, set: { pace: undefined as never, left: undefined as never } }]) // запис, зроблений до оновлення
  assert.ok(leftOf(k.v, k.c(id)) > 0)
  k.do(finish(k.v, id)!.changes)
  assert.equal(k.c(`${id}~${THU}`).due, THU)
})

test('урок щовівторка й щочетверга: пропущений сам переходить на наступний', () => {
  const k = new Kit(TUE), id = k.card('Урок', { at: { day: TUE, min: 1080, roadMin: 0 }, repeat: wd([1, 3]), estimateMin: 60 })
  k.open(WED); k.do(openDay(k.v))
  assert.equal(k.c(id).at!.day, THU)
  k.open(THU); k.do(openDay(k.v)); k.do(finish(k.v, id)!.changes)
  assert.equal(k.c(`${id}~2026-03-10`).at!.day, '2026-03-10')
})

/* ---------- подія на кілька днів ---------- */

test('поїздка з середи по неділю: її дні вільні від справ, а не від строків', () => {
  const k = new Kit(MON), id = k.card('Кременець'), task = k.card('Звіт', { estimateMin: 60 }), due = k.card('Здати', { estimateMin: 60, due: FRI })
  const put = place(k.v, task, { day: THU }); assert.ok(put.ok); if (put.ok) k.do(put.changes)
  const at = trip(WED, '2026-03-08')
  assert.deepEqual(awayHits(k.v, id, at), { back: [task], due: [due] })
  const before = k.world, ch = setEvent(k.v, id, at)
  k.do(ch)
  assert.equal(eventDays(k.world, at).length, 5)
  for (const d of eventDays(k.world, at)) {
    assert.equal(kindOf(k.v, d), 'off')
    assert.ok(isEventOn(k.world, k.c(id), d) && dayState(k.v, d).cards.some(c => c.cardId === id))
    assert.equal(dayState(k.v, d).loadMin, 0, 'поїздка не є роботою')
    assert.deepEqual(proposeDay(k.v, 5, [], d), [])
  }
  assert.ok(!dayState(k.v, THU).cards.some(c => c.cardId === task), 'справа повернулась у воду')
  assert.equal(deadlines(k.v)[0]!.haveMin, 2 * capacityOf(k.v).min, 'до строку лишились понеділок і вівторок')
  const back = apply(k.world, undo(before, ch))
  assert.equal(kindOf(look(back, k.now), THU), 'work')
  assert.equal(back.placements[`${task}@${THU}`]!.offAt, null)
})

test('поїздка: зранку скаже лише першого дня, у дорозі мовчить, після неї день звичайний', () => {
  const k = new Kit(MON), id = k.card('Кременець')
  k.card('Звіт', { due: addDays(MON, 9), estimateMin: 600 })
  k.do(setEvent(k.v, id, trip(WED, FRI)))
  const said: [Day, string][] = []
  for (let d = MON; d <= FRI; d = addDays(d, 1)) { k.to(d); for (const i of morningItems(k.v)) if (i.cardId === id) said.push([d, i.why]) }
  assert.deepEqual(said, [[WED, 'event']])
  k.open(THU); k.do(openDay(k.v))
  assert.equal(proposeDay(k.v).length, 0)
  k.open(NEXT); k.do(openDay(k.v))
  assert.equal(kindOf(k.v, NEXT), 'work')
  assert.ok(proposeDay(k.v).length > 0)
})

test('повернулись раніше: решта днів знову звичайна', () => {
  const k = new Kit(MON), id = k.card('Поїздка')
  k.do(setEvent(k.v, id, trip(TUE, FRI)))
  k.open(THU); k.do(openDay(k.v))
  assert.equal(kindOf(k.v, THU), 'off')
  k.do(endOffDays(k.v))
  assert.equal(kindOf(k.v, THU), 'work'); assert.equal(kindOf(k.v, FRI), 'work'); assert.equal(kindOf(k.v, WED), 'off')
  assert.equal(dayState(k.v, FRI).cards.length, 0)
  const z = new Kit(MON), t = z.card('Поїздка')
  z.do(setEvent(z.v, t, trip(TUE, FRI)))
  z.open(THU); z.do(finish(z.v, t)!.changes)
  assert.equal(kindOf(z.v, FRI), 'work')
})

test('гості на три дні: решта справ іде як завжди', () => {
  const k = new Kit(MON), id = k.card('Гості', { estimateMin: 60 }), task = k.card('Звіт', { estimateMin: 60, timebox: true })
  const r = place(k.v, task, { day: WED }); assert.ok(r.ok); if (r.ok) k.do(r.changes)
  k.do(setEvent(k.v, id, trip(TUE, THU, { along: true })))
  assert.equal(kindOf(k.v, WED), 'work')
  assert.equal(dayState(k.v, WED).loadMin, 120, 'година гостей і година звіту')
})

test('гості беруть свою годину щодня: зроблене вчора сьогоднішньої не зменшує, і пропозиція рахує так само, як день', () => {
  const k = new Kit(MON), id = k.card('Гості', { estimateMin: 60 })
  k.do(setEvent(k.v, id, trip(MON, TUE, { along: true })))
  k.run(id).wait(55).do(stop(k.v))
  k.open(TUE)
  k.do(takeOff(k.v, id, 'back'))
  const [pick] = proposeDay(k.v)
  assert.equal(pick!.cardId, id)
  assert.equal(pick!.costMin, 60)
  k.do(accept(k.v, [pick!]))
  assert.equal(dayState(k.v).loadMin, 60)
})

test('подію на кілька днів переносять разом із кінцем; звичайний один день не стає довгим', () => {
  const k = new Kit(MON), id = k.card('Поїздка')
  k.do(setEvent(k.v, id, trip(TUE, THU)))
  const r = place(k.v, id, { day: NEXT }); assert.ok(r.ok); if (r.ok) k.do(r.changes)
  assert.deepEqual([k.c(id).at!.day, k.c(id).at!.to], [NEXT, '2026-03-11'])
  assert.equal(kindOf(k.v, TUE), 'work')
  assert.equal(dayState(k.v, WED).cards.length, 0, 'старі дні звільнились')
  k.do(setEvent(k.v, id, { day: NEXT, min: 600, roadMin: 0 }))
  assert.equal(dayState(k.v, '2026-03-10').cards.length, 0)
  k.do(setEvent(k.v, id, trip(NEXT, MON)))
  assert.equal(eventDays(k.world, k.c(id).at!).length, 1, 'кінець раніше за початок нічого не ламає')
})

test('відпустка поверх поїздки не викидає саму поїздку', () => {
  const k = new Kit(MON), id = k.card('Море')
  k.do(setEvent(k.v, id, trip(TUE, FRI)))
  k.do(takeOffDays(k.v, TUE, FRI).changes)
  assert.ok(dayState(k.v, WED).cards.some(c => c.cardId === id))
})

test('особисто вказаний робочий день сильніший за поїздку', () => {
  const k = new Kit(MON), id = k.card('Поїздка')
  k.do(setEvent(k.v, id, trip(MON, WED)))
  k.do(setToday(k.v, 120))
  assert.equal(kindOf(k.v, MON), 'work'); assert.equal(kindOf(k.v, TUE), 'off')
})

/* ---------- далі саме ---------- */

test('прання: поставили, пішли, за 40 хвилин озветься; години машини день не займають', () => {
  const k = new Kit(MON), id = k.card('Прання', { estimateMin: 15 })
  k.run(id).wait(5)
  k.do(comeBack(k.v, id, 40))
  assert.equal(timer(k.v), null)
  assert.equal(Math.round(k.v.worked.get(MON)!), 5)
  k.wait(39)
  assert.equal(ringing(k.v).filter(n => n.kind === 'bell').length, 0)
  k.wait(2)
  assert.deepEqual(ringing(k.v).filter(n => n.kind === 'bell').map(n => n.cardId), [id])
  assert.equal(Math.round(k.v.worked.get(MON)!), 5)
})
