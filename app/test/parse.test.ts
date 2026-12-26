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
  expect(p('податки до 15 січня')).toEqual(['Податки', null, '2027-01-15'])
  expect(p('свято 30 лютого')).toEqual(['Свято 30 лютого', null, null])
})
test('«до» є строком, «у» і «завтра» є днем, коли робити', () => {
  const w = (x: string) => { const t = parseThought(x, day)!; return [t.title, t.due, t.on] }
  expect(w('купити хліб завтра')).toEqual(['Купити хліб', null, '2026-12-25'])
  expect(w('зателефонувати в понеділок')).toEqual(['Зателефонувати', null, '2026-12-28'])
  expect(w('звіт до завтра')).toEqual(['Звіт', '2026-12-25', null])
  expect(w('стоматолог 3 січня 1 год')).toEqual(['Стоматолог', null, '2027-01-03'])
  expect(w('квитки на пʼятницю')).toEqual(['Квитки на пʼятницю', null, null])
  expect(w('подарунки на 7 січня')).toEqual(['Подарунки на 7 січня', null, null])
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

test('англійською: час наприкінці', () => {
  expect(p('call mom 15 min')).toEqual(['Call mom', 15, null])
  expect(p('Report 1 h 30 min')).toEqual(['Report', 90, null])
  expect(p('Report 1h30m')).toEqual(['Report', 90, null])
  expect(p('Report 1.5 hours')).toEqual(['Report', 90, null])
  expect(p('Report for 1 hour and 20 minutes')).toEqual(['Report', 80, null])
  expect(p('tidy up for half an hour')).toEqual(['Tidy up', 30, null])
  expect(p('read an hour and a half')).toEqual(['Read', 90, null])
  expect(p('swim 500 m')).toEqual(['Swim 500 m', null, null])
})
test('англійською: "by" є строком, "on" і "tomorrow" є днем, коли робити', () => {
  const w = (x: string) => { const t = parseThought(x, day)!; return [t.title, t.estimateMin, t.due, t.on] }
  expect(w('hand in the report by Friday 2 h')).toEqual(['Hand in the report', 120, '2026-12-25', null])
  expect(w('buy bread tomorrow')).toEqual(['Buy bread', null, null, '2026-12-25'])
  expect(w('call the bank 10 min on Monday')).toEqual(['Call the bank', 10, null, '2026-12-28'])
  expect(w('taxes by January 15')).toEqual(['Taxes', null, '2027-01-15', null])
  expect(w('dentist 3 January 1 h')).toEqual(['Dentist', 60, null, '2027-01-03'])
  expect(w('dentist on Jan 3rd')).toEqual(['Dentist', null, null, '2027-01-03'])
  expect(w('party on the 31st of December')).toEqual(['Party', null, null, '2026-12-31'])
  expect(w('tickets for Friday')).toEqual(['Tickets for Friday', null, null, null])
  expect(w('presents for January 7')).toEqual(['Presents for January 7', null, null, null])
  expect(w('Cinema Saturday')).toEqual(['Cinema Saturday', null, null, null])
  expect(w('Read 1984')).toEqual(['Read 1984', null, null, null])
  expect(w('party February 30')).toEqual(['Party February 30', null, null, null])
})

test('година наприкінці означає подію', () => {
  const now = { day, min: 12 * 60 }
  const e = (s: string) => { const t = parseThought(s, day, now)!; return [t.title, t.estimateMin, t.at && `${t.at.day} ${t.at.min / 60}`, t.on] }
  expect(e('лікар завтра о 14:00')).toEqual(['Лікар', null, '2026-12-25 14', null])
  expect(e('лікар о 14:30 у пʼятницю 40 хв')).toEqual(['Лікар', 40, '2026-12-25 14.5', null])
  expect(e('лікар на 14:00 завтра')).toEqual(['Лікар', null, '2026-12-25 14', null])
  expect(e('потяг 3 січня об 11')).toEqual(['Потяг', null, '2027-01-03 11', null])
  expect(e('зустріч завтра 14:00–15:30')).toEqual(['Зустріч', 90, '2026-12-25 14', null])
  expect(e('кава о 5')).toEqual(['Кава', null, '2026-12-24 17', null])
  expect(e('літак завтра о 5 ранку')).toEqual(['Літак', null, '2026-12-25 5', null])
  expect(e('вечеря о 7 вечора')).toEqual(['Вечеря', null, '2026-12-24 19', null])
  expect(e('dentist tomorrow at 2 pm')).toEqual(['Dentist', null, '2026-12-25 14', null])
  expect(e('dentist at 2:30pm on Friday')).toEqual(['Dentist', null, '2026-12-25 14.5', null])
  expect(e('call at 9')).toEqual(['Call', null, '2026-12-25 9', null]) // сьогодні девʼята вже минула
  expect(e('lunch 12 pm tomorrow')).toEqual(['Lunch', null, '2026-12-25 12', null])
  expect(e('поїзд опівночі 12 ночі')).toEqual(['Поїзд опівночі 12 ночі', null, null, null])
})
test('година, що не є подією, лишається в назві', () => {
  const e = (s: string) => { const t = parseThought(s, day, { day, min: 720 })!; return [t.title, t.due, t.at] }
  expect(e('здати до пʼятниці о 18:00')).toEqual(['Здати о 18:00', '2026-12-25', null])
  expect(e('відповісти до 14:00')).toEqual(['Відповісти до 14:00', null, null])
  expect(e('рахунок 3:2')).toEqual(['Рахунок 3:2', null, null])
  expect(e('матч 25:70')).toEqual(['Матч 25:70', null, null])
  expect(e('look at 1984')).toEqual(['Look at 1984', null, null])
  expect(e('14:00')).toEqual(['14:00', null, null])
})

test('дня ще немає: приблизний час, умова, колись', () => {
  const v = (s: string, on = day) => { const t = parseThought(s, on)!, x = t.vague; return [t.title, ...(x?.span ? [`${x.span.from} ${x.span.to}`] : []), ...(x?.after ? [x.after.what, ...(x.after.day ? [x.after.day] : [])] : []), ...(x?.someday ? ['колись'] : [])] }
  const cases: [string, ...string[]][] = [
    ['Навчитись пекти хліб колись', 'Навчитись пекти хліб', 'колись'],
    ['learn to bake someday', 'Learn to bake', 'колись'],
    ['Зʼїздити в Кременець у лютому', 'Зʼїздити в Кременець', '2027-02-01 2027-02-28'],
    ['Зʼїздити в Кременець десь у грудні', 'Зʼїздити в Кременець', '2026-12-01 2026-12-31'],
    ['Visit Kremenets in February', 'Visit Kremenets', '2027-02-01 2027-02-28'],
    ['Visit Kremenets sometime in May', 'Visit Kremenets', '2027-05-01 2027-05-31'],
    ['Карпати влітку', 'Карпати', '2027-06-01 2027-08-31'],
    ['Carpathians next summer', 'Carpathians', '2027-06-01 2027-08-31'],
    ['Ковзани взимку', 'Ковзани', '2026-12-01 2027-02-28'],
    ['Закупи наступного тижня', 'Закупи', '2026-12-28 2027-01-03'],
    ['Call the bank this week', 'Call the bank', '2026-12-21 2026-12-27'],
    ['Перевірити зір наступного місяця', 'Перевірити зір', '2027-01-01 2027-01-31'],
    ['Курси на початку березня', 'Курси', '2027-03-01 2027-03-10'],
    ['Курси в середині березня', 'Курси', '2027-03-11 2027-03-20'],
    ['Курси наприкінці лютого', 'Курси', '2027-02-21 2027-02-28'],
    ['Classes in late February', 'Classes', '2027-02-21 2027-02-28'],
    ['Classes at the beginning of March', 'Classes', '2027-03-01 2027-03-10'],
    ['Практика від 3 до 20 лютого', 'Практика', '2027-02-03 2027-02-20'],
    ['Internship between February 3 and 20', 'Internship', '2027-02-03 2027-02-20'],
    ['Поїздка з друзями після останнього екзамену', 'Поїздка з друзями', 'після останнього екзамену'],
    ['Trip with friends after the last exam', 'Trip with friends', 'after the last exam'],
    ['Новий ноутбук коли будуть гроші', 'Новий ноутбук', 'коли будуть гроші'],
    ['Book tickets once we agree on dates', 'Book tickets', 'once we agree on dates'],
    ['Карпати влітку після сесії', 'Карпати', '2027-06-01 2027-08-31', 'після сесії'],
    ['Поїздка після сесії 28 січня', 'Поїздка', 'після сесії', '2027-01-28'],
  ]
  for (const [text, ...want] of cases) expect([text, v(text)]).toEqual([text, want])
})
test('те, що лише схоже на приблизний час, лишається в назві', () => {
  for (const s of ['Подзвонити після обіду', 'Прогулянка після роботи', 'Зустріч після 18:00', 'Спитати коли буде екзамен', 'Ask when the exam is', 'Look after the kids', 'Gym after work', 'План наступного тижня', 'Plan for next week',
    'Квитки на літо', 'Звіт до наступного тижня', 'Колись', 'Після екзамену', 'Дізнатись, коли буде здача']) {
    const t = parseThought(s, day)!
    expect([s, t.title, t.vague]).toEqual([s, s, null])
  }
  // Точний день сильніший за приблизний час, а близька дата після «після» є днем справи, а не умови.
  expect(parseThought('Подзвонити після зустрічі завтра', day)).toMatchObject({ title: 'Подзвонити після зустрічі', on: '2026-12-25', vague: null })
  expect(parseThought('Здати звіт після консультації до 20 січня', day)).toMatchObject({ title: 'Здати звіт', due: '2027-01-20', vague: { after: { what: 'після консультації', day: null } } })
  expect(parseThought('Поїздка 3 год після екзамену', day)).toMatchObject({ title: 'Поїздка', estimateMin: 180, vague: { after: { what: 'після екзамену' } } })
})
