// Вигадані дані для проби й тестів.
import type { Goal, PlankState, SeaData, Thought } from '../src/types.ts'

const planks = (id: string, spec: string, names: string[] = []) => [...spec].map((c, i) => ({ id: `${id}-${i}`, name: names[i] ?? `Справа ${i + 1}`, state: ({ i: 'idea', p: 'plan', d: 'done' } as Record<string, PlankState>)[c], weight: ((i * 7 + id.length) % 3 + 1) as 1 | 2 | 3 }))

export const GOAL: Goal = {
  id: 'g1', name: 'Переїхати до нової квартири', kind: 'shalanda',
  sections: [
    { id: 's1', name: 'Папери', planks: planks('s1', 'dddd', ['Підписати договір', 'Забрати ключі', 'Прописка', 'Лічильники']) },
    { id: 's2', name: 'Речі', planks: planks('s2', 'ddpi', ['Книжки в коробки', 'Продати шафу', 'Посуд', 'Зимовий одяг']) },
    { id: 's3', name: 'Ремонт', planks: planks('s3', 'dppii', ['Кран на кухні', 'Пофарбувати спальню', 'Полиці', 'Світло в коридорі', 'Плінтуси']) },
    { id: 's4', name: 'Гроші', planks: planks('s4', 'dpi', ['Застава', 'Кошторис', 'Страхування']) },
    { id: 's5', name: 'Люди', planks: planks('s5', 'pii', ['Попросити Марка з машиною', 'Сусіди', 'Новосілля']) },
  ],
}
const done = (id: string, name: string, kind: Goal['kind'], n: number): Goal => ({ id, name, kind, launched: true, sections: Array.from({ length: n }, (_, i) => ({ id: `${id}${i}`, name: `Напрямок ${i + 1}`, planks: planks(`${id}${i}`, 'dddd'.slice(0, 2 + ((i * 3) % 3))) })) })

export const HARBOUR = [done('h1', 'Курс англійської', 'shalanda', 4), done('h2', 'Диплом', 'chaika', 5), done('h3', 'Перша гра', 'barkas', 6), done('h4', 'Ремонт велосипеда', 'shalanda', 3), done('h5', 'Півмарафон', 'chaika', 4)]
export const THOUGHTS: Thought[] = Array.from({ length: 22 }, (_, i) => ({ id: `t${i}`, name: `Думка ${i + 1}`, age: Math.min(1, ((i * 0.618) % 1) ** 0.8), weight: ((i % 3) + 1) as 1 | 2 | 3 }))
export const SEA: SeaData = {
  goal: GOAL, harbour: HARBOUR, thoughts: THOUGHTS, load: 0.65,
  stuck: { id: 'k1', name: 'Записатись до стоматолога', causes: [{ id: 'c1', name: 'Не знаю, куди' }, { id: 'c2', name: 'Страшно' }, { id: 'c3', name: 'Завелика справа' }, { id: 'c4', name: 'Немає вільної години' }, { id: 'c5', name: 'Чекаю на когось' }] },
}
export const finished = (g: Goal): Goal => ({ ...g, launched: true, sections: g.sections.map((s) => ({ ...s, planks: s.planks.map((p) => ({ ...p, state: 'done' as const })) })) })

/** Найгірший випадок для підписів: вісім напрямків із довгими назвами, дев'ять човнів у гавані. */
export const MANY: SeaData = {
  ...SEA,
  goal: { id: 'g8', name: 'Відкрити невеличку майстерню керамічного посуду', kind: 'barkas', sections: ['Приміщення й оренда', 'Обладнання', 'Дозволи та податки', 'Глина, полива, постачальники', 'Перша колекція', 'Крамниця в мережі', 'Гроші', 'Люди, які допоможуть'].map((name, i) => ({ id: `m${i}`, name, planks: planks(`m${i}`, ['dddddddd', 'ddppiii', 'dp', 'ppiiiiiiiii', 'i', '', 'ddd', 'dpii'][i]) })) },
  harbour: [...HARBOUR, done('h6', 'Город на балконі', 'chaika', 2), done('h7', 'Водійські права', 'barkas', 5), done('h8', 'Книжкова полиця', 'shalanda', 1), done('h9', 'Подорож до Карпат', 'chaika', 8)],
  stuck: { id: 'k8', name: 'Подати декларацію', causes: ['Не знаю, з чого почати', 'Страшно помилитися', 'Завелика справа', 'Немає вільної години', 'Чекаю на бухгалтера', 'Нудно', 'Не бачу сенсу', 'Забуваю'].map((name, i) => ({ id: `q${i}`, name })) },
}
