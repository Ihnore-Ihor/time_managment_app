import { expect, test } from 'vitest'
import { surface } from '../src/water/pixel.ts'

const all = (f: (x: number, t: number) => number) => Array.from({ length: 110 }, (_, x) => Array.from({ length: 200 }, (_, i) => f(x, i / 2))).flat()

test('піксельна хвиля помітна, але не торкається поля над нею', () => {
  const up = all((x, t) => surface(x, t)[0]), top = Math.max(...up.map(Math.abs))
  expect(top).toBeGreaterThan(2); expect(top).toBeLessThan(3.5)
  expect(Math.abs(up.reduce((a, b) => a + b, 0) / up.length)).toBeLessThan(0.1)
})
test('за один кадр вода переступає щонайбільше на клітинку', () => {
  for (let x = 0; x < 110; x += 3) for (let i = 0; i < 400; i++) expect(Math.abs(surface(x, i / 8)[0] - surface(x, (i + 1) / 8)[0])).toBeLessThan(1)
})
test('піна ходить туди й назад, а не пливе геть', () => { expect(Math.max(...all((x, t) => Math.abs(surface(x, t)[1])))).toBeLessThan(3.5) })
