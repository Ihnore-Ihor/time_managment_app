import { expect, test } from 'vitest'
import { atFor, indexAt, layoutDay, type Row } from '../src/data/sheet.ts'

const o = { cap: 240, full: 240, ppm: 2, min: 44, evening: 100 }
const rows = (...m: number[]) => m.map((costMin, i) => ({ cardId: `c${i}`, costMin }))

test('висота дорівнює часу, межа стоїть там, де скінчились години', () => {
  const l = layoutDay(rows(60, 30), o)
  expect(l.boxes.map(b => [b.y, b.h])).toEqual([[0, 120], [120, 60]])
  expect(l.capY).toBe(480)
  expect(l.links.map(x => x.h)).toEqual([120, 120, 120, 120])
  expect(l.height).toBe(580)
})
test('короткі картки розтягують метр разом із собою', () => {
  const l = layoutDay(rows(60, 5, 60), o) // 5 хв займають 44 px замість 10
  expect(l.boxes[1]).toMatchObject({ y: 120, h: 44, half: 0 })
  expect(l.boxes[2]!.y).toBe(164)
  expect(l.capY).toBe(164 + 120 + (240 - 125) * 2)
  expect(l.links[1]!.h).toBe(44 + 110)
})
test('дві короткі стають поруч, третя під ними', () => {
  const l = layoutDay(rows(15, 10, 15), o)
  expect(l.boxes.map(b => [b.half, b.y])).toEqual([[0, 0], [1, 0], [0, 50]])
  expect(l.endMin).toBe(40)
})
test('понад межу картка виходить нижче риски, вечір відсувається за неї', () => {
  const l = layoutDay(rows(200, 90), o), last = l.boxes[1]!
  expect(last.y).toBeLessThan(l.capY)
  expect(last.y + last.h).toBeGreaterThan(l.capY)
  expect(l.height).toBeGreaterThanOrEqual(last.y + last.h)
})
test('забрана година складена, а з неповної видно, скільки лишилось', () => {
  const l = layoutDay([], { ...o, cap: 150 })
  expect(l.links.map(x => [x.n, x.h, x.folded])).toEqual([[1, 120, false], [2, 120, false], [3, 60, false], [0, 60, true], [4, 120, true]])
})
test('побут додає метру окрему ланку й межі не зменшує', () => {
  const l = layoutDay(rows(240, 30), { ...o, home: 30 })
  expect(l.capY).toBe(540)
  expect(l.boxes[1]!.y + l.boxes[1]!.h).toBe(540)
  expect(l.links.filter(x => x.home)).toEqual([{ n: 0, y: 480, h: 60, folded: false, home: true }])
})
test('куди ляже, якщо відпустити', () => {
  const l = layoutDay(rows(60, 60), o)
  expect([10, 100, 200, 500].map(y => indexAt(l, y, 0.5))).toEqual([0, 1, 2, 2])
  expect(indexAt(l, 200, 0.5, 'c0')).toBe(1)
})
test('місце в порядку зберігає час, а не перенумерування', () => {
  const r = [100, 200, 300].map((at, i) => ({ cardId: `c${i}`, at })) as Row[]
  expect(atFor(r, 'new', 1, 999)).toBe(150)
  expect(atFor(r, 'new', 3, 999)).toBe(1300)
  expect(atFor(r, 'c2', 0, 999)).toBeLessThan(100)
  expect(atFor([], 'new', 0, 999)).toBe(999)
})
