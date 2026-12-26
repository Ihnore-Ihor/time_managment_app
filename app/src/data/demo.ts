/** Приклад: вигаданий світ мовою програми, у якому вже щось відбувалося. Живе в пам'яті, справжніх даних не торкається. */
import {
  addDays, apply, emptyWorld, instantOf, monthSpan, newWhen, newCard, newDirection, newGoal, today, weekday,
  type Card, type Change, type Day, type Now, type World, type WorkType,
} from '@app/rules'
import { t } from '@app/lang'

type Extra = Partial<Card> & { returned?: number }

export function demoWorld(now: Now): World {
  let world: World = emptyWorld({ free: [360, 360, 360, 360, 360, 0, 0], outside: [0, 0, 0, 0, 0, 0, 0] })
  const day = today(world, now)
  // Приклад має показувати робочий день, навіть якщо сьогодні неділя.
  if (weekday(day) > 4) world = apply(world, [{ table: 'days', id: day, set: { free: 360 } }])
  const later = monthSpan(day, 2)
  const at = (d: Day, min: number) => instantOf(d, min, now.zone, 240)
  const ago = (n: number) => addDays(day, -n)
  const out: Change[] = []
  let n = 0
  const id = (p: string) => `demo${p}${++n}`

  const goal = (gid: string, title: string, doneWhen: string, dirs: string[], set: object = {}) => {
    out.push(newGoal({ ...now, at: at(ago(60), 600 + n) }, gid, title, { doneWhen, order: gid, ...set }))
    dirs.forEach((name, i) => out.push(newDirection(now, `${gid}_${i}`, gid, name, { order: `a${i}` })))
  }
  goal('g1', t('Диплом', 'Thesis'), t('захищено перед комісією', 'defended before the committee'), [t('Тема', 'Topic'), t('Огляд', 'Review'), t('Код', 'Code'), t('Дослід', 'Experiment'), t('Текст', 'Text'), t('Захист', 'Defense')])
  goal('g2', t('Власна гра', 'My own game'), t('сторінка відкрита, друзі пройшли перший рівень', 'the page is up and friends have beaten level one'), [t('Рух', 'Movement'), t('Рівні', 'Levels'), t('Малюнок', 'Art'), t('Звук', 'Sound'), t('Сторінка', 'Page')])
  goal('g3', t('Англійська', 'Ukrainian'), t('розмовляю годину без словника', 'I can talk for an hour without a dictionary'), [t('Слова', 'Words'), t('Слух', 'Listening'), t('Розмови', 'Conversations')])
  goal('g4', t('Опора', 'Mainstay'), '', [t('Тіло', 'Body'), t('Дім', 'Home'), t('Гроші', 'Money')], { kind: 'base' })
  goal('h1', t('Права на авто', 'Driving license'), t('посвідчення в гаманці', 'the license is in my wallet'), [t('Теорія', 'Theory'), t('Водіння', 'Driving'), t('Іспит', 'Exam')], { state: 'done' })
  goal('h2', t('Переїзд', 'Moving out'), t('ключі від старої квартири віддано', 'the keys to the old apartment are handed over'), [t('Пошук', 'Search'), t('Речі', 'Belongings'), t('Дім', 'Home'), t('Сусіди', 'Neighbors')], { state: 'done' })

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

  done('h1_0', t('Скласти теорію', 'Pass the theory test'), 120, 150, 'scout', 70); done('h1_1', t('Десять виїздів', 'Ten driving lessons'), 240, 260, 'craft', 66); done('h1_2', t('Іспит у місті', 'City driving exam'), 60, 60, 'talk', 62)
  done('h2_0', t('Переглянути сім квартир', 'View seven apartments'), 240, 300, 'scout', 95); done('h2_1', t('Спакувати книжки', 'Pack the books'), 90, 120, 'routine', 92); done('h2_2', t('Повісити полиці', 'Put up the shelves'), 60, 90, 'assembly', 90); done('h2_3', t('Познайомитись із сусідами', 'Meet the neighbors'), 15, 20, 'talk', 89)
  done('g1_0', t('Узгодити тему', 'Agree on the topic'), 60, 60, 'talk', 34); done('g1_0', t('Записати питання роботи', 'Write down the research question'), 45, 60, 'craft', 33); done('g1_0', t('Знайти керівницю', 'Find a supervisor'), 60, 45, 'talk', 31)
  done('g1_1', t('Зібрати двадцять статей', 'Gather twenty papers'), 120, 180, 'scout', 27); done('g1_1', t('Прочитати пʼять головних', 'Read the five key ones'), 180, 240, 'scout', 21); done('g1_1', t('Огляд джерел', 'Literature review'), 60, 95, 'craft', 15)
  done('g1_2', t('Підняти базу', 'Set up the database'), 60, 90, 'assembly', 12); done('g1_2', t('Полагодити вхід', 'Fix the login'), 30, 55, 'repair', 8)
  done('g2_0', t('Стрибок', 'Jump'), 120, 170, 'craft', 25); done('g2_0', t('Ривок', 'Dash'), 90, 110, 'craft', 18); done('g2_0', t('Чіпляння за стіну', 'Wall grab'), 120, 150, 'craft', 11); done('g2_1', t('Намалювати першу кімнату', 'Draw the first room'), 60, 90, 'craft', 6)
  done('g3_0', t('Перші сто слів', 'First hundred words'), 60, 60, 'routine', 9); done('g1_4', t('Скласти план розділів', 'Outline the chapters'), 45, 50, 'craft', 2)
  done('g4_0', t('Пробіжка', 'Go for a run'), 30, 30, 'routine', 1)

  // Сьогодні на аркуші
  const plan = [
    card('g1_4', t('Написати вступ до розділу 2', 'Write the intro to chapter 2'), 60, 'craft', 1, { firstStep: t('Відкрити план розділу й написати одне речення', 'Open the outline and write one sentence') }),
    card('g1_2', t('Полагодити імпорт таблиць', 'Fix the table import'), 30, 'repair', 2),
    card('g4_0', t('Зарядка', 'Morning stretch'), 15, 'routine', 0, { repeat: { everyDays: 1, from: 'done' }, due: day, timebox: true }),
    card('g2_3', t('Підібрати звук кроків', 'Pick a footstep sound'), 30, 'craft', 3),
  ]
  // У воді
  card('g1_5', t('Зробити слайди захисту', 'Make the defense slides'), 120, 'craft', 6, { due: addDays(day, 16) })
  card('g1_3', t('Перевірити дослід на нових даних', 'Run the experiment on new data'), 60, 'scout', 5, { returned: 3 })
  card('g1_4', t('Вичитати перший розділ', 'Proofread chapter 1'), 45, 'routine', 2)
  card('g1_3', t('Запросити пʼятьох на перевірку', 'Invite five people to test'), 15, 'talk', 1)
  card('g1_2', t('Виділити правила в окремий модуль', 'Move the rules into their own module'), 60, 'assembly', 4)
  card('g2_2', t('Анімація бігу', 'Running animation'), 90, 'craft', 5)
  card('g2_1', t('Другий рівень', 'Level two'), 300, 'craft', 12)
  card('g2_4', t('Опис для сторінки', 'Page description'), 30, 'craft', 18)
  card('g3_1', t('Підготовка до мовного тесту', 'Study for the language test'), 480, 'scout', 4, { due: addDays(day, 9), pace: { min: null, days: null }, firstStep: t('Відкрити пробний тест і зробити одне завдання', 'Open a practice test and do one task') })
  card('g4_0', t('Басейн', 'Swimming'), 60, 'routine', 2, { repeat: { everyDays: 2, from: 'done', times: 3 } })
  card('g3_2', t('Домовитись про розмову з Кейт', 'Set up a chat with Olena'), 15, 'talk', 8)
  card('g3_1', t('Подкаст без субтитрів', 'A podcast with no transcript'), 30, 'routine', 3)
  card('g4_1', t('Викликати майстра до крана', 'Call a plumber'), 15, 'talk', 16)
  card('g4_2', t('Звірити рахунки', 'Check the bills'), 30, 'routine', 1)
  card(null, t('Подарунок мамі', 'A present for mom'), null, null, 0)
  card(null, t('Квитки додому', 'Tickets home'), null, null, 0)
  const dentist = card('g4_0', t('Стоматолог', 'Dentist'), 60, 'talk', 4, { at: { day: addDays(day, 3), min: 14 * 60, roadMin: 30 } })
  card(null, t('Розібрати фото з моря', 'Sort the seaside photos'), 60, 'routine', 41)
  card(null, t('Навчитись пекти хліб', 'Learn to bake bread'), 120, 'scout', 55)
  // Дня ще немає, і це нормально
  const exam = card(null, t('Останній екзамен', 'The last exam'), 60, 'craft', 3)
  card(null, t('Поїздка з друзями за кордон', 'A trip abroad with friends'), null, null, 3, { state: 'waiting', when: newWhen({ id: exam, ask: addDays(day, 4) }) })
  card(null, t('Зʼїздити в Кременець', 'Visit Kremenets'), null, null, 9, { state: 'sleeping', until: later.from, when: newWhen({ ...later, ask: later.from }) })
  card(null, t('Записатися до лікаря', 'Book a doctor'), null, 'talk', 4, { when: newWhen({ ask: addDays(day, 2) }) })
  card(null, t('Навчитись грати на укулеле', 'Learn to play the ukulele'), null, null, 30, { state: 'sleeping' })
  card('g1_1', t('Відповідь від наукової керівниці', 'A reply from my supervisor'), 15, 'talk', 3, { state: 'waiting', until: addDays(day, 2) })

  for (let i = 60; i >= 1; i--) out.push({ table: 'days', id: ago(i), set: { seen: true, closedAt: at(ago(i), 1140) } })
  out.push({ table: 'days', id: day, set: { seen: true } })
  plan.forEach((cid, i) => out.push({ table: 'placements', id: `${cid}@${day}`, set: { cardId: cid, day, at: at(day, 300) + i, forecastMin: 45, portionMin: null, over: false, offAt: null, offWhy: null } }))
  out.push({ table: 'placements', id: `${dentist}@${addDays(day, 3)}`, set: { cardId: dentist, day: addDays(day, 3), at: at(addDays(day, 3), 840), forecastMin: 60, portionMin: null, over: false, offAt: null, offWhy: null } })
  for (const c of out) if (c.table === 'placements' || c.table === 'days') (c.set as { id?: string }).id = c.id
  return apply(world, out)
}
