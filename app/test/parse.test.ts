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
  expect(e('поїзд 12 ночі')).toEqual(['Поїзд 12 ночі', null, null, null]) // чия це ніч, з рядка не видно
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

test('ритм: дні тижня, рази на тиждень, число місяця, проміжок', () => {
  const r = (s: string) => { const t = parseThought(s, day)!; return [t.title, t.repeat && { ...t.repeat, everyDays: undefined, from: undefined }, t.repeat?.everyDays ?? null, t.estimateMin, t.due] }
  const plain = { everyDays: undefined, from: undefined }, cases: [string, string, object | null, number | null, number | null, string | null][] = [
    ['Винести сміття щовівторка й щочетверга', 'Винести сміття', { days: [1, 3] }, 4, null, null],
    ['Танці щовівторка, щочетверга і щосуботи 1 год', 'Танці', { days: [1, 3, 5] }, 2, 60, null],
    ['Басейн по середах', 'Басейн', { days: [2] }, 7, null, null],
    ['Басейн по понеділках і пʼятницях 45 хв', 'Басейн', { days: [0, 4] }, 4, 45, null],
    ['Прибирання кожної суботи', 'Прибирання', { days: [5] }, 7, null, null],
    ['Trash every Tuesday and Thursday', 'Trash', { days: [1, 3] }, 4, null, null],
    ['Dance on Tuesdays and Saturdays 1 h', 'Dance', { days: [1, 5] }, 4, 60, null],
    ['Vitamins on weekdays', 'Vitamins', { days: [0, 1, 2, 3, 4] }, 1, null, null],
    ['Вітаміни щобудня', 'Вітаміни', { days: [0, 1, 2, 3, 4] }, 1, null, null],
    ['Біг тричі на тиждень 30 хв', 'Біг', { times: 3 }, 2, 30, null],
    ['Біг 30 хв 4 рази на тиждень', 'Біг', { times: 4 }, 2, 30, null],
    ['Run three times a week', 'Run', { times: 3 }, 2, null, null],
    ['Run 2x a week', 'Run', { times: 2 }, 4, null, null],
    ['Call grandma once a week', 'Call grandma', { times: 1 }, 7, null, null],
    ['Зарядка 15 хв щодня', 'Зарядка', {}, 1, 15, null],
    ['Полити вазони раз на 3 дні', 'Полити вазони', {}, 3, null, null],
    ['Водити фільтр кожні два тижні', 'Водити фільтр', {}, 14, null, null],
    ['Change filter every 6 weeks', 'Change filter', {}, 42, null, null],
    ['Оренда щомісяця 1 числа', 'Оренда', { date: 1 }, 30, null, null],
    ['Оренда кожного 5 числа', 'Оренда', { date: 5 }, 30, null, null],
    ['Rent every month on the 1st', 'Rent', { date: 1 }, 30, null, null],
    ['Оренда 1 січня щомісяця', 'Оренда', { date: 1 }, 30, null, '2027-01-01'],
    ['День народження мами 7 січня щороку', 'День народження мами', { date: 7, month: 0 }, 365, null, '2027-01-07'],
  ]
  for (const [s, title, rep, every, min, due] of cases) expect([s, r(s)]).toEqual([s, [title, { ...plain, ...rep }, every, min, due]])
  for (const s of ['Меню на щодня', 'Plan for every day', 'Кіно субота', 'Книга про вівторок', 'Розклад на щотижня']) expect(parseThought(s, day)).toMatchObject({ title: s, repeat: null })
  expect(parseThought('Англійська щовівторка й щочетверга о 18:00 1 год', day)).toMatchObject({ title: 'Англійська', estimateMin: 60, repeat: { days: [1, 3] }, at: { min: 18 * 60 } })
})
test('потроху: скільки на день і до якого дня', () => {
  const s = (x: string) => { const t = parseThought(x, day)!; return [t.title, t.pace, t.estimateMin, t.due, t.on, t.repeat] }
  expect(s('Підготовка до тесту по годині на день до 5 січня')).toEqual(['Підготовка до тесту', { min: 60, days: null }, null, '2027-01-05', null, null])
  expect(s('Підготовка до тесту 10 год до 5 січня потроху')).toEqual(['Підготовка до тесту', { min: null, days: null }, 600, '2027-01-05', null, null])
  expect(s('Підготовка до тесту 5 січня потроху')).toEqual(['Підготовка до тесту', { min: null, days: null }, null, '2027-01-05', null, null])
  expect(s('Читати по 30 хв щодня')).toEqual(['Читати', { min: 30, days: null }, null, null, null, null])
  expect(s('Читати щодня по 30 хв')).toEqual(['Читати', { min: 30, days: null }, null, null, null, null])
  expect(s('Скрипка по 40 хв щовівторка й щочетверга')).toEqual(['Скрипка', { min: 40, days: [1, 3] }, null, null, null, null])
  expect(s('Курсова потроху по середах і пʼятницях')).toEqual(['Курсова', { min: null, days: [2, 4] }, null, null, null, null])
  expect(s('Біг по 30 хв тричі на тиждень')).toMatchObject(['Біг', null, 30, null, null, { times: 3 }])
  expect(s('Study for the test an hour a day by January 5')).toEqual(['Study for the test', { min: 60, days: null }, null, '2027-01-05', null, null])
  expect(s('Read 30 min a day')).toEqual(['Read', { min: 30, days: null }, null, null, null, null])
  expect(s('Thesis little by little')).toEqual(['Thesis', { min: null, days: null }, null, null, null, null])
  expect(parseThought('Купити ліки на день', day)).toMatchObject({ title: 'Купити ліки на день', pace: null })
})
test('кілька днів поспіль: поїздка є подією, а «десь тоді» ні', () => {
  const s = (x: string) => { const t = parseThought(x, day)!; return [t.title, t.at && [t.at.day, t.at.to, t.at.noHour ? null : t.at.min, !!t.at.along], t.vague?.span ? [t.vague.span.from, t.vague.span.to] : null] }
  expect(s('Карпати з 3 до 7 січня')).toEqual(['Карпати', ['2027-01-03', '2027-01-07', null, false], null])
  expect(s('Конференція 3–5 лютого о 10:00')).toEqual(['Конференція', ['2027-02-03', '2027-02-05', 600, false], null])
  expect(s('Поїздка 28 грудня – 3 січня')).toEqual(['Поїздка', ['2026-12-28', '2027-01-03', null, false], null])
  expect(s('Відпустка з 28 грудня до 3 січня')).toEqual(['Відпустка', ['2026-12-28', '2027-01-03', null, false], null])
  expect(s('Гості з 3 до 5 січня')).toEqual(['Гості', ['2027-01-03', '2027-01-05', null, true], null])
  expect(s('Відрядження з понеділка до середи')).toEqual(['Відрядження', ['2026-12-28', '2026-12-30', null, false], null])
  expect(s('Trip to Lviv January 3-7')).toEqual(['Trip to Lviv', ['2027-01-03', '2027-01-07', null, false], null])
  expect(s('Vacation from Dec 28 to Jan 3')).toEqual(['Vacation', ['2026-12-28', '2027-01-03', null, false], null])
  expect(s('Здати книжки з 3 до 7 січня')).toEqual(['Здати книжки', null, ['2027-01-03', '2027-01-07']])
  expect(s('Карпати десь з 3 до 7 січня')).toEqual(['Карпати', null, ['2027-01-03', '2027-01-07']])
})

test('оцінка проміжком: «1–3 год», «годину-дві», "an hour or two"', () => {
  const r = (s: string) => { const t = parseThought(s, day)!; return [t.title, t.rough && `${t.rough.from}-${t.rough.to}`, t.estimateMin] }
  expect(r('Звіт 1–3 год')).toEqual(['Звіт', '60-180', 105])
  expect(r('Звіт 1 - 3 год')).toEqual(['Звіт', '60-180', 105])
  expect(r('Звіт десь 1-3 години')).toEqual(['Звіт', '60-180', 105])
  expect(r('Звіт від 1 до 3 годин')).toEqual(['Звіт', '60-180', 105])
  expect(r('Прибрати 30-60 хв')).toEqual(['Прибрати', '30-60', 40])
  expect(r('Прибрати 30 хв – 1 год')).toEqual(['Прибрати', '30-60', 40])
  expect(r('Прибрати 1 год 30 хв - 2 год')).toEqual(['Прибрати', '90-120', 105])
  expect(r('Есе годину-дві')).toEqual(['Есе', '60-120', 90])
  expect(r('Есе дві-три години')).toEqual(['Есе', '120-180', 150])
  expect(r('Есе 2 або 3 год')).toEqual(['Есе', '120-180', 150])
  expect(r('Есе 1–1,5 год')).toEqual(['Есе', '60-90', 75])
  expect(r('Essay an hour or two')).toEqual(['Essay', '60-120', 90])
  expect(r('Essay 1 to 3 hours')).toEqual(['Essay', '60-180', 105])
  expect(r('Essay between 1 and 3 hours')).toEqual(['Essay', '60-180', 105])
  expect(r('Essay 20-40 min')).toEqual(['Essay', '20-40', 30])
  expect(parseThought('Звіт 2–4 год до пʼятниці', day)).toMatchObject({ title: 'Звіт', rough: { from: 120, to: 240 }, due: '2026-12-25' })
  expect(parseThought('Звіт завтра 1–2 год', day)).toMatchObject({ title: 'Звіт', rough: { from: 60, to: 120 }, on: '2026-12-25' })
})
test('«десь 2 год» є звичайною оцінкою, а не частиною назви', () => {
  expect(p('Звіт десь 2 год')).toEqual(['Звіт', 120, null])
  expect(p('Звіт приблизно годину')).toEqual(['Звіт', 60, null])
  expect(p('Report about 2 hours')).toEqual(['Report', 120, null])
  expect(p('Звіт - 2 год')).toEqual(['Звіт', 120, null])
  expect(p('Курсова чотири години')).toEqual(['Курсова', 240, null])
  expect(parseThought('Звіт десь 2 год', day)!.rough).toBeNull()
})
test('числа, що не є проміжком часу, лишаються в назві', () => {
  const r = (s: string) => { const t = parseThought(s, day)!; return [t.title, t.rough, t.estimateMin] }
  expect(r('Прочитати розділи 3–5')).toEqual(['Прочитати розділи 3–5', null, null])
  expect(r('Прочитати розділи 3-5 2 год')).toEqual(['Прочитати розділи 3-5', null, 120])
  expect(r('Розділ 3 - 5 год')).toEqual(['Розділ 3', null, 300])
  expect(r('Лекція 14–16 год')).toEqual(['Лекція 14–16 год', null, null])
  expect(r('Рахунок 3–2')).toEqual(['Рахунок 3–2', null, null])
  expect(r('Хліб і молоко 15 хв')).toEqual(['Хліб і молоко', null, 15])
  expect(r('Bread and milk 15 min')).toEqual(['Bread and milk', null, 15])
  expect(parseThought('Лікар завтра 14:00–15:30', day)).toMatchObject({ title: 'Лікар', rough: null, estimateMin: 90 })
  expect(parseThought('Гітара по 30 хв щовівторка', day)).toMatchObject({ rough: null, estimateMin: null, pace: { min: 30 } })
})

test('день поруч із годиною справді той, що названо', () => {
  // 2026-12-24 четвер, полудень
  const e = (s: string) => { const t = parseThought(s, day, { day, min: 720 })!; return [t.title, t.at ? `${t.at.day} ${t.at.min / 60}` : t.on ?? t.due] }
  for (const [s, title, when] of [
    ['Концерт 2 січня в 19:00', 'Концерт', '2027-01-02 19'], ['Концерт у 19:00', 'Концерт', '2026-12-24 19'], ['Нарада завтра в 9 ранку', 'Нарада', '2026-12-25 9'],
    ['Нарада наступного понеділка о 10', 'Нарада', '2026-12-28 10'], ['Нарада у наступну пʼятницю', 'Нарада', '2027-01-01'], ['Нарада у цю суботу', 'Нарада', '2026-12-26'], ['Здати звіт до наступної середи', 'Здати звіт', '2026-12-30'],
    ['Стоматолог 5.01 о 10', 'Стоматолог', '2027-01-05 10'], ['Стоматолог 05.01.2027', 'Стоматолог', '2027-01-05'], ['Звіт до 05.01', 'Звіт', '2027-01-05'],
    ['Нарада через тиждень', 'Нарада', '2026-12-31'], ['Нарада через 3 дні', 'Нарада', '2026-12-27'], ['Call mom in 2 weeks', 'Call mom', '2027-01-07'],
    ['Dinner tonight at 7', 'Dinner', '2026-12-24 19'], ['Party at 8 tonight', 'Party', '2026-12-24 20'], ['Movie tonight at 9 pm', 'Movie', '2026-12-24 21'],
    ['Meeting next Monday at 10am', 'Meeting', '2026-12-28 10'], ['Meeting Monday at 3pm', 'Meeting', '2026-12-28 15'],
  ] as const) expect(e(s), s).toEqual([title, when])
})
test('незрозумілий день не стає сьогоднішнім чи завтрашнім', () => {
  for (const s of ['Dentist 1/5 at 10', 'Plan for Monday at 10', 'Стоматолог 31.02 о 10', 'Перевірити пошту в 9 ранку і в 6 вечора', 'Оновити застосунок до 2.10', 'Квитки на наступну суботу'])
    expect(parseThought(s, day), s).toMatchObject({ title: s, at: null, on: null, due: null })
})
test('«через тиждень» є днем, а ритм лишається ритмом; «за годину» не лишає хвоста', () => {
  expect(parseThought('Нарада через тиждень', day)!.repeat).toBeNull()
  expect(parseThought('Полити через день', day)!.repeat).toMatchObject({ everyDays: 2 })
  expect(parseThought('Полити раз на два тижні', day)!.repeat).toMatchObject({ everyDays: 14 })
  expect(parseThought('Прибрати стіл за 20 хв', day)).toMatchObject({ title: 'Прибрати стіл', estimateMin: 20 })
})
test('глибока ніч, людина ще не лягала: день триває, а година читається за годинником на стіні', () => {
  // Четвер іще не скінчився, хоч надворі вже пʼятниця. «Завтра» це той самий день, що настане після сну.
  for (const min of [60, 330]) {
    const at = (s: string) => { const t = parseThought(s, day, { day: '2026-12-25', min })!; return t.at ? `${t.at.day} ${t.at.min / 60}` : t.on }
    expect(at('Лікар о 9')).toBe('2026-12-25 9')
    expect(at('Лікар завтра о 9')).toBe('2026-12-25 9')
    expect(at('Лікар о 14:00')).toBe('2026-12-25 14')
    expect(at('Лікар через 2 години')).toBe(`2026-12-25 ${(min + 120) / 60}`)
    expect(at('Полити квіти сьогодні')).toBe(day)
    expect(at('Полити квіти завтра')).toBe('2026-12-25')
  }
})
