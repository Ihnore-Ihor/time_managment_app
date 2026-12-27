import { expect, test } from 'vitest'
import { emptyWorld, look, newCard, repeatOf, type Card, type Repeat } from '@app/rules'
import { calendarFile } from '../src/data/ics.ts'

const now = { at: Date.parse('2026-03-23T09:00:00+02:00'), zone: 'Europe/Kyiv' }
const make = (set: Partial<Card>, title = 'Лікар') => {
  const world = emptyWorld({ free: [240, 240, 240, 240, 240, 0, 0] })
  const card = { ...newCard(world, now, 'a1', title).set, ...set, id: 'a1' } as Card
  return calendarFile(look({ ...world, cards: { a1: card } }, now), card)?.replace(/\r\n /g, '').split('\r\n') ?? null
}

test('подія, власне нагадування й строк стають подією календаря з дзвінком', () => {
  const event = make({ at: { day: '2026-03-30', min: 14 * 60, roadMin: 30 }, estimateMin: 40, firstStep: 'Взяти, картку' })!
  expect(event).toEqual(expect.arrayContaining(['DTSTART:20260330T110000Z', 'DTEND:20260330T114000Z', 'TRIGGER:-PT45M', 'DESCRIPTION:Взяти\\, картку'])) // уже літній час
  expect(make({ bell: { day: '2026-03-24', min: 9 * 60 } })).toEqual(expect.arrayContaining(['DTSTART:20260324T070000Z', 'TRIGGER:PT0M']))
  expect(make({ due: '2026-03-27' })).toEqual(expect.arrayContaining(['DTSTART;VALUE=DATE:20260327', 'DTEND;VALUE=DATE:20260328', 'TRIGGER:-PT900M']))
  expect(make({})).toBeNull()
})

test('щотижнева подія повторюється й лишається о своїй годині після переведення годинника', () => {
  const lesson = make({ at: { day: '2026-03-23', min: 18 * 60 + 5, roadMin: 0 }, estimateMin: 60, repeat: { everyDays: 7, from: 'done' }, remind: [] })!
  expect(lesson).toEqual(expect.arrayContaining(['DTSTART:20260323T180500', 'DURATION:PT60M', 'RRULE:FREQ=DAILY;INTERVAL=7']))
  expect(lesson.some(l => l.startsWith('TRIGGER'))).toBe(false)
})

test('рядки не довші за 75 байтів, навіть кирилицею', () => {
  const world = emptyWorld({ free: null }), card = { ...newCard(world, now, 'a1', 'Дуже довга назва справи '.repeat(12)).set, id: 'a1', at: { day: '2026-03-30', min: 600, roadMin: 0 } } as Card
  const file = calendarFile(look({ ...world, cards: { a1: card } }, now), card)!
  for (const line of file.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
})

test('поїздка на кілька днів займає їх усі, а ритм говорить мовою календаря', () => {
  expect(make({ at: { day: '2026-03-30', min: 720, roadMin: 0, noHour: true, to: '2026-04-03' } })).toEqual(expect.arrayContaining(['DTSTART;VALUE=DATE:20260330', 'DTEND;VALUE=DATE:20260404']))
  const rule = (set: Partial<Repeat>) => make({ at: { day: '2026-03-24', min: 18 * 60, roadMin: 0 }, estimateMin: 60, repeat: repeatOf(set) })!.find(l => l.startsWith('RRULE'))
  expect(rule({ days: [1, 3] })).toBe('RRULE:FREQ=WEEKLY;BYDAY=TU,TH')
  expect(rule({ date: 24 })).toBe('RRULE:FREQ=MONTHLY;BYMONTHDAY=24')
  expect(rule({ date: 31 })).toBe('RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1')
  expect(rule({ date: 7, month: 0 })).toBe('RRULE:FREQ=YEARLY;BYMONTH=1;BYMONTHDAY=7')
  expect(rule({ everyDays: 14 })).toBe('RRULE:FREQ=DAILY;INTERVAL=14')
})

test('подія без години й строк: календар дзвонить за стільки днів, скільки просила людина, або мовчить', () => {
  const alarms = (set: Partial<Card>) => make(set)!.filter(l => l.startsWith('TRIGGER'))
  const day = { day: '2026-03-12', min: 720, roadMin: 0, noHour: true }
  expect(alarms({ at: day })).toEqual(['TRIGGER:-PT900M'])
  expect(alarms({ at: day, remind: [] })).toEqual([])
  expect(alarms({ due: '2026-03-12', remind: [0, 7 * 1440] })).toEqual(['TRIGGER:PT540M', `TRIGGER:-PT${7 * 1440 - 540}M`])
  // Поїздка на кілька днів має годину виїзду: за дві години до сьомої ранку є п'ята.
  expect(alarms({ at: { day: '2026-03-12', min: 420, roadMin: 0, to: '2026-03-14' }, remind: [120] })).toEqual(['TRIGGER:PT300M'])
  // «За день» додається до звичного нагадування.
  expect(alarms({ at: { day: '2026-03-12', min: 600, roadMin: 0 }, remind: [1440] })).toEqual(['TRIGGER:-PT15M', 'TRIGGER:-PT1440M'])
})
