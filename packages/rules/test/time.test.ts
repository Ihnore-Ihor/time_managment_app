import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addDays, borrow, borrowDays, capacityOf, dayAt, dayState, daysBetween, finish, forgotten, instantOf, running, setToday, stop, takeOffDays, timer, today, undo, weekday, weekOf, workedOn,
} from '../src/index.ts'
import { Kit } from './kit.ts'

const at = (iso: string) => Date.parse(iso)

test('день починається о четвертій, а не опівночі', () => {
  assert.equal(dayAt(at('2026-01-15T01:30:00+02:00'), 'Europe/Kyiv', 240), '2026-01-14')
  assert.equal(dayAt(at('2026-01-15T03:59:59+02:00'), 'Europe/Kyiv', 240), '2026-01-14')
  assert.equal(dayAt(at('2026-01-15T04:00:00+02:00'), 'Europe/Kyiv', 240), '2026-01-15')
  assert.equal(dayAt(at('2026-01-15T00:00:00+02:00'), 'Europe/Kyiv', 0), '2026-01-15')
})

test('весна: доба на 23 години не губить і не подвоює дня', () => {
  const seen: string[] = []
  for (let t = at('2026-03-27T12:00:00Z'); t < at('2026-03-31T12:00:00Z'); t += 15 * 60_000) {
    const d = dayAt(t, 'Europe/Kyiv', 240)
    if (seen.at(-1) !== d) seen.push(d)
  }
  assert.deepEqual(seen, ['2026-03-27', '2026-03-28', '2026-03-29', '2026-03-30', '2026-03-31'])
  assert.equal(daysBetween('2026-03-28', '2026-03-30'), 2)
  assert.equal(addDays('2026-03-28', 1), '2026-03-29')
})

test('осінь: година, що повторюється, лишається в тому самому дні, а таймер рахує справжні хвилини', () => {
  const k = new Kit('2026-10-24', 23 * 60)
  const id = k.card('Дописати розділ', { estimateMin: 240 })
  k.now.at = at('2026-10-25T02:30:00+03:00')
  k.run(id)
  k.now.at = at('2026-10-25T03:30:00+02:00') // за годинником минула година, насправді дві
  assert.equal(timer(k.v)!.min, 120)
  assert.equal(k.v.day, '2026-10-24')
})

test('весна: година, якої не було, не додається до таймера', () => {
  const k = new Kit('2026-03-28', 23 * 60)
  const id = k.card('Довга ніч', { estimateMin: 240 })
  k.now.at = at('2026-03-29T02:30:00+02:00')
  k.run(id)
  k.now.at = at('2026-03-29T04:30:00+03:00')
  assert.equal(timer(k.v)!.min, 60)
})

test('місцевий час перетворюється на мить і назад у дні переведення годинника', () => {
  for (const day of ['2026-03-28', '2026-03-29', '2026-10-24', '2026-10-25', '2026-06-01']) {
    for (const min of [300, 600, 1290, 1439, 30, 200]) {
      const t = instantOf(day, min, 'Europe/Kyiv', 240)
      assert.equal(dayAt(t, 'Europe/Kyiv', 240), day, `${day} ${min}`)
    }
  }
})

test('справа, почата до півночі й закрита після, належить дню початку', () => {
  const k = new Kit('2026-05-04', 23 * 60 + 30)
  const id = k.card('Відправити звіт', { estimateMin: 60 })
  k.run(id).wait(70)
  k.do(finish(k.v, id)!.changes)
  assert.equal(k.c(id).doneDay, '2026-05-04')
  assert.equal(workedOn(k.v, '2026-05-04'), 70)
  assert.equal(workedOn(k.v, '2026-05-05'), 0)
})

test('переліт на захід: календар відступив, але початий день не прожити двічі', () => {
  const k = new Kit('2026-06-10', 9 * 60, {}, 'Asia/Tokyo')
  const there = { at: k.now.at + 60_000, zone: 'Pacific/Honolulu' }
  assert.equal(dayAt(there.at, there.zone, 240), '2026-06-09')
  assert.equal(today(k.world, there), '2026-06-10')
  assert.equal(today(k.world, { ...there, at: there.at + 24 * 3600_000 }), '2026-06-10')
  assert.equal(today(k.world, { ...there, at: there.at + 48 * 3600_000 }), '2026-06-11')
})

test('переліт на схід: пропущений день не ламає нічого', () => {
  const k = new Kit('2026-06-10', 20 * 60, {}, 'America/New_York')
  k.card('Валіза', { estimateMin: 30 })
  k.now = { at: k.now.at + 14 * 3600_000, zone: 'Asia/Tokyo' }
  assert.equal(k.v.day, '2026-06-11')
  assert.equal(dayState(k.v).capacity.min, 240)
})

test('відрізок, записаний у старому поясі, не переїжджає в інший день', () => {
  const k = new Kit('2026-06-10', 22 * 60)
  const id = k.card('Лист', { estimateMin: 30 })
  k.run(id).wait(30).do(stop(k.v))
  k.now.zone = 'America/Los_Angeles'
  assert.equal(workedOn(k.v, '2026-06-10'), 30)
})

test('невідомий пояс не ламає програму', () => {
  assert.equal(dayAt(at('2026-01-15T12:00:00Z'), 'Mars/Olympus', 240), '2026-01-15')
})

test('годинник, переведений назад, не дає від’ємного часу', () => {
  const k = new Kit()
  const id = k.card('Щось', { estimateMin: 30 })
  k.run(id).wait(-90)
  assert.equal(timer(k.v)!.min, 0)
  assert.equal(finish(k.v, id)!.actualMin, null)
})

test('забутий на ніч таймер не з’їдає день, а просить відповісти', () => {
  const k = new Kit('2026-05-04', 18 * 60)
  const id = k.card('Прибрати', { estimateMin: 30 })
  k.run(id)
  k.open('2026-05-05', 9 * 60)
  assert.equal(timer(k.v)!.signal, 'forgot')
  assert.equal(forgotten(k.v).length, 1)
  assert.ok(workedOn(k.v, '2026-05-04') <= 45)
  assert.equal(dayState(k.v).workedMin, 0)
})

test('два таймери після злиття пристроїв: іде пізніший, ранній закінчився тоді ж', () => {
  const k = new Kit('2026-05-04')
  const a = k.card('З ноутбука', { estimateMin: 120 })
  const b = k.card('З телефона', { estimateMin: 60 })
  const t = k.now.at
  k.do([
    { table: 'sessions', id: 's1', set: { id: 's1', cardId: a, start: t, end: null, day: '2026-05-04', fixedMin: null } },
    { table: 'sessions', id: 's2', set: { id: 's2', cardId: b, start: t + 40 * 60_000, end: null, day: '2026-05-04', fixedMin: null } },
  ]).wait(60)
  assert.equal(running(k.world)!.id, 's2')
  assert.equal(workedOn(k.v, '2026-05-04'), 60)
  k.do(stop(k.v))
  assert.equal(running(k.world), null)
  assert.equal(workedOn(k.v, '2026-05-04'), 60)
})

test('дні тижня', () => {
  assert.equal(weekday('2026-12-21'), 0)
  assert.equal(weekday('2026-12-27'), 6)
  assert.equal(weekOf('2026-12-27'), '2026-12-21')
  assert.equal(weekOf('2027-01-01'), '2026-12-28')
  assert.equal(addDays('2028-02-28', 1), '2028-02-29')
})

test('«Повернути» про майбутній день не переносить людину в завтра', () => {
  const k = new Kit('2026-05-04'), was = k.world
  for (const ch of [setToday(k.v, 120, '2026-05-05'), takeOffDays(k.v, '2026-05-05', '2026-05-08').changes, borrow(k.v, null, '2026-05-05')]) {
    assert.ok(ch.length > 0)
    k.world = was
    k.do(ch).do(undo(was, ch))
    assert.equal(k.v.day, '2026-05-04')
    assert.deepEqual(k.v.seen, ['2026-05-04'])
    assert.equal(capacityOf(k.v, '2026-05-05').min, 240)
  }
  assert.ok(borrowDays(k.v).length > 0)
})

test('«Повернути» знімає й тихий тиждень', () => {
  const k = new Kit('2026-05-04'), was = k.world, ch = [{ table: 'weeks', id: '2026-05-04', set: { quiet: true } }] as const
  k.do([...ch])
  assert.equal(capacityOf(k.v).min, 120)
  k.do(undo(was, ch))
  assert.equal(capacityOf(k.v).min, 240)
})
