/** Приспана ціль мовчить, а її подія ні. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  nextRing, openDay, place, placementId, pressing, ringing, setBell, setEvent, setPace, sleepGoal, staysAwake, start, surface, undo, type Card, type Day, type Notice,
} from '../src/index.ts'
import { Kit } from './kit.ts'

const MON = '2026-03-02', TUE = '2026-03-03', WED = '2026-03-04', THU = '2026-03-05', FRI = '2026-03-06', H = 60
const at = (day: Day, min: number) => ({ day, min, roadMin: 0 })
/** Ціль із подією у п'ятницю, строком у четвер і двома звичайними справами. */
function course() {
  const k = new Kit(MON), { goal, dirs: [d] } = k.goal('Курс малювання'), add = (title: string, set: Partial<Card> = {}) => k.card(title, { directionId: d!, estimateMin: 30, ...set })
  const show = add('Перегляд робіт'), form = add('Здати теку', { due: THU }), read = add('Прочитати про світло'), draw = add('Намалювати глечик')
  k.do(setEvent(k.v, show, at(FRI, 10 * H)))
  return { k, goal, dir: d!, show, form, read, draw }
}
const lies = (k: Kit, id: string, day: Day) => k.world.placements[placementId(id, day)]?.offAt === null
const put = (k: Kit, id: string, day: Day) => { const r = place(k.v, id, { day }); assert.ok(r.ok); k.do(r.changes) }
const why = (list: Notice[]) => list.flatMap(n => (n.items.length ? n.items.map(i => i.why) : [n.kind]))
/** Програму того дня ще не відкривали. */
const morning = (k: Kit, day: Day) => k.to(day, 9 * H)

test('подія приспаної цілі дзвонить і стоїть на аркуші свого дня', () => {
  const { k, goal, show } = course()
  k.do(sleepGoal(k.v, goal))
  assert.ok(lies(k, show, FRI))
  morning(k, FRI)
  assert.deepEqual(why(ringing(k.v)), ['event'])
  k.to(FRI, 9 * H + 45)
  assert.ok(ringing(k.v).some(n => n.kind === 'event' && n.cardId === show), 'за чверть години до початку')
  assert.ok(nextRing(k.to(THU, 20 * H).v) <= k.to(FRI, 9 * H).now.at)
})

test('подія, що повторюється, у приспаній цілі теж сама лягає на аркуш', () => {
  const k = new Kit(MON), { goal, dirs: [d] } = k.goal('Хор'), id = k.card('Репетиція', { directionId: d!, repeat: { everyDays: 7, from: 'calendar' } })
  k.do(setEvent(k.v, id, at(TUE, 18 * H))).do(sleepGoal(k.v, goal))
  k.to('2026-03-10'); k.do(openDay(k.v))
  assert.ok(lies(k, id, '2026-03-10'))
})

test('строк приспаної цілі каже про себе напередодні й того ж дня, але братися за роботу не кличе', () => {
  const { k, goal, form, dir } = course(), big = k.card('Велика робота', { directionId: dir, estimateMin: 900, due: '2026-03-13' }), slow = k.card('Етюди', { directionId: dir, estimateMin: 300, due: '2026-03-12' })
  k.do(setPace(k.v, slow, { min: 30, days: null })).do(sleepGoal(k.v, goal))
  assert.deepEqual(why(ringing(morning(k, TUE).v)), [], 'ні «час братися», ні щоденної частки')
  assert.deepEqual(ringing(morning(k, WED).v).flatMap(n => n.items.map(i => [i.why, i.cardId])), [['eve', form]])
  assert.deepEqual(pressing(k.v).map(c => c.id), [form], 'і на аркуші видно, що завтра строк')
  assert.deepEqual(why(ringing(morning(k, '2026-03-13').v)), ['last'])
  assert.ok(k.c(big).due)
})

test('строк самої цілі: лише напередодні й того ж дня', () => {
  const k = new Kit(MON), { goal } = k.goal('Заявка')
  k.do([{ table: 'goals', id: goal, set: { due: THU } }]).do(sleepGoal(k.v, goal))
  assert.deepEqual([TUE, WED, THU, FRI].map(d => why(ringing(morning(k, d).v))), [[], ['eve'], ['last'], []])
})

test('власне нагадування дзвонить і в приспаній цілі', () => {
  const { k, goal, read } = course()
  k.do(setBell(k.v, read, at(TUE, 12 * H))).do(sleepGoal(k.v, goal)).to(TUE, 12 * H)
  assert.ok(ringing(k.v).some(n => n.kind === 'bell' && n.cardId === read))
})

test('звичайні справи сходять з аркушів, датовані лишаються; повернути можна однією дією', () => {
  const { k, goal, show, form, read, draw } = course()
  put(k, read, MON); put(k, draw, TUE); put(k, form, WED)
  const was = k.world, changes = sleepGoal(k.v, goal)
  k.do(changes)
  assert.deepEqual([lies(k, read, MON), lies(k, draw, TUE), lies(k, form, WED), lies(k, show, FRI)], [false, false, true, true])
  k.do(undo(was, changes))
  assert.deepEqual([lies(k, read, MON), lies(k, draw, TUE), k.world.goals[goal]!.state], [true, true, 'active'])
})

test('те, за чим сидять, з аркуша не тікає', () => {
  const { k, goal, read } = course()
  put(k, read, MON); const r = start(k.v, read, k.id); assert.ok(r.ok); k.do(r.changes)
  k.do(sleepGoal(k.v, goal))
  assert.ok(lies(k, read, MON))
})

test('що не засне: лише те, що попереду, найближче перше; день ритму строком не є', () => {
  const { k, goal, dir, show, form } = course()
  k.card('Полити квіти', { directionId: dir, due: TUE, repeat: { everyDays: 3, from: 'calendar' } })
  k.card('Давній строк', { directionId: dir, due: '2026-02-20' })
  assert.deepEqual(staysAwake(k.v, goal).map(c => c.id), [form, show])
  assert.deepEqual(staysAwake(k.to('2026-03-09').v, goal), [])
})

test('у воді датоване стоїть серед тих, що чекають свого дня, а не серед сплячих', () => {
  const { k, goal, show, form, read, draw } = course()
  k.do(sleepGoal(k.v, goal))
  const s = surface(k.v)
  assert.deepEqual([...s.loose.later].sort(), [show, form].sort())
  assert.deepEqual([...s.asleep].sort(), [read, draw].sort())
})

test('завершена ціль: подія дзвонить, стоїть на аркуші й чекає свого дня у воді, решта мовчить', () => {
  const { k, goal, show, form, read, draw } = course()
  k.do(setBell(k.v, read, at(TUE, 12 * H))).do([{ table: 'goals', id: goal, set: { state: 'done' } }])
  const s = surface(k.v)
  assert.deepEqual([s.loose.later, [...s.asleep].sort()], [[show], [form, read, draw].sort()])
  assert.deepEqual(ringing(k.to(TUE, 12 * H).v), [])
  assert.deepEqual([WED, THU].map(d => why(ringing(morning(k, d).v))), [[], []], 'строк завершеної цілі вже нічого не означає')
  k.to(FRI); k.do(openDay(k.v))
  assert.ok(lies(k, show, FRI))
  assert.ok(ringing(k.to(FRI, 9 * H + 45).v).some(n => n.kind === 'event' && n.cardId === show))
  assert.deepEqual(surface(k.to('2026-03-09').v).loose.later, [], 'минула подія свого дня вже не чекає')
})

test('відпущена ціль мовчить уся, разом із датами', () => {
  const { k, goal } = course()
  k.do([{ table: 'goals', id: goal, set: { state: 'released' } }])
  assert.deepEqual([WED, THU, FRI].map(d => why(ringing(morning(k, d).v))), [[], [], []])
})
