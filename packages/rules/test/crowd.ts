/**
 * Вигадана людина, яка записала чотири великі задуми до останнього кроку: 53 відкриті справи. Узятися зараз
 * можна за вісім, решта чекає на щось, має свій день або спить. Люди, задуми й дати вигадані.
 */
import {
  addDays, apply, emptyWorld, eventDay, instantOf, newCard, newDirection, newGoal, newWhen,
  type Card, type Change, type Day, type Goal, type Id,
} from '../src/index.ts'

export function crowd(day: Day = '2026-12-21', zone = 'Europe/Kyiv'): { changes: Change[]; ids: Record<string, Id> } {
  const now = { at: instantOf(day, 540, zone, 240) - 26 * 3600_000, zone }, out: Change[] = [], ids: Record<string, Id> = {}
  let n = 0
  const goal = (id: Id, title: string, set: Partial<Goal>, dirs: string[]) => {
    out.push(newGoal(now, id, title, { order: id, ...set }))
    dirs.forEach((d, i) => out.push(newDirection(now, `${id}${i}`, id, d, { order: `a0${i}` })))
  }
  const card = (key: string, dir: Id | null, title: string, set: Partial<Card> = {}) => { ids[key] = `x${String(++n).padStart(2, '0')}`; out.push(newCard(emptyWorld(), now, ids[key]!, title, { directionId: dir, ...set })) }
  const after = (key: string): Partial<Card> => ({ state: 'waiting', when: newWhen({ id: ids[key]!, ask: addDays(day, 14) }) })
  const around = (from: number, to: number): Partial<Card> => ({ state: 'sleeping', until: addDays(day, from), when: newWhen({ from: addDays(day, from), to: addDays(day, to), ask: addDays(day, from) }) })
  const prep = (wake: number, due: number): Partial<Card> => ({ state: 'sleeping', until: addDays(day, wake), due: addDays(day, due), pace: { min: 60, days: null }, energy: 'heavy' })
  const event = (at: number, min: number): Partial<Card> => ({ at: { day: addDays(day, at), min, roadMin: 30 } })

  goal('a', 'Сад на даху', { kind: 'base' }, ['Грядки', 'Полив', 'Теплиця', 'Лавка'])
  goal('b', 'Сезон гончарних ярмарків', { doneWhen: 'нова піч оплачена' }, ['Ярмарки', 'Сервіз', 'Вивіска', 'Гурток'])
  goal('c', 'Обʼїхати Балтику велосипедом', { doneWhen: 'колесо торкнулось моря в Ризі' }, ['Маршрут', 'Форма', 'Дорога'])
  goal('d', 'Відкрити пекарню на розі', { doneWhen: 'спечено перший хліб на продаж' }, ['Вітрина', 'Рецепти', 'Перші гості'])
  goal('e', 'Ходити під вітрилом', { state: 'asleep' }, ['Теорія', 'Човен'])

  // Сад: 16
  card('soil', 'a0', 'Зважити мішок землі'); card('load', 'a0', 'Порахувати, скільки витримає дах', after('soil')); card('beds', 'a0', 'Збити перші три ящики', after('load')); card('seeds', 'a0', 'Вибрати насіння для затінку', after('beds')); card('paths', 'a0', 'Розмітити стежку крейдою')
  card('valve', 'a1', 'Почути думку сантехніка про кран', { state: 'waiting', when: newWhen({ what: '', ask: addDays(day, 6) }) }); card('hose', 'a1', 'Протягнути шланг', after('valve')); card('timer', 'a1', 'Поставити таймер поливу', after('hose')); card('rain', 'a1', 'Перевірити бочку для дощу', { state: 'waiting', when: newWhen({ what: 'коли розтане сніг', ask: addDays(day, 20) }) })
  card('film', 'a2', 'Замовити плівку для теплиці'); card('frame', 'a2', 'Скласти каркас', after('film')); card('door', 'a2', 'Навісити дверцята', after('frame')); card('shelf', 'a2', 'Прикрутити полиці', after('door'))
  card('paint', 'a3', 'Випросити в сусіда залишки фарби', { energy: 'light' }); card('sketch', 'a3', 'Накреслити лавку', after('beds')); card('bench', 'a3', 'Збити лавку', after('sketch'))
  // Ярмарки: 18
  card('p1', 'b0', 'Ліпити потроху: горнята', prep(12, 18)); card('e1', 'b0', 'Ярмарок у Полтаві', event(19, 540))
  card('p2', 'b0', 'Ліпити потроху: свічники', prep(22, 25)); card('e2', 'b0', 'Ярмарок у Черкасах', event(26, 600))
  card('p3', 'b0', 'Ліпити потроху: миски', prep(29, 32)); card('e3', 'b0', 'Ярмарок у Вінниці', event(33, 660))
  card('p4', 'b0', 'Ліпити потроху: глечики', prep(39, 40)); card('e4', 'b0', 'Ярмарок у Луцьку', event(41, 600))
  card('scope', 'b1', 'Вирішити, скільки тарілок у сервізі', after('e4')); card('glaze', 'b1', 'Випробувати синю поливу', around(80, 95)); card('fire', 'b1', 'Випалити тарілки', around(96, 118)); card('pack', 'b1', 'Зробити коробки для сервізу', around(125, 140))
  card('wheel', 'b2', 'Покрутити круг пів години', { estimateMin: 25, energy: 'light', repeat: { everyDays: 1, from: 'done', times: 4 } }); card('font', 'b2', 'Намалювати літери вивіски', after('e4')); card('hang', 'b2', 'Повісити вивіску', around(150, 170))
  card('room', 'b3', 'Спитати в бібліотеці про кімнату', { energy: 'light', when: newWhen({ ask: addDays(day, 4) }) }); card('days', 'b3', 'Скласти розклад гуртка', after('room')); card('aprons', 'b3', 'Пошити фартухи для гуртка', after('room'))
  // Балтика: 7
  card('map', 'c0', 'Обрати бік затоки', around(60, 88)); card('legs', 'c1', 'Їздити потроху', { state: 'sleeping', until: addDays(day, 50), pace: { min: 40, days: null } }); card('swim', 'c1', 'Плавати потроху', { state: 'sleeping', until: addDays(day, 50), pace: { min: 30, days: null } })
  card('ferry', 'c2', 'Купити квиток на паром', around(110, 130)); card('bags', 'c2', 'Зашити велосумки', around(131, 150)); card('test', 'c2', 'Пробна ночівля в лісі', around(160, 175)); card('go', 'c2', 'Вирушити', around(200, 215))
  // Пекарня: 7
  card('photo', 'd0', 'Сфотографувати порожню вітрину', { energy: 'light' }); card('lamp', 'd0', 'Підібрати лампу у вікно', after('e4')); card('price', 'd0', 'Написати цінник крейдою', after('lamp'))
  card('rye', 'd1', 'Спекти житній за трьома рецептами', after('e4')); card('pick', 'd1', 'Обрати один житній', after('rye')); card('taste', 'd2', 'Покликати сусідів на пробу', after('pick')); card('name', 'd2', 'Придумати назву булці', after('pick'))
  // Вітрило спить: 4
  card('n1', 'e0', 'Вивчити десять вузлів', around(400, 440)); card('n2', 'e0', 'Прочитати про вітри', around(400, 440)); card('n3', 'e1', 'Знайти клуб на водосховищі', around(450, 480)); card('n4', 'e1', 'Перший вихід на воду', around(500, 520))
  // Без цілі: 1
  card('key', null, 'Полагодити дзвінок на дверях', { estimateMin: 15 })

  const world = apply(emptyWorld(), out)
  for (const c of Object.values(world.cards)) if (c.at) { const d = eventDay(world, c.at); out.push({ table: 'placements', id: `${c.id}@${d}`, set: { id: `${c.id}@${d}`, cardId: c.id, day: d, at: now.at, forecastMin: 45, portionMin: null, over: false, offAt: null, offWhy: null } }) }
  return { changes: out, ids }
}
