import { expect, test } from 'vitest'
import { atFor, type Row } from '../src/data/sheet.ts'

test('місце в порядку зберігає час, а не перенумерування', () => {
  const r = [100, 200, 300].map((at, i) => ({ cardId: `c${i}`, at })) as Row[]
  expect(atFor(r, 'new', 1, 999)).toBe(150)
  expect(atFor(r, 'new', 3, 999)).toBe(1300)
  expect(atFor(r, 'c2', 0, 999)).toBeLessThan(100)
  expect(atFor([], 'new', 0, 999)).toBe(999)
})
