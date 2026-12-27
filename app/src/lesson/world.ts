/** Навчальна вода: маленький вигаданий світ для пробного плавання. Живе в пам'яті, справжніх справ не бачить і не торкається. */
import {
  addDays, apply, emptyWorld, instantOf, newCard, newDirection, newGoal, placementId, today,
  type Card, type Change, type Id, type Now, type World,
} from '@app/rules'
import { t } from '@app/lang'
import type { Chapter } from './chapters.ts'

/** Справи навчання мають сталі імена: крок знає, на що показувати. */
export type Prop = 'call' | 'tent' | 'food' | 'route' | 'bag'
export const L = (p: Prop): Id => `l:${p}`
export const TRIP = 'l:trip', GEAR = 'l:gear'
const mine = (id: Id) => !id.startsWith('l:')

/** Щодня чотири вільні години, тож метр той самий, коли б людина не прийшла вчитись. */
const FREE = Array<number>(7).fill(240), OUT = Array<number>(7).fill(0)

export function lessonWorld(now: Now, { sheet, done = [], next = [] }: Pick<Chapter, 'sheet' | 'done' | 'next'>, old: World | null = null): World {
  const world = emptyWorld({ free: FREE, outside: OUT, mute: true, tune: { calm: 99 } /* навчальні справи завжди на видноті */ }), day = today(world, now), ago = (n: number) => addDays(day, -n)
  const at = (n: number, min: number) => instantOf(ago(n), min, now.zone, world.me.dayStartMin), out: Change[] = []
  const section = (id: Id, title: string, i: number) => out.push(newDirection(now, id, TRIP, title, { order: `a${i}` }))
  const card = (id: Id, dir: Id | null, title: string, min: number, age: number, set: Partial<Card> = {}) =>
    out.push(newCard(world, { ...now, at: at(age, 700 + out.length) }, id, title, { directionId: dir, estimateMin: min, touchedDay: ago(age), ...set }))
  const planks = (id: Id, dir: Id, title: string, min: number, age: number) =>
    card(id, dir, title, min, age, { state: 'done', doneAt: at(age, 900), doneDay: ago(age), actualMin: min, actualFrom: 'said', shownMin: min })

  out.push(newGoal({ ...now, at: at(20, 600) }, TRIP, t('Похід у Карпати', 'Mountain hike'), { doneWhen: t('намет стоїть на полонині', 'the tent is up in the high meadow'), order: 'a' }))
  section('l:way', t('Маршрут', 'Route'), 0); section(GEAR, t('Речі', 'Gear'), 1); section('l:kitchen', t('Їжа', 'Food'), 2)
  planks('l:d1', 'l:way', t('Вибрати гору', 'Pick the mountain'), 60, 12); planks('l:d2', GEAR, t('Позичити пальник', 'Borrow a camp stove'), 30, 9); planks('l:d3', GEAR, t('Скласти список речей', 'Write a packing list'), 30, 6)
  const props: Record<Prop, [Id | null, string, number]> = {
    call: [null, t('Подзвонити Олі', 'Call Olia'), 15],
    tent: [GEAR, t('Перевірити намет', 'Check the tent'), 30],
    food: ['l:kitchen', t('Купити крупу й чай', 'Buy oats and tea'), 30],
    route: ['l:way', t('Прокласти маршрут', 'Map the route'), 60],
    bag: [GEAR, t('Зашити спальник', 'Mend the sleeping bag'), 90],
  }
  for (const [p, [dir, title, min]] of Object.entries(props) as [Prop, [Id | null, string, number]][]) {
    if (done.includes(p)) planks(L(p), dir!, title, min, 0)
    else card(L(p), dir, title, min, 1)
  }
  card('l:knots', null, t('Навчитись вʼязати вузли', 'Learn to tie knots'), 60, 40)
  // Кинуте людиною під час навчання пливе далі з нею з розділу в розділ.
  if (old) for (const id in old.cards) if (mine(id) && old.cards[id]!.state === 'open') out.push({ table: 'cards', id, set: { ...old.cards[id]!, directionId: null } })
  for (let i = 20; i >= 1; i--) out.push({ table: 'days', id: ago(i), set: { id: ago(i), seen: true, closedAt: at(i, 1140) } })
  out.push({ table: 'days', id: day, set: { id: day, seen: true } })
  const put = (p: Prop, on: string, i: number) => { const id = placementId(L(p), on); out.push({ table: 'placements', id, set: { id, cardId: L(p), day: on, at: at(0, 300) + i, forecastMin: 30, portionMin: null, over: false, offAt: null, offWhy: null } }) }
  sheet.forEach((p, i) => put(p, day, i)); next.forEach((p, i) => put(p, addDays(day, 1), i))
  return apply(world, out)
}
