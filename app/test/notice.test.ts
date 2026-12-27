/** Слова сповіщень. Коли саме дзвонити, перевіряють тести правил. */
import { expect, test } from 'vitest'
import { noticeText } from '@app/lang/notice'
import { ringing, setEvent, type Clock } from '@app/rules'
import { Kit } from '../../packages/rules/test/kit.ts'

const said = (k: Kit) => ringing(k.v, () => false, 0).map(n => noticeText(k.v, n)).map(x => `${x.title} | ${x.body}`)
const with_ = (at: Clock) => {
  const k = new Kit('2026-12-28'), id = k.card('Потяг', { remind: [1440, 60] })
  return k.do(setEvent(k.v, id, { ...at, roadMin: 0 }))
}

test('подія о першій ночі: «завтра» за календарем, а не за днем програми', () => {
  const k = with_({ day: '2026-12-31', min: 60 })
  expect(said(k.to('2026-12-29'))).toEqual(['На сьогодні | У четвер о 01:00: Потяг'])
  expect(said(k.open('2026-12-29'))).toEqual(['Потяг | У четвер о 01:00'])
  expect(said(k.to('2026-12-30'))).toEqual(['На сьогодні | Завтра о 01:00: Потяг'])
  expect(said(k.to('2026-12-30', 0))).toEqual(['Потяг, о 01:00 | За 1 год'])
})

test('подія вдень: сьогодні лише година, напередодні «завтра»', () => {
  const k = with_({ day: '2026-12-30', min: 600 })
  expect(said(k.to('2026-12-29'))).toEqual(['На сьогодні | Завтра о 10:00: Потяг'])
  expect(said(k.to('2026-12-30'))[0]).toBe('Потяг, о 10:00 | За 1 год')
})
