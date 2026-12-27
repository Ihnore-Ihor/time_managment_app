/** Дні, дати й година словами. Лежать тут, а не в програмі, бо ті самі слова каже й сервер у сповіщеннях. */
import { daysBetween, weekday } from '../../rules/src/time.ts'
import { isMonth, isSeason, seasonOf } from '../../rules/src/when.ts'
import { addDays } from '../../rules/src/time.ts'
import { byDate, every, onDays, perWeek } from '../../rules/src/turns.ts'
import type { Clock, Day, Happening, Min, Pace, Repeat } from '../../rules/src/types.ts'
import { count, isEn, t } from './index.ts'

export type Week = [string, string, string, string, string, string, string]
const DAYS: Week = ['понеділок', 'вівторок', 'середа', 'четвер', 'пʼятниця', 'субота', 'неділя']
const ON: Week = ['у понеділок', 'у вівторок', 'у середу', 'у четвер', 'у пʼятницю', 'у суботу', 'у неділю']
const EACH: Week = ['щопонеділка', 'щовівторка', 'щосереди', 'щочетверга', 'щопʼятниці', 'щосуботи', 'щонеділі']
const MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня']
const DAYS_EN: Week = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
export const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

const IN = ['у січні', 'у лютому', 'у березні', 'у квітні', 'у травні', 'у червні', 'у липні', 'у серпні', 'у вересні', 'у жовтні', 'у листопаді', 'у грудні']
const SEASONS = ['взимку', 'навесні', 'влітку', 'восени']
const SEASONS_EN = ['in the winter', 'in the spring', 'in the summer', 'in the fall']

export const month = (day: Day) => Number(day.slice(5, 7)) - 1
export const num = (day: Day) => Number(day.slice(8))
export const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s)

/** «3 січня», "January 3". */
export const date = (day: Day) => (isEn() ? `${MONTHS_EN[month(day)]} ${num(day)}` : `${num(day)} ${MONTHS[month(day)]}`)
export const dayName = (day: Day) => (isEn() ? DAYS_EN : DAYS)[weekday(day)]!

/** «завтра», «у четвер»; "tomorrow", "Thursday", "January 3": день без прийменника там, де він англійською зайвий. */
export function plainDay(day: Day, now: Day): string {
  if (!isEn()) return onDay(day, now)
  const n = daysBetween(now, day)
  return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n > 1 && n < 7 ? dayName(day) : date(day)
}
/** «завтра», «у четвер», «3 січня»; "tomorrow", "on Thursday", "on January 3". */
export function onDay(day: Day, now: Day): string {
  const n = daysBetween(now, day)
  if (isEn()) return n >= -1 && n <= 1 ? plainDay(day, now) : `on ${plainDay(day, now)}`
  return n === 0 ? 'сьогодні' : n === 1 ? 'завтра' : n === -1 ? 'вчора' : n > 1 && n < 7 ? ON[weekday(day)]! : date(day)
}

/**
 * Приблизний час словами: «цього тижня», «у лютому», «на початку березня», «влітку», «від 3 до 20 лютого»; "in February", "February 3 to 20".
 * now: від якого дня рахувати «цей» і «наступний».
 */
export function spanWords(from: Day, to: Day, now: Day): string {
  const len = daysBetween(from, to), m = month(from), mEn = MONTHS_EN[m]!, away = (Number(from.slice(0, 4)) - Number(now.slice(0, 4))) * 12 + m - month(now)
  if (from === to) return onDay(from, now)
  if (to.slice(5) === '12-31' && from.slice(5) === '01-01' && len < 366) return away <= 0 ? t('цього року', 'this year') : away <= 12 ? t('наступного року', 'next year') : t(`у ${from.slice(0, 4)} році`, `in ${from.slice(0, 4)}`)
  if (isSeason({ from, to })) return t(SEASONS[seasonOf(from)]!, SEASONS_EN[seasonOf(from)]!)
  if (isMonth({ from, to })) return away === 0 ? t('цього місяця', 'this month') : t(IN[m]!, `in ${mEn}`)
  const monday = addDays(now, -weekday(now))
  if (weekday(to) === 6 && weekday(from) === 0 && len === 6) {
    if (from === monday) return t('цього тижня', 'this week')
    if (from === addDays(monday, 7)) return t('наступного тижня', 'next week')
  }
  if (from.slice(0, 7) === to.slice(0, 7)) {
    const a = num(from), b = num(to), end = num(addDays(to, 1)) === 1
    if (a === 1 && b === 10) return t(`на початку ${MONTHS[m]}`, `in early ${mEn}`)
    if (a === 11 && b === 20) return t(`у середині ${MONTHS[m]}`, `in mid-${mEn}`)
    if (a === 21 && end) return t(`наприкінці ${MONTHS[m]}`, `in late ${mEn}`)
    return t(`від ${a} до ${b} ${MONTHS[m]}`, `${mEn} ${a} to ${b}`)
  }
  return t(`від ${date(from)} до ${date(to)}`, `${date(from)} to ${date(to)}`)
}

/** «14:05». Однаково обома мовами. */
export const hhmm = (min: Min): string => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
/** «о 14:05», «об 11:30»; "at 14:05". */
export const atTime = (min: Min): string => t(`${Math.floor(min / 60) % 24 === 11 ? 'об' : 'о'} ${hhmm(min)}`, `at ${hhmm(min)}`)
/** «від 3 до 7 січня», "January 3 to 7": точні дні, без «цього тижня». */
export const fromTo = (from: Day, to: Day): string => (from.slice(0, 7) === to.slice(0, 7) ? t(`від ${num(from)} до ${date(to)}`, `${date(from)} to ${num(to)}`) : t(`від ${date(from)} до ${date(to)}`, `${date(from)} to ${date(to)}`))
/** Подія: «завтра о 14:00», а поки години немає, лише «завтра». На кілька днів: «від 3 до 7 січня», а коли вже почалась, «до 7 січня». */
export function eventWhen(at: Clock & Partial<Happening>, now: Day): string {
  if (at.to && at.to > at.day) {
    if (at.to === now) return t('останній день', 'last day')
    if (at.day <= now) return t(`до ${date(at.to)}`, `until ${date(at.to)}`)
    return `${fromTo(at.day, at.to)}${at.noHour ? '' : t(`, початок ${atTime(at.min)}`, `, starts ${atTime(at.min)}`)}`
  }
  return at.noHour ? onDay(at.day, now) : `${onDay(at.day, now)} ${atTime(at.min)}`
}

/* ---------- ритми й «потроху» ---------- */

/** «хліб, сіль і вода», "bread, salt and water". */
export const and = (list: readonly string[], last = t(' і ', ' and ')): string => (list.length < 2 ? list[0] ?? '' : `${list.slice(0, -1).join(', ')}${last}${list[list.length - 1]}`)
const nth = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
/** «щовівторка й щочетверга», «щобудня»; "every Tuesday and Thursday", "on weekdays". */
export function daysWords(days: readonly number[]): string {
  const key = [...days].sort((a, b) => a - b).join('')
  if (key === '0123456') return t('щодня', 'every day')
  if (key === '01234') return t('щобудня', 'on weekdays')
  if (key === '56') return t('щовихідних', 'on weekends')
  return isEn() ? `every ${and([...key].map(d => DAYS_EN[Number(d)]!))}` : and([...key].map(d => EACH[Number(d)]!), ' й ')
}
export const timesWords = (n: number): string => (n === 1 ? t('раз на тиждень', 'once a week') : n === 2 ? t('двічі на тиждень', 'twice a week') : n === 3 ? t('тричі на тиждень', 'three times a week') : `${count(n, ['раз', 'рази', 'разів'], ['time', 'times'])} ${t('на тиждень', 'a week')}`)
/** Як часто: «щовівторка й щочетверга», «тричі на тиждень», «щомісяця, 1 числа», «кожні 10 днів». */
export function repeatWords(r: Repeat): string {
  const days = onDays(r), times = perWeek(r), n = every(r)
  if (days) return daysWords(days)
  if (times) return timesWords(times)
  if (byDate(r)) return r.month === undefined ? t(`щомісяця, ${r.date} числа`, `every month on the ${nth(r.date!)}`) : t(`щороку, ${r.date} ${MONTHS[r.month]}`, `every year on ${MONTHS_EN[r.month]} ${r.date}`)
  return n === 1 ? t('щодня', 'every day') : n === 7 ? t('щотижня', 'every week') : n === 14 ? t('раз на два тижні', 'every two weeks') : t(`кожні ${count(n, ['день', 'дні', 'днів'], ['day', 'days'])}`, `every ${count(n, ['день', 'дні', 'днів'], ['day', 'days'])}`)
}
/** «по 1 год на день», «по 30 хв, щовівторка й щочетверга», «порівну на дні до строку». */
export function paceWords(p: Pace): string {
  const days = p.days?.length ? daysWords(p.days) : ''
  if (p.min) return days ? t(`по ${dur(p.min)}, ${days}`, `${dur(p.min)} ${days}`) : t(`по ${dur(p.min)} на день`, `${dur(p.min)} a day`)
  return `${t('порівну на дні до строку', `split evenly until it's due`)}${days ? `, ${days}` : ''}`
}

/** «1 год 15 хв», "1 h 15 min". Дрібнішого за п'ять хвилин на око не буває. */
export function dur(min: Min): string {
  const m = Math.max(0, Math.round(min)), H = t('год', 'h'), M = t('хв', 'min')
  if (m < 60) return `${m} ${M}`
  const h = Math.floor(m / 60), r = m % 60
  return r ? `${h} ${H} ${r} ${M}` : `${h} ${H}`
}
/** «1–3 год», «30–60 хв», «45 хв – 2 год»; "1–3 h". */
export function durRange(from: Min, to: Min): string {
  if (to <= 60) return `${from}–${to} ${t('хв', 'min')}`
  return from % 60 || to % 60 ? `${dur(from)} – ${dur(to)}` : `${from / 60}–${to / 60} ${t('год', 'h')}`
}
