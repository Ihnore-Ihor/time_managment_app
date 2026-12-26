// Спільні дані й спрощені правила для всіх макетів. Це макет, а не рушій програми:
// справжні правила живуть у packages/rules. Тут рівно стільки, щоб концепції порівнювались чесно,
// на тих самих справах і з тією самою межею дня.

export const fmt = (m) => {
  m = Math.round(m / 5) * 5
  const h = Math.floor(m / 60), r = m % 60
  return h && r ? `${h} год ${r} хв` : h ? `${h} год` : `${r} хв`
}
export const plural = (n, one, few, many) => {
  const a = n % 10, b = n % 100
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many
}
const round15 = (m) => Math.max(15, Math.round(m / 15) * 15)

export const TYPES = {
  routine: { name: 'Рутина', k: 1.2 }, build: { name: 'Збирання', k: 1.6 }, scout: { name: 'Розвідка', k: 1.5 },
  fix: { name: 'Лагодження', k: 1.7 }, make: { name: 'Творення', k: 1.5 }, talk: { name: 'Розмова', k: 1.1 }, any: { name: 'Не знаю', k: 1.4 },
}

// ціль → напрямок → справа. state: idea (думка), plan (на сьогодні), done (зроблено)
export function seed() {
  let id = 0
  const t = (goal, part, title, est, type, o = {}) => ({ id: `t${++id}`, goal, part, title, est, type, state: 'idea', age: 3, back: 0, ...o })
  const D = (g, p, title, est) => t(g, p, title, est, 'any', { state: 'done', actual: est })
  const goals = [
    { id: 'dyplom', name: 'Диплом', done: 'захищено перед комісією', parts: ['Тема', 'Огляд', 'Код', 'Дослід', 'Текст', 'Захист'], slip: 0 },
    { id: 'hra', name: 'Власна гра', done: 'сторінка відкрита, друзі пройшли перший рівень', parts: ['Рух', 'Рівні', 'Малюнок', 'Звук', 'Сторінка'], slip: 1 },
    { id: 'mova', name: 'Англійська', done: 'розмовляю годину без словника', parts: ['Слова', 'Слух', 'Розмови'], slip: 2 },
  ]
  const base = { id: 'baza', name: 'Опора', parts: ['Тіло', 'Дім', 'Гроші'] }
  const harbour = [
    { id: 'ruh', name: 'Права на авто', parts: 4, ended: 'жовтень 2026' },
    { id: 'pereizd', name: 'Переїзд', parts: 5, ended: 'серпень 2026' },
  ]
  const tasks = [
    D('dyplom', 0, 'Узгодити тему', 60), D('dyplom', 0, 'Записати питання роботи', 45), D('dyplom', 0, 'Знайти керівницю', 60),
    D('dyplom', 1, 'Зібрати двадцять статей', 120), D('dyplom', 1, 'Прочитати п’ять головних', 180), D('dyplom', 1, 'Скласти таблицю підходів', 90),
    D('dyplom', 2, 'Підняти базу', 60), D('dyplom', 2, 'Зробити вхід', 90),
    D('hra', 0, 'Стрибок', 120), D('hra', 0, 'Ривок', 90), D('hra', 0, 'Чіпляння за стіну', 120), D('hra', 1, 'Намалювати першу кімнату', 60),
    D('mova', 0, 'Перші сто слів', 60),
    // сьогодні
    t('dyplom', 4, 'Написати вступ до розділу 2', 60, 'make', { state: 'plan', step: 'Відкрити план розділу й написати одне речення', like: ['Огляд джерел', 60, 95] }),
    t('dyplom', 2, 'Полагодити імпорт таблиць', 30, 'fix', { state: 'plan', like: ['Полагодити вхід', 30, 55] }),
    t('baza', 0, 'Зарядка', 15, 'routine', { state: 'plan', routine: true }),
    t('hra', 3, 'Підібрати звук кроків', 30, 'make', { state: 'plan' }),
    // решта
    t('dyplom', 5, 'Зробити слайди захисту', 120, 'make', { age: 6 }),
    t('dyplom', 3, 'Перевірити дослід на нових даних', 60, 'scout', { age: 9, back: 3 }),
    t('dyplom', 4, 'Вичитати перший розділ', 45, 'routine', { age: 2 }),
    t('dyplom', 3, 'Запросити п’ятьох на перевірку', 15, 'talk', { age: 1 }),
    t('dyplom', 2, 'Виділити правила в окремий модуль', 60, 'build', { age: 4 }),
    t('hra', 2, 'Анімація бігу', 90, 'make', { age: 5 }),
    t('hra', 1, 'Другий рівень', 240, 'make', { age: 12 }),
    t('hra', 4, 'Опис для сторінки', 30, 'make', { age: 18 }),
    t('mova', 2, 'Домовитись про розмову з Кейт', 15, 'talk', { age: 8 }),
    t('mova', 1, 'Подкаст без субтитрів', 30, 'routine', { age: 3 }),
    t('baza', 1, 'Викликати майстра до крана', 15, 'talk', { age: 16 }),
    t('baza', 2, 'Звірити рахунки', 30, 'routine', { age: 1 }),
    t(null, null, 'Подарунок мамі', 30, 'any', { age: 2 }),
    t(null, null, 'Розібрати фото з моря', 60, 'routine', { age: 41 }),
    t(null, null, 'Навчитись пекти хліб', 120, 'scout', { age: 55 }),
  ]
  return { date: 'Середа, 24 грудня', cap: 240, goals, base, harbour, tasks, evening: false, tired: false }
}

export function createStore(state = seed()) {
  const subs = new Set()
  let n = 900
  const s = {
    get state() { return state },
    set(patch) { state = { ...state, ...patch }; s.emit({ type: 'set' }) },
    reset(next = seed()) { state = next; s.emit({ type: 'reset' }) },
    on(f) { subs.add(f); return () => subs.delete(f) },
    emit(e = {}) { subs.forEach((f) => f(e)) },
    task: (id) => state.tasks.find((t) => t.id === id),
    goal: (id) => state.goals.find((g) => g.id === id) ?? (id === 'baza' ? state.base : null),
    where(t) { const g = s.goal(t.goal); return g ? `${g.name}: ${g.parts[t.part]}` : 'Вільна справа' },
    // прогноз = оцінка × поправка, округлено до чверті години
    forecast: (t) => t.actual && t.state === 'done' ? t.actual : round15(t.est * (t.est <= 15 ? 1 : TYPES[t.type].k)),
    today: () => state.tasks.filter((t) => t.today || t.state === 'plan'),
    load: () => s.today().reduce((a, t) => a + s.forecast(t), 0),
    left: () => state.cap - s.load(),
    fits(t) { const l = s.load() + s.forecast(t); return { over: Math.max(0, l - state.cap), hard: l > state.cap * 1.25, load: l } },
    // 4 стадії дня: спокійно, повно, понад межу, стеля
    stage() { const r = s.load() / state.cap; return r > 1 ? 'over' : r >= 0.85 ? 'full' : r > 0 ? 'calm' : 'empty' },
    swapFor(over) { // що зняти, щоб звільнити саме стільки
      return s.today().filter((t) => t.state !== 'done' && !t.routine && s.forecast(t) >= over).sort((a, b) => s.forecast(a) - s.forecast(b)).slice(0, 2)
    },
    add(title) { const t = { id: `n${++n}`, goal: null, part: null, title, est: 30, type: 'any', state: 'idea', age: 0, back: 0, fresh: true }; state.tasks.unshift(t); s.emit({ type: 'add', id: t.id }); return t },
    plan(id, at) {
      const t = s.task(id); t.state = 'plan'
      state.tasks = state.tasks.filter((x) => x !== t)
      const td = state.tasks.filter((x) => x.today || x.state === 'plan')
      const before = at != null && at < td.length ? td[at] : null
      if (before) state.tasks.splice(state.tasks.indexOf(before), 0, t); else state.tasks.push(t)
      s.emit({ type: 'plan', id })
    },
    unplan(id, count = true) { const t = s.task(id); t.state = 'idea'; if (count) t.back++; s.emit({ type: 'unplan', id }) },
    close(id, actual) { const t = s.task(id); t.today = true; t.actual = actual ?? s.forecast(t); t.state = 'done'; s.emit({ type: 'close', id }) },
    cut(id, names) {
      const t = s.task(id), i = state.tasks.indexOf(t), each = Math.max(15, round15(t.est / names.length))
      const parts = names.map((title, k) => ({ ...t, id: `n${++n}`, title, est: each, back: 0, age: 0, stack: t.title, state: k === 0 ? t.state : 'idea', like: undefined, step: undefined }))
      state.tasks.splice(i, 1, ...parts); s.emit({ type: 'cut', id, parts: parts.map((p) => p.id) })
      return parts
    },
    release(id) { const t = s.task(id); state.tasks = state.tasks.filter((x) => x !== t); s.emit({ type: 'release', id }) },
    easy: () => state.tasks.filter((t) => t.state !== 'done' && t.est <= 15 && ['talk', 'routine'].includes(t.type)).slice(0, 1),
    pool: () => state.tasks.filter((t) => t.state === 'idea').sort((a, b) => a.age - b.age),
    suggest() { // що влізе в залишок
      const l = s.left()
      return s.pool().filter((t) => t.goal && s.forecast(t) <= Math.max(l, 30) && t.age < 14).slice(0, 3)
    },
    partTasks: (g, p) => state.tasks.filter((t) => t.goal === g && t.part === p),
  }
  return s
}

// Причини для справи, яка тричі повернулась. Кожна веде до дії, а не до пояснення.
export const CAUSES = [
  { id: 'big', name: 'Завелика', act: 'Розпиляти' }, { id: 'fog', name: 'Незрозуміло, з чого почати', act: 'Записати перший крок' },
  { id: 'wait', name: 'Чекаю на когось', act: 'Поставити на чекання' }, { id: 'no', name: 'Не хочеться', act: 'Лише десять хвилин' },
  { id: 'gone', name: 'Уже не треба', act: 'Відпустити' },
]
