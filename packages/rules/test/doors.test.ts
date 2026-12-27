/** Дія не робить протилежного тому, що обіцяє. Кожен випадок тут колись ламався. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addDays, apply, borrow, capacityOf, dayState, endOffDays, guessOf, firstPace, freeOn, look, setPace, swap, kindOf, letGo, lowPower, openDay, setEnd, setStrict, spanState, endOf, start, timer, noteDone, place, powerBack, setFree, setHours, setOutside, setToday, sleep, smaller, stop, takeOff, tellLeft, leftOf, undo, type Day, type Id, type Min, type View,
} from '../src/index.ts'
import { Kit, rng } from './kit.ts'

const MON = '2026-03-02', TUE = '2026-03-03', FRI = '2026-03-06'
const put = (k: Kit, id: Id, ask = {}) => { const r = place(k.v, id, ask); assert.ok(r.ok, `не лягло: ${k.c(id).title}`); return k.do(r.changes) }
const daysOf = (k: Kit, id: Id) => Object.values(k.world.placements).filter(p => p.cardId === id && p.offAt === null).map(p => p.day)

test('«Мало сил»: легкі, що лишились, влазять у коротший метр', () => {
  const k = new Kit(MON, 540, { free: [240, 240, 240, 240, 240, 0, 0] })
  for (const n of ['Пошта', 'Рахунки', 'Полиця']) put(k, k.card(n, { estimateMin: 40, type: 'routine' }))
  assert.equal(dayState(k.v).cards.length, 3)
  k.do(lowPower(k.v).changes)
  const s = dayState(k.v)
  assert.ok(s.cards.length >= 1 && s.loadMin <= s.capacity.min + 5, `${s.loadMin} у метрі ${s.capacity.min}`)
  // Метр уже вичерпано: одна легка все одно лишається, її людина й просила.
  const w = new Kit(MON); for (const n of ['Пошта', 'Рахунки']) put(w, w.card(n, { estimateMin: 30, type: 'routine' }))
  w.do(noteDone(w.v, 'Ранок', 150, w.id)).do(lowPower(w.v).changes)
  assert.equal(dayState(w.v).cards.filter(c => !c.done).length, 1)
})

test('«Сили повернулись» не кладе того, що тим часом переклали, відпустили чи приспали', () => {
  const k = new Kit(MON), ids = ['Перекладена', 'Відпущена', 'Приспана', 'Звичайна'].map(n => k.card(n, { estimateMin: 30, type: 'craft' }))
  for (const id of ids) put(k, id)
  k.do(lowPower(k.v).changes)
  assert.ok(ids.every(id => !daysOf(k, id).length))
  put(k, ids[0]!, { day: TUE }); k.do(letGo(k.v, ids[1]!)); k.do(sleep(k.v, ids[2]!, addDays(MON, 5)))
  k.do(powerBack(k.v))
  assert.deepEqual(ids.map(id => daysOf(k, id)), [[TUE], [], [], [MON]])
})

test('«Менша версія» ніколи не більша', () => {
  const k = new Kit(MON)
  for (const estimateMin of [null, 5, 10, 15, 20, 45, 90, 600]) {
    const id = k.card(`${estimateMin}`, { estimateMin }), was = leftOf(k.v, k.c(id))
    k.do(smaller(k.v, id))
    assert.ok(leftOf(k.v, k.c(id)) <= was, `${estimateMin}: ${was} → ${leftOf(k.v, k.c(id))}`)
  }
  const id = k.card('Почата', { estimateMin: 240 })
  k.run(id).wait(60); k.do(stop(k.v)).do(tellLeft(k.v, id, 30))
  const was = leftOf(k.v, k.c(id))
  k.do(smaller(k.v, id))
  assert.ok(leftOf(k.v, k.c(id)) < was)
})

test('узяте понад метр і зняте назад перебором не рахується', () => {
  const start = () => { const k = new Kit(MON), a = k.card('А', { estimateMin: 170, timebox: true }), b = k.card('Б', { estimateMin: 100, timebox: true }); put(k, a); return { k, a, b } }
  const x = start(); put(x.k, x.b, { push: true }); x.k.do(takeOff(x.k.v, x.b, 'back')).open(TUE)
  assert.equal(capacityOf(x.k.v).pushesLeft, 2)
  const y = start(), was = y.k.world, r = place(y.k.v, y.b, { push: true })
  assert.ok(r.ok); y.k.world = apply(apply(was, r.changes), undo(was, r.changes)); y.k.open(TUE)
  assert.equal(capacityOf(y.k.v).pushesLeft, 2, '«Повернути» вертає й перебір')
  const z = start(); put(z.k, z.b, { push: true }); z.k.open(TUE)
  assert.equal(capacityOf(z.k.v).pushesLeft, 1)
})

test('«завтра метр коротший» каже стільки, на скільки він справді стане коротшим', () => {
  const said = (k: Kit, id: Id) => { const r = place(k.v, id); assert.ok(!r.ok); const o = r.options.find(x => x.kind === 'push'); return o?.kind === 'push' ? o : null }
  const k = new Kit(MON); put(k, k.card('А', { estimateMin: 200, timebox: true }))
  const b = k.card('Б', { estimateMin: 80, timebox: true }), { lessMin: less, payDay } = said(k, b)!, was = capacityOf(k.v, TUE).min
  put(k, b, { push: true })
  assert.equal(was - capacityOf(k.v, TUE).min, less); assert.equal(less, 40); assert.equal(payDay, TUE)
  // У п'ятницю завтра вихідний, тож коротшим стане понеділок.
  const f = new Kit(FRI); put(f, f.card('А', { estimateMin: 200, timebox: true }))
  const fb = f.card('Б', { estimateMin: 80, timebox: true }), next = addDays(FRI, 3), o = said(f, fb)!
  assert.deepEqual([o.lessMin, o.payDay], [40, next])
  put(f, fb, { push: true })
  assert.deepEqual([1, 2, 3].map(i => capacityOf(f.v, addDays(FRI, i)).min), [120, 120, 200])
})

test('графік і порада посеред дня: сьогоднішнє лишається, хоч би що було уточнено', () => {
  const k = new Kit(MON, 540, { outside: [480, 480, 480, 480, 480, 0, 0] })
  k.do(setToday(k.v, 480)).do(noteDone(k.v, 'Ранок', 30, k.id))
  k.do(setHours(k.v, { outside: [0, 480, 480, 480, 480, 0, 0] }))
  assert.ok(capacityOf(k.v).min <= 120, `${capacityOf(k.v).min}`)
  // Пари сьогодні скасували, а порада про інші дні цього часу не забирає.
  const s = new Kit(MON, 540, { outside: [240, 240, 240, 240, 240, 0, 0] }); s.do(setOutside(s.v, 0))
  const was = capacityOf(s.v).min
  s.do(setFree(s.v, 420))
  assert.equal(capacityOf(s.v).min, was)
  // Шість днів поспіль: сьомий вихідний, і зміна годин посеред нього робочим його не робить.
  const r = new Kit(MON, 540, { free: Array(7).fill(240) })
  for (let i = 0; i < 6; i++) { r.open(addDays(MON, i)); r.do(noteDone(r.v, 'Робота', 160, r.id)) }
  r.open(addDays(MON, 6)); r.do(noteDone(r.v, 'Дрібне', 20, r.id))
  assert.equal(kindOf(r.v, r.v.day), 'rest')
  r.do(setHours(r.v, { free: Array(7).fill(600) }))
  assert.equal(kindOf(r.v, r.v.day), 'rest')
})

test('порада про метр зсуває кожен день на стільки ж, а не робить усі однаковими', () => {
  const k = new Kit(MON, 540, { free: [120, 480, 480, 480, 120, 0, 0] })
  k.do(setFree(k.v, 510)); assert.deepEqual(k.world.me.free, [150, 510, 510, 510, 150, 0, 0])
  k.do(setFree(k.v, 300)); assert.deepEqual(k.world.me.free, [60, 300, 300, 300, 60, 0, 0])
  const on = { free: 60, outside: 600 }, off = { free: 300, outside: 0 }, s = new Kit(MON, 540, { shifts: { from: MON, days: [on, off] } })
  s.do(setFree(s.v, 240)); assert.deepEqual(s.world.me.shifts!.days.map(d => d.free), [60, 240], 'у змін порада теж діє')
})


test('названа година кінчає день: чверть понад метр не росте разом із зробленим', () => {
  const k = new Kit(MON, 540, { endsAt: 20 * 60 }), id = k.card('Курс', { estimateMin: 600 })
  k.run(id).wait(100); k.do(stop(k.v)).to(MON, 20 * 60 + 5)
  const r = start(k.v, id, k.id)
  assert.ok(!r.ok && r.why === 'shut' && r.options.length > 0)
  // Без зробленого так само, а «лише сказати» не зупиняє ні там, ні там.
  const z = new Kit(MON, 20 * 60 + 5, { endsAt: 20 * 60 }), c = z.card('Курс', { estimateMin: 60 })
  assert.equal(start(z.v, c, z.id).ok, false)
  z.do(setStrict(z.v, 'soft')); assert.equal(start(z.v, c, z.id).ok, true)
  // До кінця дня стеля не обіцяє більше, ніж лишилось годинника; таймер каже «досить» саме о цій порі.
  const t = new Kit(MON, 19 * 60, { endsAt: 20 * 60 }), x = t.card('Курс', { estimateMin: 600 })
  assert.ok(capacityOf(t.v).ceil <= 60)
  t.run(x).wait(50); assert.notEqual(timer(t.v)!.signal, 'shut')
  t.wait(11); assert.equal(timer(t.v)!.signal, 'shut')
})

test('пізніший кінець дня, названий після початку роботи, діє із завтра, а раніший одразу', () => {
  const end = (endsAt: number | null) => { const k = new Kit(MON, 540, { endsAt: 20 * 60 }); k.do(noteDone(k.v, 'Ранок', 30, k.id)).do(setEnd(k.v, endsAt)); return k }
  const min = (k: Kit) => { k.to(MON, 19 * 60); return capacityOf(k.v).min }
  assert.equal(min(end(23 * 60)), min(end(20 * 60))); assert.equal(min(end(null)), min(end(20 * 60))); assert.equal(min(end(60)), min(end(20 * 60)), 'перша ночі пізніша за восьму вечора')
  assert.ok(min(end(19 * 60 + 15)) < min(end(20 * 60)))
  const k = end(23 * 60); k.open(TUE, 21 * 60)
  assert.ok(capacityOf(k.v).min > 0, 'завтра вже нова година')
  const early = new Kit(MON, 540, { endsAt: 20 * 60 }); early.do(setEnd(early.v, 23 * 60)); early.to(MON, 21 * 60)
  assert.ok(capacityOf(early.v).min > 0, 'до початку роботи діє одразу')
})

test('скасовані пари звичайного дня не подовжують і не вкорочують', () => {
  const guess = (cancel: boolean, part: number) => {
    const k = new Kit(MON, 540, { free: [240, 240, 240, 240, 240, 0, 0], auto: [0, 1, 2, 3, 4], outside: [240, 240, 240, 240, 240, 0, 0] })
    for (let w = 0; w < 5; w++) { k.open(addDays(MON, w * 7)); k.do(openDay(k.v)); if (cancel) k.do(setOutside(k.v, 0)); k.do(noteDone(k.v, 'Робота', Math.round(freeOn(k.v, k.v.day) * 0.7 * part), k.id)) }
    k.open(addDays(MON, 35)); return guessOf(k.v, 0).min
  }
  assert.equal(guess(true, 1), guess(false, 1)); assert.equal(guess(true, 0.5), guess(false, 0.5))
})

test('пари «туди й назад» вертають той самий час на справи', () => {
  for (const [free, outside, other] of [[420, 240, 0], [60, 0, 600], [300, 480, 120]] as const) {
    const k = new Kit(MON, 540, { outside: Array(7).fill(outside) })
    k.do(setToday(k.v, free)).do(setOutside(k.v, other)).do(setOutside(k.v, 180)).do(setOutside(k.v, outside))
    assert.equal(freeOn(k.v, MON), free, `${free} при ${outside}`)
    k.do(setToday(k.v, 90)).do(setOutside(k.v, 0))
    assert.equal(freeOn(k.v, MON), Math.min(90 + outside, 480), 'сказане наново головніше за давнє')
  }
})

test('позичити день пропонують лише тоді, коли сьогодні від цього справді стане більше', () => {
  // Після зміни на 10 годин позичений день дав би ту саму годину: відпочинок віддано б задарма.
  const k = new Kit(MON, 1080, { free: Array(7).fill(60), outside: Array(7).fill(600) }), id = k.card('Курс', { estimateMin: 120 })
  k.do(noteDone(k.v, 'Щось', 60, k.id))
  const r = start(k.v, id, k.id)
  assert.ok(!r.ok && r.options.length > 0 && r.options.every(o => o.kind !== 'borrow'), JSON.stringify(r))
  const wide = new Kit(MON), x = wide.card('Курс', { estimateMin: 300 }); wide.do(noteDone(wide.v, 'Щось', 300, wide.id))
  const w = start(wide.v, x, wide.id), o = !w.ok && w.options.find(y => y.kind === 'borrow')
  assert.ok(o && o.kind === 'borrow')
  wide.do(borrow(wide.v, null, o.payDays[0]!)); assert.ok(start(wide.v, x, wide.id).ok)
})

/** «Усе одно взяти» кладе справу, а день, що це поверне, коротшає рівно на обіцяне. */
function pushed(v: View, id: Id, day: Day, o: { lessMin: Min; payDay: Day | null }): boolean {
  const r = place(v, id, { day, push: true })
  if (!r.ok || !o.payDay) return r.ok
  // Обіцяне рахується від повного метра, тож порівнюємо там, де понад нього ще нічого не взято.
  if (day !== v.day || dayState(v).loadMin > capacityOf(v).parts[0]!.min) return true
  return capacityOf(v, o.payDay).min - capacityOf(look(apply(v.world, r.changes), v.now), o.payDay).min === o.lessMin
}

test('випадкові дні: кожен запропонований вихід справді кладе справу', () => {
  const seen = new Set<string>()
  for (let seed = 1; seed <= 250; seed++) {
    const r = rng(seed), any = <T>(x: readonly T[]): T => x[Math.floor(r() * x.length)]!, week = (x: number[]) => Array.from({ length: 7 }, () => any(x))
    const k = new Kit(MON, any([540, 900, 1100]), { free: week([60, 180, 300, 480]), outside: week([0, 0, 240, 480]), auto: r() < 0.4 ? [0, 1, 2, 3, 4, 5, 6] : null, endsAt: r() < 0.3 ? 1200 : null })
    const { dirs } = k.goal('Ціль'), ids = Array.from({ length: 8 }, (_, i) => k.card(`${i}`, { estimateMin: any([null, 15, 60, 90, 180, 600]), type: any([null, 'craft', 'talk']), directionId: any([null, dirs[0]!]), due: r() < 0.3 ? addDays(MON, 6) : null, pace: r() < 0.2 ? { min: any([null, 30]), days: null } : null }))
    if (r() < 0.3) k.do(noteDone(k.v, 'Щось', any([20, 90]), k.id))
    for (const id of ids) {
      const day = any([MON, MON, TUE]), v = k.v, x = place(v, id, { day })
      if (x.ok) { k.do(x.changes); continue }
      const after = (ch: Parameters<Kit['do']>[0]) => look(apply(k.world, ch), v.now)
      for (const o of x.options) {
        seen.add(o.kind)
        const works = o.kind === 'bite' ? place(v, id, { day, portionMin: o.portionMin }).ok : o.kind === 'push' ? pushed(v, id, day, o)
          : o.kind === 'later' ? place(v, id, { day: o.day, ...(o.portionMin && { portionMin: o.portionMin }) }).ok
            : o.kind === 'more' ? place(after(setToday(v, o.freeMin, day)), id, { day }).ok : o.kind === 'pace' ? place(after(setPace(v, id, firstPace(k.c(id)))), id, { day }).ok
              : o.kind === 'borrow' ? capacityOf(after(borrow(v, null, o.payDays[0]!, day)), day).ceil > capacityOf(v, day).ceil
                : o.kind === 'swap' ? (s => s.loadMin <= s.capacity.min + 5)(dayState(after(swap(v, id, o.cardIds, day)), day)) : true
        assert.ok(works, `${seed}: ${JSON.stringify([day, o, k.c(id), capacityOf(v, day)])}`)
      }
    }
  }
  assert.deepEqual(['bite', 'borrow', 'later', 'more', 'pace', 'push', 'swap'].filter(x => !seen.has(x)), [])
})

test('вихідний, у який усе ж є зміна, не довший за робочий день із такою самою зміною', () => {
  const rest = (outside: number) => { const k = new Kit(MON, 540, { free: Array(7).fill(0) }); k.do(setOutside(k.v, outside)); const c = capacityOf(k.v); assert.equal(c.kind, 'rest'); return c.min }
  assert.deepEqual([0, 240, 480, 540, 600, 720].map(rest), [120, 120, 120, 60, 45, 45])
  assert.equal(rest(600), capacityOf(new Kit(MON, 540, { outside: Array(7).fill(600) }).v).min)
})

test('лікарняний, накривши вихідний за позичений день, його не з\'їдає', () => {
  const k = new Kit(MON), pay = borrow(k.v, null, TUE)
  if (!pay.length) return assert.fail('день мав позичитись')
  k.do(pay); assert.equal(kindOf(k.v, TUE), 'rest')
  const WED = addDays(MON, 2)
  k.do([TUE, WED].map(id => ({ table: 'days' as const, id, set: { kind: 'off' as const } })))
  k.do(endOffDays(k.v))
  assert.equal(kindOf(k.v, TUE), 'rest', 'позичене повертають'); assert.equal(kindOf(k.v, WED), 'work')
})

test("перебір перед вихідними повертає перший робочий день, один раз", () => {
  const SAT = addDays(FRI, 1), SUN = addDays(FRI, 2), NEXT = addDays(FRI, 3)
  const worked = (free?: number[]) => { const k = new Kit(FRI, 540, free ? { free } : {}); return k.do(noteDone(k.v, 'Щось', 300, k.id)) }
  const mins = (k: Kit, days: Day[]) => days.map(d => { k.open(d); return capacityOf(k.v).min })
  const k = worked()
  assert.deepEqual(mins(k, [SAT, SUN, NEXT]), [120, 120, 180])
  assert.deepEqual(capacityOf(k.v).parts.at(-1), { why: 'yesterday', min: -60, from: FRI })
  assert.deepEqual(mins(k, [addDays(FRI, 4)]), [240], 'повернуто раз, далі знов повний метр')
  // Зайве в суботу додається, але коротше за половину понеділок не стає.
  const more = worked(); more.open(SAT).do(noteDone(more.v, 'Ще', 140, more.id)); assert.deepEqual(mins(more, [NEXT]), [160])
  const much = worked(); much.open(SAT).do(noteDone(much.v, 'Ще', 300, much.id)); assert.deepEqual(mins(much, [NEXT]), [120])
  // Понеділок теж вихідний: повертає вівторок. Чотири дні відпочинку самі повернули все.
  const off = (n: number) => { const x = worked(); return x.do(Array.from({ length: n }, (_, i) => ({ table: 'days' as const, id: addDays(NEXT, i), set: { kind: 'off' as const } }))) }
  assert.deepEqual(mins(off(1), [addDays(NEXT, 1)]), [180]); assert.deepEqual(mins(off(2), [addDays(NEXT, 2)]), [240])
})

test('«Горить» у п\'ятницю забирає половину понеділка, а позичену суботу не чіпає', () => {
  const NEXT = addDays(FRI, 3), k = new Kit(FRI), x = k.card('Впав сервер', { estimateMin: 60 })
  k.do(noteDone(k.v, 'День', 310, k.id)); const r = start(k.v, x, k.id, { fire: true }); assert.ok(r.ok)
  k.do(r.changes).wait(40).do(stop(k.v))
  k.open(NEXT); assert.deepEqual(capacityOf(k.v).parts.at(-1), { why: 'fire', min: -120, from: FRI })
  const b = new Kit(FRI), SAT = addDays(FRI, 1); b.do(noteDone(b.v, 'Щось', 300, b.id)).open(SAT)
  const full = capacityOf(b.v).min, days = borrow(b.v, null, addDays(FRI, 4)); assert.ok(days.length); b.do(days)
  assert.ok(capacityOf(b.v).min > full && capacityOf(b.v).parts.every(p => p.why !== 'yesterday'))
  b.open(NEXT); assert.equal(capacityOf(b.v).min, 180, 'позичена субота п\'ятничного не списує')
})

test('огляд тижня і вечір називають той самий перебір, хоч би чому метр був коротший', () => {
  const k = new Kit(MON); k.do(lowPower(k.v).changes).do(noteDone(k.v, 'Щось', 200, k.id))
  const said = endOf(k.v, MON); assert.deepEqual([said.overMin, said.calm], [80, false])
  k.open(TUE).do(noteDone(k.v, 'Інше', 200, k.id))
  const w = spanState(k.v, MON, addDays(MON, 6))
  assert.deepEqual([w.activeDays, w.calmDays, w.overMin], [2, 1, 80])
  assert.equal(capacityOf(k.v).min, 240, 'завтра через утому коротшим не стає, як і раніше')
  // Після вчорашнього перебору метр 180: повні чотири години того дня вже понад нього.
  const y = new Kit(MON); y.do(noteDone(y.v, 'Щось', 300, y.id)).open(TUE).do(noteDone(y.v, 'Інше', 240, y.id))
  assert.equal(endOf(y.v, TUE).overMin, 60)
  y.open(addDays(MON, 7)); const s = spanState(y.v, MON, addDays(MON, 6)); assert.deepEqual([s.calmDays, s.overMin], [0, 120])
  // Випадкові тижні: що б не сталося, сума вечорів і є числом огляду.
  for (let seed = 1; seed <= 60; seed++) {
    const r = rng(seed), any = <T>(x: readonly T[]): T => x[Math.floor(r() * x.length)]!, z = new Kit(MON, 540, { endsAt: r() < 0.3 ? 1200 : null })
    let over = 0, calm = 0, active = 0
    if (r() < 0.2) z.do([{ table: 'weeks', id: MON, set: { quiet: true } }])
    for (let i = 0; i < 7; i++) {
      z.open(addDays(MON, i)); if (r() < 0.2) z.do(lowPower(z.v).changes)
      const pay = addDays(MON, i + 1); if (r() < 0.2) z.do(borrow(z.v, null, pay))
      if (r() < 0.8) z.do(noteDone(z.v, 'Щось', any([60, 200, 300]), z.id)); else continue
      z.wait(600); const e = endOf(z.v, z.v.day); over += e.overMin; active++; if (e.calm) calm++
    }
    z.open(addDays(MON, 7)); const w = spanState(z.v, MON, addDays(MON, 6))
    assert.deepEqual([w.activeDays, w.calmDays, w.overMin], [active, calm, Math.round(over)], `${seed}`)
  }
})
