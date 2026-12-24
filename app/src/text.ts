/** Усі слова про час, дні й місця. Числа рахує packages/rules, тут вони лише стають реченнями. */
import { addDays, daysBetween, weekday, type CapWhy, type Card, type Day, type Direction, type Goal, type Min, type Move, type Reason, type World } from '@app/rules'

/** «1 год 15 хв». Дрібнішого за п'ять хвилин на око не буває. */
export function dur(min: Min): string {
  const m = Math.max(0, Math.round(min))
  if (m < 60) return `${m} хв`
  const h = Math.floor(m / 60), r = m % 60
  return r ? `${h} год ${r} хв` : `${h} год`
}
/** Для місць, де точність зайва: до п'яти хвилин. */
export const about = (min: Min): string => dur(Math.max(5, Math.round(min / 5) * 5))
export const hours = (min: Min): string => (min < 60 ? dur(min) : `${Math.round(min / 60)} год`)

/** Множина: plural(3, 'справа', 'справи', 'справ'). */
export function plural(n: number, one: string, few: string, many: string): string {
  const a = Math.abs(n) % 100, b = a % 10
  return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many
}
export const count = (n: number, one: string, few: string, many: string) => `${n} ${plural(n, one, few, many)}`

const DAYS = ['понеділок', 'вівторок', 'середа', 'четвер', 'пʼятниця', 'субота', 'неділя']
const ON = ['у понеділок', 'у вівторок', 'у середу', 'у четвер', 'у пʼятницю', 'у суботу', 'у неділю']
const TO = ['на понеділок', 'на вівторок', 'на середу', 'на четвер', 'на пʼятницю', 'на суботу', 'на неділю']
const TILL = ['до понеділка', 'до вівторка', 'до середи', 'до четверга', 'до пʼятниці', 'до суботи', 'до неділі']
export const DAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд']
const MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня']

export const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s)
export const lower = (s: string) => (s ? s[0]!.toLowerCase() + s.slice(1) : s)
export const date = (day: Day) => `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`
export const dayName = (day: Day) => DAYS[weekday(day)]!
export const dayTitle = (day: Day) => `${cap(dayName(day))}, ${date(day)}`
/** Заголовок аркуша: на вузькому екрані «Пн, 21 грудня», щоб дата не ламалась на два рядки. */
export const dayHead = (day: Day, width: number) => { const t = dayTitle(day); return t.length <= (width - 190) / 11 ? t : `${DAYS_SHORT[weekday(day)]}, ${date(day)}` }

/** «на завтра», «на четвер», «на 3 січня». */
export function toDay(day: Day, now: Day): string {
  const n = daysBetween(now, day)
  return n === 0 ? 'на сьогодні' : n === 1 ? 'на завтра' : n > 1 && n < 7 ? TO[weekday(day)]! : `на ${date(day)}`
}
export function onDay(day: Day, now: Day): string {
  const n = daysBetween(now, day)
  return n === 0 ? 'сьогодні' : n === 1 ? 'завтра' : n === -1 ? 'вчора' : n > 1 && n < 7 ? ON[weekday(day)]! : date(day)
}
export function tillDay(day: Day, now: Day): string {
  const n = daysBetween(now, day)
  if (n < 0) return `строк минув, ${onDay(day, now)}`
  return n === 0 ? 'до сьогодні' : n === 1 ? 'до завтра' : n < 7 ? TILL[weekday(day)]! : `до ${date(day)}`
}

/** «строк завтра», «строк у пʼятницю»: там, де слово «до» вже зайве. */
export function dueWord(day: Day, now: Day): string {
  return daysBetween(now, day) < 0 ? 'строк минув' : `строк ${onDay(day, now)}`
}

/** «Диплом, текст»: де живе справа. */
export function whereOf(world: World, card: Pick<Card, 'directionId'>): { goal: Goal; direction: Direction } | null {
  const direction = card.directionId ? world.directions[card.directionId] : undefined
  const goal = direction && world.goals[direction.goalId]
  return direction && goal ? { goal, direction } : null
}
export function where(world: World, card: Pick<Card, 'directionId'>): string {
  const w = whereOf(world, card)
  return w ? `${w.goal.title}, ${lower(w.direction.title)}` : ''
}

export const WHY: Record<Reason, string> = {
  due: 'має строк', leftover: 'не дійшла черга минулого разу', started: 'вже почата', focus: 'важливе цього тижня',
  goal: 'рухає ціль', pull: 'тягне', old: 'давно лежить', any: '',
}

/** Причина словами. Опора не є ціллю, що росте, тож про неї так не кажемо. */
export const whyOf = (world: World, card: Pick<Card, 'directionId'>, why: Reason): string => (why === 'goal' && whereOf(world, card)?.goal.kind === 'base' ? '' : WHY[why])

/** Чому метр сьогодні саме такий. */
export function capReason(why: CapWhy, min: Min): string {
  const less = `мінус ${dur(-min)}`
  switch (why) {
    case 'usual': return `Звичайний день: ${dur(min)}, це 70 % вільного часу`
    case 'today': return `Сьогодні вільного часу інакше: ${dur(min)}`
    case 'outside': return `${dur(min)}, бо решту дня забирає інша робота`
    case 'max': return `${dur(min)}: разом за тиждень виходить не більше 48 годин`
    case 'run': return `Шість робочих днів поспіль, тож сьогодні вихідний. До ${dur(min)} можна без питань`
    case 'rest': return `Вихідний. До ${dur(min)} можна без питань`
    case 'off': return `День поза роботою. До ${dur(min)} можна без питань`
    case 'borrowed': return `Позичений день: ${dur(min)}`
    case 'fire': return `Учора горіло: ${less}`
    case 'yesterday': return `Учора взято понад метр: ${less}`
    case 'quiet': return `Тихий тиждень: ${less}`
    case 'low': return `Мало сил: ${less}`
    case 'evening': return `Вечір близько: ${less}`
  }
}

/** Слова Майстра. Одне речення, без докору. */
export function master(move: Move, now: Day): string {
  const f = move.facts, t = f.title ? `«${f.title}»` : ''
  switch (move.kind) {
    case 'deadline': return `${cap(tillDay(f.due!, now))} роботи на ${about(f.needMin!)}, а дощок на ${about(f.haveMin!)}. Зменшити краще зараз.`
    case 'tight': return `${cap(tillDay(f.due!, now))} влізе лише впритул: роботи на ${about(f.needMin!)}, місця ${about(f.haveMin!)}.`
    case 'monster': return `${t} забере ${about(f.min!)}. Відпиляти перший шматок?`
    case 'full': return f.freeMin! < 5 ? 'Аркуш повний. Далі лише вечір.' : `Лишилось ${about(f.freeMin!)}. Сім раз відміряй.`
    case 'again': return `${t} повертається втретє. Щось її тримає.`
    case 'bare': return `Відсік ${t} стоїть голий ${count(f.n!, 'день', 'дні', 'днів')}. Одну дошку на завтра чи хай чекає?`
    case 'low': return `Схожа «${f.pastTitle}» забрала ${about(f.pastMin!)}. Відмірюю ${about(f.min!)}.`
    case 'admit': return `Вийшло ${about(f.actualMin!)}. Твоя міра була точніша за мою.`
    case 'enough': return 'На сьогодні все.'
  }
}

export const nextDays = (from: Day, n: number): Day[] => Array.from({ length: n }, (_, i) => addDays(from, i))
