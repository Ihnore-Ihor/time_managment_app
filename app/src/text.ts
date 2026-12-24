/** Усі слова про час, дні й місця. Числа рахує packages/rules, тут вони лише стають реченнями. */
import { addDays, daysBetween, weekday, type CapWhy, type Card, type Day, type Direction, type Goal, type Min, type Move, type Reason, type World } from '@app/rules'
import { count, isEn, plural, t } from '@app/lang'
import { named } from './data/home.ts'

export { count, plural }

/** «1 год 15 хв», "1 h 15 min". Дрібнішого за п'ять хвилин на око не буває. */
export function dur(min: Min): string {
  const m = Math.max(0, Math.round(min)), H = t('год', 'h'), M = t('хв', 'min')
  if (m < 60) return `${m} ${M}`
  const h = Math.floor(m / 60), r = m % 60
  return r ? `${h} ${H} ${r} ${M}` : `${h} ${H}`
}
/** Для місць, де точність зайва: до п'яти хвилин. */
export const about = (min: Min): string => dur(Math.max(5, Math.round(min / 5) * 5))
export const hours = (min: Min): string => (min < 60 ? dur(min) : `${Math.round(min / 60)} ${t('год', 'h')}`)

type Week = [string, string, string, string, string, string, string]
const DAYS: Week = ['понеділок', 'вівторок', 'середа', 'четвер', 'пʼятниця', 'субота', 'неділя']
const ON: Week = ['у понеділок', 'у вівторок', 'у середу', 'у четвер', 'у пʼятницю', 'у суботу', 'у неділю']
const TO: Week = ['на понеділок', 'на вівторок', 'на середу', 'на четвер', 'на пʼятницю', 'на суботу', 'на неділю']
const TILL: Week = ['до понеділка', 'до вівторка', 'до середи', 'до четверга', 'до пʼятниці', 'до суботи', 'до неділі']
const SHORT: Week = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд']
const MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня']
const DAYS_EN: Week = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

const month = (day: Day) => Number(day.slice(5, 7)) - 1
const num = (day: Day) => Number(day.slice(8))

export const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s)
/** Мала літера на початку. Англійське I («I'll») лишається великим. */
export const lower = (s: string) => (s && !/^I\b/.test(s) ? s[0]!.toLowerCase() + s.slice(1) : s)
/** Чужий текст після двокрапки: українською з малої, англійською як записано. */
export const after = (s: string) => (isEn() ? s : lower(s))

/** «3 січня», "January 3". */
export const date = (day: Day) => (isEn() ? `${MONTHS_EN[month(day)]} ${num(day)}` : `${num(day)} ${MONTHS[month(day)]}`)
/** Назва дня за номером від понеділка: «Пн», "Mon". */
export const shortDay = (i: number) => (isEn() ? DAYS_EN[i]!.slice(0, 3) : SHORT[i]!)
export const dayName = (day: Day) => (isEn() ? DAYS_EN : DAYS)[weekday(day)]!
export const dayTitle = (day: Day) => `${cap(dayName(day))}, ${date(day)}`
/** Заголовок аркуша, що влазить у room літер: «Понеділок, 21 грудня», «Пн, 21 грудня» або «Пн, 21»; "Mon, Dec 21", "Mon 21". */
export function dayHead(day: Day, room: number): string {
  const short = shortDay(weekday(day))
  const names = [dayTitle(day), `${short}, ${isEn() ? `${MONTHS_EN[month(day)]!.slice(0, 3)} ${num(day)}` : date(day)}`]
  return names.find(n => n.length <= room) ?? `${short}${t(',', '')} ${num(day)}`
}

/** «завтра», «у четвер»; "tomorrow", "Thursday", "January 3": день без прийменника там, де він англійською зайвий. */
export function plainDay(day: Day, now: Day): string {
  if (!isEn()) return onDay(day, now)
  const n = daysBetween(now, day)
  return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n > 1 && n < 7 ? dayName(day) : date(day)
}
/** День як назва кнопки: «Середу», "Wednesday". */
export const whichDay = (day: Day, now: Day): string => cap(plainDay(day, now).replace(/^у /, ''))
/** «на завтра», «на четвер», «на 3 січня»; "for tomorrow". */
export function toDay(day: Day, now: Day): string {
  if (isEn()) return `for ${plainDay(day, now)}`
  const n = daysBetween(now, day)
  return n === 0 ? 'на сьогодні' : n === 1 ? 'на завтра' : n > 1 && n < 7 ? TO[weekday(day)]! : `на ${date(day)}`
}
/** «завтра», «у четвер», «3 січня»; "tomorrow", "on Thursday", "on January 3". */
export function onDay(day: Day, now: Day): string {
  const n = daysBetween(now, day)
  if (isEn()) return n >= -1 && n <= 1 ? plainDay(day, now) : `on ${plainDay(day, now)}`
  return n === 0 ? 'сьогодні' : n === 1 ? 'завтра' : n === -1 ? 'вчора' : n > 1 && n < 7 ? ON[weekday(day)]! : date(day)
}
/** Строк: «до пʼятниці», "by Friday". */
export function tillDay(day: Day, now: Day): string {
  const n = daysBetween(now, day)
  if (n < 0) return t(`строк минув, ${onDay(day, now)}`, `was due ${plainDay(day, now)}`)
  if (isEn()) return n === 0 ? 'by tonight' : `by ${plainDay(day, now)}`
  return n === 0 ? 'до сьогодні' : n === 1 ? 'до завтра' : n < 7 ? TILL[weekday(day)]! : `до ${date(day)}`
}
/** Кінець чекання: «до пʼятниці», "until Friday". Українською слово те саме, що й у строку. */
export const untilDay = (day: Day, now: Day): string => (isEn() ? `until ${plainDay(day, now)}` : tillDay(day, now))

/** «строк завтра», «строк у пʼятницю», "due Friday": там, де слово «до» вже зайве. */
export function dueWord(day: Day, now: Day): string {
  return daysBetween(now, day) < 0 ? t('строк минув', 'overdue') : t(`строк ${onDay(day, now)}`, `due ${plainDay(day, now)}`)
}

/** «Диплом, текст»: де живе справа. */
export function whereOf(world: World, card: Pick<Card, 'directionId'>): { goal: Goal; direction: Direction } | null {
  const direction = card.directionId ? world.directions[card.directionId] : undefined
  const goal = direction && world.goals[direction.goalId]
  return direction && goal ? { goal: named(goal), direction: named(direction) } : null
}
export function where(world: World, card: Pick<Card, 'directionId'>): string {
  const w = whereOf(world, card)
  return w ? `${w.goal.title}, ${lower(w.direction.title)}` : ''
}

/** Чому Майстер радить саме цю справу. */
export function reason(why: Reason): string {
  switch (why) {
    case 'due': return t('має строк', 'has a deadline')
    case 'leftover': return t('не дійшла черга минулого разу', `didn't get its turn last time`)
    case 'started': return t('вже почата', 'already started')
    case 'focus': return t('важливе цього тижня', 'matters this week')
    case 'goal': return t('рухає ціль', 'moves a goal')
    case 'pull': return t('тягне', 'draws you in')
    case 'old': return t('давно лежить', 'lying here a while')
    case 'any': return ''
  }
}

/** Причина словами. Опора не є ціллю, що росте, тож про неї так не кажемо. */
export const whyOf = (world: World, card: Pick<Card, 'directionId'>, why: Reason): string => (why === 'goal' && whereOf(world, card)?.goal.kind === 'base' ? '' : reason(why))

/** Чому метр сьогодні саме такий. */
export function capReason(why: CapWhy, min: Min): string {
  const h = dur(min), less = t(`мінус ${dur(-min)}`, `minus ${dur(-min)}`)
  switch (why) {
    case 'usual': return t(`Звичайний день: ${h}, це 70 % вільного часу`, `A usual day: ${h}, that's 70% of your free time`)
    case 'today': return t(`Сьогодні вільного часу інакше: ${h}`, `Your free time is different today: ${h}`)
    case 'outside': return t(`${h}, бо решту дня забирає інша робота`, `${h}, because other work takes the rest of the day`)
    case 'max': return t(`${h}: разом за тиждень виходить не більше 48 годин`, `${h}: that keeps the week within 48 hours in all`)
    case 'run': return t(`Шість робочих днів поспіль, тож сьогодні вихідний. До ${h} можна без питань`, `Six working days in a row, so today is a day off. Up to ${h} is fine, no questions asked`)
    case 'rest': return t(`Вихідний. До ${h} можна без питань`, `Day off. Up to ${h} is fine, no questions asked`)
    case 'off': return t(`День поза роботою. До ${h} можна без питань`, `A day away from work. Up to ${h} is fine, no questions asked`)
    case 'borrowed': return t(`Позичений день: ${h}`, `A borrowed day: ${h}`)
    case 'fire': return t(`Учора горіло: ${less}`, `Yesterday was an emergency: ${less}`)
    case 'yesterday': return t(`Учора взято понад метр: ${less}`, `Yesterday went past the ruler: ${less}`)
    case 'quiet': return t(`Тихий тиждень: ${less}`, `A quiet week: ${less}`)
    case 'low': return t(`Мало сил: ${less}`, `Low energy: ${less}`)
    case 'evening': return t(`Вечір близько: ${less}`, `Evening is close: ${less}`)
  }
}

/** Слова Майстра. Одне речення, без докору. */
export function master(move: Move, now: Day): string {
  const f = move.facts, x = f.title ? t(`«${f.title}»`, `“${f.title}”`) : ''
  switch (move.kind) {
    case 'deadline': return t(`${cap(tillDay(f.due!, now))} роботи на ${about(f.needMin!)}, а дощок на ${about(f.haveMin!)}. Зменшити краще зараз.`, `${cap(tillDay(f.due!, now))} there's ${about(f.needMin!)} of work and planks for ${about(f.haveMin!)}. Better to trim it now.`)
    case 'tight': return t(`${cap(tillDay(f.due!, now))} влізе лише впритул: роботи на ${about(f.needMin!)}, місця ${about(f.haveMin!)}.`, `${cap(tillDay(f.due!, now))} it only just fits: ${about(f.needMin!)} of work, ${about(f.haveMin!)} of room.`)
    case 'monster': return t(`${x} забере ${about(f.min!)}. Відпиляти перший шматок?`, `${x} will take ${about(f.min!)}. Saw off the first piece?`)
    case 'full': return f.freeMin! < 5 ? t('Аркуш повний. Далі лише вечір.', 'The sheet is full. Only the evening is left.') : t(`Лишилось ${about(f.freeMin!)}. Сім раз відміряй.`, `${about(f.freeMin!)} left. Measure twice.`)
    case 'again': return t(`${x} повертається втретє. Щось її тримає.`, `${x} is back for the third time. Something's holding it.`)
    case 'bare': return t(`Відсік ${x} стоїть голий ${count(f.n!, ['день', 'дні', 'днів'], ['day', 'days'])}. Одну дошку на завтра чи хай чекає?`, `The ${x} section has stood bare for ${count(f.n!, ['день', 'дні', 'днів'], ['day', 'days'])}. One plank for tomorrow, or let it wait?`)
    case 'low': return t(`Схожа «${f.pastTitle}» забрала ${about(f.pastMin!)}. Відмірюю ${about(f.min!)}.`, `The similar “${f.pastTitle}” took ${about(f.pastMin!)}. I'm measuring ${about(f.min!)}.`)
    case 'admit': return t(`Вийшло ${about(f.actualMin!)}. Твоя міра була точніша за мою.`, `It took ${about(f.actualMin!)}. Your measure beat mine.`)
    case 'enough': return t('На сьогодні все.', `That's all for today.`)
  }
}

export const nextDays = (from: Day, n: number): Day[] => Array.from({ length: n }, (_, i) => addDays(from, i))
