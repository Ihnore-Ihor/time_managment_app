import { expect, test } from 'vitest'
import { parseThought, parseThoughts } from '../src/data/parse.ts'

const day = '2026-12-24' // четвер
const p = (s: string) => { const t = parseThought(s, day)!; return [t.title, t.estimateMin, t.due] }

test('час наприкінці', () => {
  expect(p('подзвонити мамі 15 хв')).toEqual(['Подзвонити мамі', 15, null])
  expect(p('Звіт 1 год 30 хв')).toEqual(['Звіт', 90, null])
  expect(p('Звіт 1,5 год')).toEqual(['Звіт', 90, null])
  expect(p('прибрати пів години')).toEqual(['Прибрати', 30, null])
  expect(p('прибрати 20хв')).toEqual(['Прибрати', 20, null])
})
test('день наприкінці, в будь-якому порядку з часом', () => {
  expect(p('здати звіт до пʼятниці 2 год')).toEqual(['Здати звіт', 120, '2026-12-25'])
  expect(p('здати звіт 2 год до четверга')).toEqual(['Здати звіт', 120, '2026-12-31'])
  expect(p('купити хліб завтра')).toEqual(['Купити хліб', null, '2026-12-25'])
  expect(p('податки до 15 січня')).toEqual(['Податки', null, '2027-01-15'])
  expect(p('свято 30 лютого')).toEqual(['Свято 30 лютого', null, null])
})
test('назву не псує', () => {
  expect(p('завтра')).toEqual(['Завтра', null, null])
  expect(p('15 хв')).toEqual(['15 хв', null, null])
  expect(p('Прочитати «1984»')).toEqual(['Прочитати «1984»', null, null])
  expect(p('Кіно субота')).toEqual(['Кіно субота', null, null])
  expect(parseThought('   ', day)).toBeNull()
})
test('кілька думок', () => {
  expect(parseThoughts('- хліб\n- молоко 5 хв; лист\n\n', day).map(t => t.title)).toEqual(['Хліб', 'Молоко', 'Лист'])
})
