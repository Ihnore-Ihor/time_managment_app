/** Ланцюжки: зроблено одну, і наступна відкрилась. Ніхто не лишається замкненим назавжди, а строк за подією ходить сам. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addDays, anchorOf, asks, canBefore, canTie, canWaitOn, cut, deadlines, dueBehind, finish, hazeAsk, isLive, letGo, look, morningItems, notYet, openDay, opened, place, proposeDay, reopen, restore, running,
  scoreOf, scout, setBefore, setEvent, setGap, setGoal, sleep, stageOf, start, surface, tie, turnDay, undo, untie, waitOn, waiting, type Card, type Day,
} from '../src/index.ts'
import { Kit, rng } from './kit.ts'

const MON = '2026-03-02', TUE = '2026-03-03', FRI = '2026-03-06'
const at = (day: Day, min = 600) => ({ day, min, roadMin: 0 })
const live = (k: Kit, id: string) => isLive(k.v.world, k.v.world.cards[id]!, k.v.day)
const due = (k: Kit, id: string) => k.v.world.cards[id]!.due
const done = (k: Kit, id: string) => k.do(finish(k.v, id)!.changes)

test('зроблено першу, і друга відкрилась сама: без запитань, згори, і знов чекає, якщо «зроблено» скасували', () => {
  const k = new Kit(MON)
  for (let i = 0; i < 12; i++) k.card(`Інше ${i}`)
  const a = k.card('Помити вікна'), b = k.card('Повісити штори')
  k.wait(24 * 60 * 3).open('2026-03-05')
  k.do(tie(k.v, b, a))
  assert.equal(k.c(b).state, 'waiting')
  assert.ok(!live(k, b) && !proposeDay(k.v, 20).some(p => p.cardId === b))
  assert.deepEqual(waiting(k.v.world, a).map(c => c.id), [b])
  k.wait(60)
  const before = k.world, change = finish(k.v, a)!.changes
  k.do(change)
  assert.ok(live(k, b))
  assert.deepEqual(asks(k.v), [], 'порядок уже сказано: питати «як тепер?» нема чого')
  assert.equal(surface(k.v).up[0], b, 'людина має побачити, що відкрилось')
  assert.deepEqual(opened(k.v, a).now.map(c => c.id), [b])
  // «Повернути» з рядка й «відкрити знов» із картки роблять те саме.
  const one = new Kit(FRI); one.world = k.world; one.now = k.now
  one.do(undo(before, change))
  assert.ok(!live(one, b))
  k.do(reopen(k.v, a))
  assert.ok(!live(k, b) && live(k, a))
})

test('наступну вже поклали на день або почали: зв’язок цілий, тож скасоване «зроблено» її знов закриє', () => {
  for (const how of ['place', 'start'] as const) {
    const k = new Kit(MON), a = k.card('Помити вікна'), b = k.card('Повісити штори')
    k.do(tie(k.v, b, a)); done(k, a)
    if (how === 'place') { const r = place(k.v, b); assert.ok(r.ok); if (r.ok) k.do(r.changes) } else k.run(b).wait(5)
    assert.ok(live(k, b))
    k.do(reopen(k.v, a))
    assert.ok(!live(k, b), how)
    done(k, a)
    assert.ok(live(k, b)); done(k, b)
    assert.equal(k.c(b).state, 'done')
    // Помилково закрита друга вертається на своє місце в ланцюжку.
    k.do(reopen(k.v, a)).do(reopen(k.v, b))
    assert.ok(!live(k, b))
  }
})

test('годинник іде, а справу ставлять чекати: він спиняється', () => {
  for (const wait of [(k: Kit, id: string, a: string) => tie(k.v, id, a), (k: Kit, id: string, a: string) => waitOn(k.v, id, { id: a }), (k: Kit, id: string) => waitOn(k.v, id, { what: '' }), (k: Kit, id: string) => scout(k.v, id, 'Написати людям', k.id)!.changes]) {
    const k = new Kit(MON), a = k.card('Перша'), b = k.card('Друга')
    k.run(b).wait(10).do(wait(k, b, a))
    assert.equal(running(k.world), null); assert.equal(k.v.spent.get(b), 10)
  }
})

test('узяти раніше за чергу можна: людина знає краще, і зв’язку більше немає', () => {
  const k = new Kit(MON), a = k.card('Помити вікна'), b = k.card('Повісити штори')
  k.do(tie(k.v, b, a))
  const r = start(k.v, b, k.id)
  assert.ok(r.ok); if (r.ok) k.do(r.changes)
  assert.equal(k.c(b).state, 'open'); assert.equal(k.c(b).when, null)
  assert.deepEqual(waiting(k.v.world, a), [])
})

test('чекає на кілька: відкривається після останньої, відпущена нікого не тримає', () => {
  const k = new Kit(MON), a = k.card('Купити фарбу'), b = k.card('Винести меблі'), c = k.card('Застелити підлогу'), z = k.card('Фарбувати стіни')
  k.do(tie(k.v, z, a)).do(tie(k.v, z, b)).do(tie(k.v, z, c))
  assert.deepEqual([k.c(z).when!.id, k.c(z).when!.also], [a, [b, c]])
  done(k, a)
  assert.ok(!live(k, z))
  assert.deepEqual(opened(k.v, a).soon.map(x => [x.card.id, x.left]), [[z, [b, c]]])
  k.do(letGo(k.v, b))
  assert.ok(!live(k, z)); assert.deepEqual(asks(k.v), [], 'одну з трьох відпустили: решта на місці, питати нема про що')
  done(k, c)
  assert.ok(live(k, z))
  assert.deepEqual(asks(k.v), [])
})

test('усе, на що чекала, відпустили: справа вільна, і про це сказано раз', () => {
  const k = new Kit(MON), a = k.card('Купити фарбу'), b = k.card('Фарбувати стіни')
  k.do(tie(k.v, b, a)).do(letGo(k.v, a))
  assert.ok(live(k, b))
  assert.equal(hazeAsk(k.v)?.why, 'gone')
  k.do(notYet(k.v, b))
  assert.equal(k.c(b).state, 'open'); assert.equal(k.c(b).when, null); assert.equal(hazeAsk(k.v), null)
  // Справу, якої на цьому пристрої ще немає, теж не чекають вічно.
  const c = k.card('Загублене', { state: 'waiting', when: { from: null, to: null, id: 'немає', what: null, day: null, ask: null, times: 0, told: null, not: [], chain: true } })
  assert.ok(live(k, c))
})

test('відпущену першу повернули: друга знов чекає, а сама перша не губить свого місця', () => {
  const k = new Kit(MON), a = k.card('Перша'), b = k.card('Друга'), c = k.card('Третя')
  k.do(tie(k.v, b, a)).do(tie(k.v, c, b)).do(letGo(k.v, b))
  assert.ok(live(k, c))
  k.do(restore(k.v, b))
  assert.ok(!live(k, b) && !live(k, c) && live(k, a))
  // «Узяти зараз» про справу, що чекає, зв'язок розриває.
  k.do(restore(k.v, b))
  assert.ok(live(k, b) && !live(k, c)); assert.equal(k.c(b).when, null)
})

test('«через три дні після»: пауза від дня, коли першу справді зроблено, і вранці про це сказано', () => {
  const k = new Kit(MON), a = k.card('Замовити полиці'), b = k.card('Повісити полиці')
  k.do(tie(k.v, b, a)).do(setGap(k.v, b, 3))
  k.open(TUE); done(k, a)
  assert.ok(!live(k, b))
  assert.equal(turnDay(k.v, k.c(b)), FRI)
  assert.deepEqual(opened(k.v, a).soon.map(x => [x.card.id, x.day]), [[b, FRI]])
  assert.ok(!live(k.open('2026-03-05'), b))
  k.to(FRI, 7 * 60)
  assert.ok(live(k, b)); assert.deepEqual(asks(k.v), [])
  assert.deepEqual(morningItems(k.v).map(i => [i.why, i.cardId]), [['back', b]])
  // У вихідні список мовчить: про те саме скаже понеділок, і лише він.
  const w = new Kit(MON), x = w.card('Посіяти'), y = w.card('Пікірувати')
  w.do(tie(w.v, y, x)).do(setGap(w.v, y, 5)); done(w, x)
  assert.deepEqual(morningItems(w.to('2026-03-07', 420).v), [])
  assert.deepEqual(morningItems(w.to('2026-03-09', 420).v).map(i => i.cardId), [y])
  assert.deepEqual(morningItems(w.open('2026-03-09').to('2026-03-10', 420).v), [])
  assert.equal(stageOf(w.v, w.c(y)), 'fresh', 'доки чекала, вона не старіла')
})

test('прострочена перша другої не відкриває: строк минув, а зроблено не було. Подія минає сама', () => {
  const k = new Kit(MON), a = k.card('Здати звіт', { due: TUE }), b = k.card('Відправити рахунок'), e = k.card('Співбесіда'), f = k.card('Написати подяку')
  k.do(tie(k.v, b, a)).do(setEvent(k.v, e, at(TUE))).do(tie(k.v, f, e))
  k.open('2026-03-04')
  assert.ok(!live(k, b)); assert.ok(live(k, f)); assert.deepEqual(asks(k.v), [])
})

test('кола не буде: ні напряму, ні через ціль, ні через «за три дні до»', () => {
  const k = new Kit(MON), a = k.card('А'), b = k.card('Б'), c = k.card('В'), { goal, dirs } = k.goal('Ремонт'), d = k.card('Г', { directionId: dirs[0]! }), e = k.card('Захід')
  k.do(tie(k.v, b, a)).do(tie(k.v, c, b))
  assert.ok(!canTie(k.v, a, c) && !canTie(k.v, a, a) && !canTie(k.v, c, b) && canTie(k.v, c, a))
  assert.deepEqual(tie(k.v, a, c), [])
  k.do(tie(k.v, d, c))
  assert.ok(!canWaitOn(k.v, a, goal), 'ціль чекає на Г, Г чекає на А')
  assert.ok(!canTie(k.v, d, goal), 'на власну ціль')
  k.do(setEvent(k.v, e, at('2026-04-10'))).do(setBefore(k.v, c, { id: e, days: 3 }))
  assert.ok(!canTie(k.v, a, e), 'захід після В, а В після А')
  const f = k.card('Після заходу')
  k.do(tie(k.v, f, e))
  assert.ok(!canBefore(k.v, f, e))
  assert.ok(!canTie(k.v, e, a), 'подія станеться у свій день: на справу вона не чекає')
})

test('два пристрої зв’язали справи назустріч: коло нікого не тримає', () => {
  const k = new Kit(MON), a = k.card('А'), b = k.card('Б'), c = k.card('В'), d = k.card('Г')
  const one = tie(k.v, b, a), two = tie(k.v, a, b), three = tie(k.v, d, c)
  k.do(one).do(two).do(three).do(tie(k.v, c, a))
  assert.ok(live(k, a) && live(k, b))
  assert.ok(!live(k, c) && !live(k, d), 'хто стоїть за колом, той чекає далі')
  done(k, a)
  assert.ok(live(k, c) && !live(k, d))
  // Справу, що чекає на ціль, перенесли в цю саму ціль.
  const { goal, dirs } = k.goal('Ремонт'), x = k.card('Прибрати після ремонту'), y = k.card('Клеїти шпалери', { directionId: dirs[0]! })
  k.do(waitOn(k.v, x, { id: goal }))
  assert.ok(!live(k, x))
  k.do([{ table: 'cards', id: x, set: { directionId: dirs[0]! } }])
  assert.ok(live(k, x) && live(k, y))
})

test('першу відклали в «колись»: про це питають, і щоразу рідше', () => {
  const k = new Kit(MON), a = k.card('Полагодити велосипед'), b = k.card('Поїхати до озера')
  k.do(tie(k.v, b, a)).do(sleep(k.v, a)).open(TUE)
  const ask = hazeAsk(k.v)!
  assert.deepEqual([ask.why, ask.cardId, ask.otherId], ['still', b, a])
  k.do(notYet(k.v, b))
  let n = 0
  for (let i = 0; i < 60; i++) { k.open(addDays(k.v.day, 1)); if (hazeAsk(k.v)?.cardId === b) { n++; k.do(notYet(k.v, b)) } }
  assert.ok(n >= 2 && n <= 4, `${n}`)
  // Ціль, на справу якої чекають, приспали: те саме.
  const g = new Kit(MON), { goal, dirs } = g.goal('Город'), s = g.card('Скопати грядку', { directionId: dirs[0]! }), t = g.card('Купити розсаду')
  g.do(tie(g.v, t, s)).do(setGoal(goal, 'asleep')).open(TUE)
  assert.equal(hazeAsk(g.v)?.why, 'still')
  g.do(untie(g.v, t, s))
  assert.ok(live(g, t)); assert.equal(hazeAsk(g.v), null)
})

test('строк другої тисне на першу: вона проситься, хоч свого строку не має, і входить у розрахунок', () => {
  const k = new Kit(MON), a = k.card('Зібрати довідки', { estimateMin: 60 }), b = k.card('Подати заяву', { estimateMin: 30, due: '2026-03-04' })
  for (let i = 0; i < 8; i++) k.card(`Інше ${i}`, { estimateMin: 60, pull: 1 })
  assert.ok(scoreOf(k.v, k.c(a)).score < 20)
  k.do(tie(k.v, b, a))
  assert.equal(dueBehind(k.v.world, a), '2026-03-04')
  assert.equal(scoreOf(k.v, k.c(a)).why, 'opens'); assert.ok(scoreOf(k.v, k.c(a)).score >= 60)
  assert.equal(proposeDay(k.v)[0]?.cardId, a)
  assert.deepEqual(deadlines(k.v).map(r => [r.due, r.cardIds.sort()]), [['2026-03-04', [a, b].sort()]])
  // Уранці кажуть про ту, за яку можна взятись, а не про ту, що чекає.
  const m = new Kit(MON), x = m.card('Написати розділ', { estimateMin: 600 }), y = m.card('Здати рукопис', { estimateMin: 300, due: '2026-03-10' })
  m.do(tie(m.v, y, x))
  assert.deepEqual(morningItems(m.to(TUE, 420).v).map(i => [i.why, i.cardId, i.day]), [['start', x, '2026-03-10']])
  // Через кілька справ теж, а зроблена вже ні на кого не тисне.
  const c = k.card('Знайти свідоцтво')
  k.do(tie(k.v, a, c))
  assert.equal(dueBehind(k.v.world, c), '2026-03-04')
  k.do(tie(k.v, b, a)); done(k, c); done(k, a); done(k, b)
  assert.equal(dueBehind(k.v.world, a), null)
})

test('«за три дні до»: подію пересунули, і строк пересунувся сам', () => {
  const k = new Kit(MON), e = k.card('Концерт'), g = k.card('Купити квіти')
  assert.ok(!canBefore(k.v, g, e), 'дати ще немає: рахувати нема від чого')
  k.do(setEvent(k.v, e, at('2026-03-20'))).do(setBefore(k.v, g, { id: e, days: 3 }))
  assert.equal(due(k, g), '2026-03-17')
  k.do(setEvent(k.v, e, at('2026-04-10')))
  assert.equal(due(k, g), '2026-04-07')
  assert.deepEqual(deadlines(k.to('2026-04-01').v).map(r => r.due), ['2026-04-07'])
  assert.ok(morningItems(k.to('2026-04-07', 420).v).some(i => i.cardId === g && i.why === 'last'))
  // Названий день минув, а концерт ще попереду: встигнути ще можна до нього самого.
  assert.equal(due(k.to('2026-04-09'), g), '2026-04-10')
  k.do(setEvent(k.v, e, null))
  assert.equal(due(k, g), null, 'дати немає, то й строку немає')
  k.do(setEvent(k.v, e, at('2026-05-10'))).do(letGo(k.v, e))
  assert.equal(due(k, g), null)
  k.do(restore(k.v, e))
  assert.equal(due(k, g), '2026-05-07')
  k.do(setBefore(k.v, g, null))
  assert.deepEqual([k.c(g).before, k.c(g).due], [null, null])
})

test('готуються до строку цілі, до розпиляної справи й до справи, що сама готується до іншої', () => {
  const k = new Kit(MON), { goal, dirs } = k.goal('Виставка'), a = k.card('Роздрукувати', { directionId: dirs[0]! })
  k.do([{ table: 'goals', id: goal, set: { due: '2026-04-20' } }]).do(setBefore(k.v, a, { id: goal, days: 7 }))
  assert.equal(due(k, a), '2026-04-13')
  const b = k.card('Вибрати знімки')
  k.do(setBefore(k.v, b, { id: a, days: 2 }))
  assert.equal(due(k, b), '2026-04-11')
  k.do([{ table: 'goals', id: goal, set: { due: '2026-04-10' } }])
  assert.deepEqual([due(k, a), due(k, b)], ['2026-04-03', '2026-04-01'])
  k.do(cut(k.v, a, [{ title: 'Замовити папір', min: 30 }, { title: 'Друк', min: 60 }], k.id)!.changes)
  assert.equal(due(k, b), '2026-04-01')
  k.do([{ table: 'goals', id: goal, set: { due: '2026-05-10' } }])
  assert.equal(due(k, b), '2026-05-01', 'частини тримають той самий строк')
})

test('щотижневий захід минув: той, хто готувався саме до нього, наступного не чекає', () => {
  const k = new Kit(MON), e = k.card('Урок музики', { at: at('2026-03-05'), repeat: { everyDays: 7, from: 'calendar' } }), g = k.card('Вивчити гаму'), h = k.card('Зіграти сусідам')
  const x = k.card('Налаштувати інструмент')
  k.do(setBefore(k.v, g, { id: e, days: 1 })).do(tie(k.v, h, e)).do(tie(k.v, h, x))
  k.open(FRI).do(openDay(k.v))
  assert.equal(k.c(e).at!.day, '2026-03-12')
  assert.equal(due(k, g), '2026-03-04')
  assert.deepEqual([k.c(h).when!.id, k.c(h).when!.also], [x, []])
  done(k, x)
  assert.ok(live(k, h))
})

test('повторювана перша: другу відкриває найближчий раз, а не щоразу наново', () => {
  const k = new Kit(MON), a = k.card('Прання', { due: MON, repeat: { everyDays: 7, from: 'calendar' } }), b = k.card('Полагодити сорочку')
  k.do(tie(k.v, b, a)); done(k, a)
  assert.ok(live(k, b))
  k.open('2026-03-09')
  assert.ok(live(k, b))
})

test('першу розпиляли: друга чекає на всі частини. Другу розпиляли, доки чекала: чекають усі її частини', () => {
  const k = new Kit(MON), a = k.card('Зробити шафу', { estimateMin: 120 }), b = k.card('Скласти речі', { estimateMin: 120 })
  k.do(tie(k.v, b, a))
  const p = cut(k.v, a, [{ title: 'Випиляти', min: 60 }, { title: 'Зібрати', min: 60 }], k.id)!
  k.do(p.changes); done(k, p.partIds[0]!)
  assert.ok(!live(k, b))
  const q = cut(k.v, b, [{ title: 'Одяг', min: 60 }, { title: 'Книжки', min: 60 }], k.id)!
  k.do(q.changes)
  assert.ok(q.partIds.every(id => !live(k, id)))
  done(k, p.partIds[1]!)
  assert.ok(q.partIds.every(id => live(k, id)))
  assert.deepEqual(opened(k.v, p.partIds[1]!).now.map(c => c.id), q.partIds)
})

test('вибраний наперед день лишається, сьогоднішній ні; стоїть раніше за попередню: про це скажуть', () => {
  const k = new Kit(MON), a = k.card('Перша', { estimateMin: 30 }), b = k.card('Друга', { estimateMin: 30 }), c = k.card('Третя', { estimateMin: 30 })
  for (const [id, day] of [[b, FRI], [c, MON]] as const) { const r = place(k.v, id, { day }); assert.ok(r.ok); if (r.ok) k.do(r.changes) }
  k.do(tie(k.v, b, a)).do(tie(k.v, c, a))
  assert.deepEqual(Object.values(k.world.placements).filter(p => p.offAt === null).map(p => p.cardId), [b])
  assert.equal(hazeAsk(k.v), null)
  k.do(setEvent(k.v, a, { ...at('2026-03-10'), noHour: true }))
  assert.equal(hazeAsk(k.v)?.why, 'clash')
})

test('під поверхнею ланцюжок лежить за чергою, а строк попередньої не видають за день, коли відкриється наступна', () => {
  const k = new Kit(MON), e = k.card('Концерт'), a = k.card('Перша'), c = k.card('Третя'), b = k.card('Друга')
  k.do(tie(k.v, c, b)).do(tie(k.v, b, a)).do(setEvent(k.v, e, at('2026-03-20'))).do(setBefore(k.v, b, { id: e, days: 1 }))
  assert.equal(turnDay(k.v, k.c(c)), null)
  for (let i = 0; i < 12; i++) k.card(`Інше ${i}`)
  assert.deepEqual(surface(k.v).loose.later, [e, b, c])
  const f = k.card('Після концерту'); k.do(tie(k.v, f, e))
  assert.equal(turnDay(k.v, k.c(f)), '2026-03-20')
})

test('дані з давнішої програми, де цих полів немає, читаються як були', () => {
  const k = new Kit(MON), a = k.card('Перша'), b = k.card('Друга')
  k.do(waitOn(k.v, b, { id: a }))
  const w = { ...k.c(b).when! } as Partial<NonNullable<Card['when']>>
  delete w.also; delete w.gap; delete w.chain
  const card = { ...k.c(b), when: w } as Card
  delete (card as Partial<Card>).before
  k.world = { ...k.world, cards: { ...k.world.cards, [b]: card } }
  assert.equal(anchorOf(k.v.world, card.when!, k.v.day).title, 'Перша')
  assert.ok(!live(k, b)); done(k, a); assert.ok(live(k, b))
  assert.equal(hazeAsk(k.v)?.why, 'over', 'чекала на дату, тож тепер питають')
})

test('кроки однієї цілі, записані за чергою, відкриваються мовчки', () => {
  const k = new Kit(MON), { dirs } = k.goal('Ремонт'), a = k.card('Зняти шпалери', { directionId: dirs[0]! }), b = k.card('Шпаклювати', { directionId: dirs[0]! })
  k.do(waitOn(k.v, b, { id: a })); done(k, a)
  assert.ok(live(k, b)); assert.deepEqual(asks(k.v), [])
})

test('хоч як зв’яжи, роботи не замкнеш: доки є незроблене, є за що взятись', () => {
  const r = rng(7)
  for (let round = 0; round < 60; round++) {
    const k = new Kit(MON), ids: string[] = [], { dirs } = k.goal('Ціль')
    const goal = k.v.world.directions[dirs[0]!]!.goalId
    for (let i = 0; i < 9; i++) ids.push(k.card(`С${i}`, r() < 0.4 ? { directionId: dirs[0]! } : {}))
    const pick = () => ids[Math.floor(r() * ids.length)]!
    for (let i = 0; i < 14; i++) {
      // Другий пристрій не бачить того, що щойно зв'язав перший.
      const other = k.v, x = pick(), y = pick(), z = pick()
      k.do(tie(k.v, x, r() < 0.15 ? goal : y)).do(tie(other, y, z))
      if (r() < 0.2) k.do(letGo(k.v, pick()))
    }
    for (let left = ids.length + 1; left > 0; left--) {
      const open = ids.filter(id => ['open', 'waiting'].includes(k.c(id).state))
      if (!open.length) break
      let can = open.filter(id => live(k, id))
      // Лишились ті, хто чекає на саму ціль, а закриває її людина.
      if (!can.length && !open.some(id => k.c(id).directionId)) { k.do(setGoal(goal, 'done')); can = open.filter(id => live(k, id)) }
      assert.ok(can.length, `коло ${round}: ${JSON.stringify(open.map(id => [id, k.c(id).when?.id, k.c(id).when?.also]))}`)
      done(k, can[0]!)
    }
  }
})

test('п’ятсот справ одним ланцюжком не гальмують', () => {
  const k = new Kit(MON), ids = Array.from({ length: 500 }, (_, i) => `x${i}`)
  k.do(ids.map((id, i) => ({ table: 'cards', id, set: { ...k.c(k.card('Зразок')), id, title: `Крок ${i}`, state: i ? 'waiting' : 'open', when: i ? { from: null, to: null, id: ids[i - 1]!, what: null, day: null, ask: null, times: 0, told: null, not: [], chain: true } : null } }) as never))
  const from = Date.now()
  surface(look(k.world, k.now)); proposeDay(k.v)
  assert.ok(Date.now() - from < 1500, `${Date.now() - from} мс`)
})
