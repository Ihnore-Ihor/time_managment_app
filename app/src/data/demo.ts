/** Приклад: вигаданий світ, у якому вже щось відбувалося. Живе в пам'яті, справжніх даних не торкається. */
import {
  addDays, apply, emptyWorld, instantOf, newCard, newDirection, newGoal, today, weekday,
  type Card, type Change, type Day, type Now, type World, type WorkType,
} from '@app/rules'

type Extra = Partial<Card> & { returned?: number }

export function demoWorld(now: Now): World {
  let world: World = emptyWorld({ free: [360, 360, 360, 360, 360, 0, 0], outside: [0, 0, 0, 0, 0, 0, 0] })
  const day = today(world, now)
  // Приклад має показувати робочий день, навіть якщо сьогодні неділя.
  if (weekday(day) > 4) world = apply(world, [{ table: 'days', id: day, set: { free: 360 } }])
  const at = (d: Day, min: number) => instantOf(d, min, now.zone, 240)
  const ago = (n: number) => addDays(day, -n)
  const out: Change[] = []
  let n = 0
  const id = (p: string) => `demo${p}${++n}`

  const goal = (gid: string, title: string, doneWhen: string, dirs: string[], set: object = {}) => {
    out.push(newGoal({ ...now, at: at(ago(60), 600 + n) }, gid, title, { doneWhen, order: gid, ...set }))
    dirs.forEach((t, i) => out.push(newDirection(now, `${gid}_${i}`, gid, t, { order: `a${i}` })))
  }
  goal('g1', 'Диплом', 'захищено перед комісією', ['Тема', 'Огляд', 'Код', 'Дослід', 'Текст', 'Захист'])
  goal('g2', 'Власна гра', 'сторінка відкрита, друзі пройшли перший рівень', ['Рух', 'Рівні', 'Малюнок', 'Звук', 'Сторінка'])
  goal('g3', 'Англійська', 'розмовляю годину без словника', ['Слова', 'Слух', 'Розмови'])
  goal('g4', 'Опора', '', ['Тіло', 'Дім', 'Гроші'], { kind: 'base' })
  goal('h1', 'Права на авто', 'посвідчення в гаманці', ['Теорія', 'Водіння', 'Іспит'], { state: 'done' })
  goal('h2', 'Переїзд', 'ключі від старої квартири віддано', ['Пошук', 'Речі', 'Дім', 'Сусіди'], { state: 'done' })

  const card = (dir: string | null, title: string, estimateMin: number | null, type: WorkType | null, age: number, set: Extra = {}) => {
    const { returned, ...rest } = set
    const cid = id('c'), d = ago(age)
    out.push(newCard(world, { ...now, at: at(d, 620 + (n % 300)) }, cid, title, { directionId: dir, estimateMin, type, touchedDay: d, ...rest }))
    for (let i = 1; i <= (returned ?? 0); i++) {
      const pd = ago(i * 2)
      out.push({ table: 'placements', id: `${cid}@${pd}`, set: { cardId: cid, day: pd, at: at(pd, 540), forecastMin: 60, portionMin: null, over: false, offAt: at(pd, 1200), offWhy: 'night' } })
    }
    return cid
  }
  const done = (dir: string, title: string, est: number, actual: number, type: WorkType, age: number) =>
    card(dir, title, est, type, age, { state: 'done', doneAt: at(ago(age), 900 + (n % 120)), doneDay: ago(age), actualMin: actual, actualFrom: 'timer', shownMin: est })

  done('h1_0', 'Скласти теорію', 120, 150, 'scout', 70); done('h1_1', 'Десять виїздів', 240, 260, 'craft', 66); done('h1_2', 'Іспит у місті', 60, 60, 'talk', 62)
  done('h2_0', 'Переглянути сім квартир', 240, 300, 'scout', 95); done('h2_1', 'Спакувати книжки', 90, 120, 'routine', 92); done('h2_2', 'Повісити полиці', 60, 90, 'assembly', 90); done('h2_3', 'Познайомитись із сусідами', 15, 20, 'talk', 89)
  done('g1_0', 'Узгодити тему', 60, 60, 'talk', 34); done('g1_0', 'Записати питання роботи', 45, 60, 'craft', 33); done('g1_0', 'Знайти керівницю', 60, 45, 'talk', 31)
  done('g1_1', 'Зібрати двадцять статей', 120, 180, 'scout', 27); done('g1_1', 'Прочитати пʼять головних', 180, 240, 'scout', 21); done('g1_1', 'Огляд джерел', 60, 95, 'craft', 15)
  done('g1_2', 'Підняти базу', 60, 90, 'assembly', 12); done('g1_2', 'Полагодити вхід', 30, 55, 'repair', 8)
  done('g2_0', 'Стрибок', 120, 170, 'craft', 25); done('g2_0', 'Ривок', 90, 110, 'craft', 18); done('g2_0', 'Чіпляння за стіну', 120, 150, 'craft', 11); done('g2_1', 'Намалювати першу кімнату', 60, 90, 'craft', 6)
  done('g3_0', 'Перші сто слів', 60, 60, 'routine', 9); done('g1_4', 'Скласти план розділів', 45, 50, 'craft', 2)
  done('g4_0', 'Пробіжка', 30, 30, 'routine', 1)

  // Сьогодні на аркуші
  const plan = [
    card('g1_4', 'Написати вступ до розділу 2', 60, 'craft', 1, { firstStep: 'Відкрити план розділу й написати одне речення' }),
    card('g1_2', 'Полагодити імпорт таблиць', 30, 'repair', 2),
    card('g4_0', 'Зарядка', 15, 'routine', 0, { repeat: { everyDays: 1, from: 'done' }, due: day, timebox: true }),
    card('g2_3', 'Підібрати звук кроків', 30, 'craft', 3),
  ]
  // У воді
  card('g1_5', 'Зробити слайди захисту', 120, 'craft', 6, { due: addDays(day, 16) })
  card('g1_3', 'Перевірити дослід на нових даних', 60, 'scout', 5, { returned: 3 })
  card('g1_4', 'Вичитати перший розділ', 45, 'routine', 2)
  card('g1_3', 'Запросити пʼятьох на перевірку', 15, 'talk', 1)
  card('g1_2', 'Виділити правила в окремий модуль', 60, 'assembly', 4)
  card('g2_2', 'Анімація бігу', 90, 'craft', 5)
  card('g2_1', 'Другий рівень', 300, 'craft', 12)
  card('g2_4', 'Опис для сторінки', 30, 'craft', 18)
  card('g3_2', 'Домовитись про розмову з Кейт', 15, 'talk', 8)
  card('g3_1', 'Подкаст без субтитрів', 30, 'routine', 3)
  card('g4_1', 'Викликати майстра до крана', 15, 'talk', 16)
  card('g4_2', 'Звірити рахунки', 30, 'routine', 1)
  card(null, 'Подарунок мамі', null, null, 0)
  card(null, 'Квитки додому', null, null, 0)
  card(null, 'Розібрати фото з моря', 60, 'routine', 41)
  card(null, 'Навчитись пекти хліб', 120, 'scout', 55)
  card('g1_1', 'Відповідь від наукової керівниці', 15, 'talk', 3, { state: 'waiting', until: addDays(day, 2) })

  for (let i = 60; i >= 1; i--) out.push({ table: 'days', id: ago(i), set: { seen: true, closedAt: at(ago(i), 1140) } })
  out.push({ table: 'days', id: day, set: { seen: true } })
  plan.forEach((cid, i) => out.push({ table: 'placements', id: `${cid}@${day}`, set: { cardId: cid, day, at: at(day, 300) + i, forecastMin: 45, portionMin: null, over: false, offAt: null, offWhy: null } }))
  for (const c of out) if (c.table === 'placements' || c.table === 'days') (c.set as { id?: string }).id = c.id
  return apply(world, out)
}
