/** Усі слова про час, дні й місця. Числа рахує packages/rules, тут вони лише стають реченнями. */
import { addDays, anchorOf, chained, clockOf, daysBetween, linksOf, roughOf, waits, weekday, type Ask, type Before, type CapWhy, type Card, type Day, type Direction, type Goal, type Id, type Min, type Move, type Reason, type View, type When, type World } from '@app/rules'
import { count, isEn, plural, t } from '@app/lang'
import { atTime, cap, date, dayName, dur, durRange, month, MONTHS_EN, num, onDay, plainDay, spanWords, type Week } from '@app/lang/days'
import { named } from './data/home.ts'

export { cap, count, date, dayName, dur, durRange, onDay, plainDay, plural, spanWords }
export { and, atTime, daysWords, eventWhen, fromTo, hhmm, paceWords, repeatWords, timesWords } from '@app/lang/days'

/** Що думала людина: «1 год», «1–3 год». Порожньо, якщо не оцінювала. */
export function guess(card: Card): string {
  const r = roughOf(card)
  return r ? durRange(r.from, r.to) : card.estimateMin ? dur(card.estimateMin) : ''
}
/** Для місць, де точність зайва: до п'яти хвилин. */
export const about = (min: Min): string => dur(Math.max(5, Math.round(min / 5) * 5))
export const hours = (min: Min): string => (min < 60 ? dur(min) : `${Math.round(min / 60)} ${t('год', 'h')}`)

const TO: Week = ['на понеділок', 'на вівторок', 'на середу', 'на четвер', 'на пʼятницю', 'на суботу', 'на неділю']
const TILL: Week = ['до понеділка', 'до вівторка', 'до середи', 'до четверга', 'до пʼятниці', 'до суботи', 'до неділі']
const SHORT: Week = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд']
const SHORT_EN: Week = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** Мала літера на початку. Англійське I («I'll»), місяці й дні тижня лишаються великими. */
const PROPER = /^(I|(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day|January|February|March|April|May|June|July|August|September|October|November|December)\b/
export const lower = (s: string) => (s && !PROPER.test(s) ? s[0]!.toLowerCase() + s.slice(1) : s)
/** Чужий текст після двокрапки: українською з малої, англійською як записано. */
export const after = (s: string) => (isEn() ? s : lower(s))

/** Назва дня за номером від понеділка: «Пн», "Mon". */
export const shortDay = (i: number) => (isEn() ? SHORT_EN : SHORT)[i]!
export const dayTitle = (day: Day) => `${cap(dayName(day))}, ${date(day)}`
/** Заголовок аркуша, що влазить у room літер: «Понеділок, 21 грудня», «Пн, 21 грудня» або «Пн, 21»; "Mon, Dec 21", "Mon 21". */
export function dayHead(day: Day, room: number): string {
  const short = shortDay(weekday(day))
  const names = [dayTitle(day), `${short}, ${isEn() ? `${MONTHS_EN[month(day)]!.slice(0, 3)} ${num(day)}` : date(day)}`]
  return names.find(n => n.length <= room) ?? `${short}${t(',', '')} ${num(day)}`
}

/** День як назва кнопки: «Середу», "Wednesday". */
export const whichDay = (day: Day, now: Day): string => cap(plainDay(day, now).replace(/^у /, ''))
/** «на завтра», «на четвер», «на 3 січня»; "for tomorrow". */
export function toDay(day: Day, now: Day): string {
  if (isEn()) return `for ${plainDay(day, now)}`
  const n = daysBetween(now, day)
  return n === 0 ? 'на сьогодні' : n === 1 ? 'на завтра' : n > 1 && n < 7 ? TO[weekday(day)]! : `на ${date(day)}`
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
    case 'event': return t('має свою годину', 'has its own hour')
    case 'due': return t('має строк', 'has a deadline')
    case 'opens': return t('на неї чекає справа зі строком', 'a task with a deadline waits for it')
    case 'pace': return t('сьогоднішня частка', `today's share`)
    case 'rhythm': return t('її черга', 'its turn')
    case 'freed': return t('дочекалась свого', 'its wait is over')
    case 'span': return t('саме її час', 'its time is now')
    case 'soon': return t('важлива, хоч і без дня', 'matters, even with no day')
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

/* ---------- справи без точного дня ---------- */

const q = (s: string) => t(`«${s}»`, `“${s}”`)
/** Умова словами вже починається з «після» чи «коли»: тоді вона читається сама. */
const LINKED = /^(після|коли|щойно|як |after|when|once|as soon)/i
const cond = (what: string): string => (LINKED.test(what) ? lower(what) : t(`чекає: ${what}`, `waiting for: ${what}`))
const spanOf = (w: When, now: Day): string => (w.from ? spanWords(w.from, w.to!, now) : '')

export const titleOf = (world: World, id: Id): string => (world.cards[id] ?? world.goals[id])?.title ?? ''
/** «А» і «Б»; «А» і ще 2. */
export function someOf(world: World, ids: readonly Id[]): string {
  const [a, b] = ids.map(id => q(titleOf(world, id)))
  return ids.length < 2 ? a ?? '' : ids.length === 2 ? t(`${a} і ${b}`, `${a} and ${b}`) : t(`${a} і ще ${ids.length - 1}`, `${a} and ${ids.length - 1} more`)
}
const days = (n: number) => count(n, ['день', 'дні', 'днів'], ['day', 'days'])
/** Скільки чекати після попередньої. */
export const gapWords = (n: number): string => (n ? t(`через ${days(n)}`, `${days(n)} later`) : t('одразу', 'right away'))
/** За скільки днів до події. */
export const beforeWords = (n: number): string => (n ? t(`за ${days(n)}`, `${days(n)} before`) : t('того ж дня', 'on the day'))
/** «За 3 дні до «Концерт»». */
export const dueWords = (world: World, b: Before): string => (b.days ? t(`за ${days(b.days)} до ${q(titleOf(world, b.id))}`, `${days(b.days)} before ${q(titleOf(world, b.id))}`) : t(`до ${q(titleOf(world, b.id))}`, `by ${q(titleOf(world, b.id))}`))

/** На що чекає справа: «після «Екзамен», 10 червня», «коли будуть гроші», «чекає на відповідь». card: чия це умова, щоб відрізнити ланцюжок. */
export function anchorWords(world: World, w: When, now: Day, card?: Card): string {
  if (w.id === null && w.what === '') return t('чекає на відповідь', 'waiting for a reply')
  const a = anchorOf(world, w, now, card), who = someOf(world, a.left.length ? a.left : linksOf(w)), n = w.gap ?? 0
  const on = w.id === null ? cond(a.title) : n ? t(`через ${days(n)} після ${who}`, `${days(n)} after ${who}`) : t(`після ${who}`, `after ${who}`)
  // Справи йдуть одна за одною: дату тут ніхто не обіцяв, тож і казати про неї нема чого.
  if (card && chained(world, card)) return a.gone ? on : !a.left.length && a.day && !a.over ? t(`відкриється ${onDay(a.day, now)}`, `opens ${onDay(a.day, now)}`) : on
  return a.gone ? t(`${on}, але це відпущено`, `${on}, but that was let go`) : a.day ? `${on}, ${onDay(a.day, now)}` : a.over ? on : t(`${on}, дата ще не відома`, `${on}, date not known yet`)
}
/** Усе, що відомо про час справи, у якої дня немає. Порожньо, коли людина про це нічого не казала. */
export function whenWords(world: World, card: Card, now: Day): string {
  const w = card.when
  if (!w) return card.state === 'sleeping' && !card.until ? t('колись', 'someday') : ''
  if (!waits(w)) return w.from ? spanOf(w, now) : t('важлива, дня ще немає', 'matters, no day yet')
  return [spanOf(w, now), anchorWords(world, w, now, card)].filter(Boolean).join(', ')
}
/** Те саме одним-двома словами, на картку. */
export function whenTag(world: World, card: Card, now: Day): string {
  const w = card.when
  if (!w) return ''
  if (w.from) return spanOf(w, now)
  if (!waits(w)) return ''
  if (w.id === null && w.what === '') return t('чекає на відповідь', 'waiting for a reply')
  const a = anchorOf(world, w, now, card), name = a.title.length > 24 ? `${a.title.slice(0, 22).trimEnd()}…` : a.title, line = chained(world, card)
  if (line && !a.left.length && a.day && !a.over) return t(`з ${date(a.day)}`, `from ${date(a.day)}`) // лишилось тільки перечекати
  if (line && !(a.day && world.cards[a.id!]?.at)) return a.left.length > 1 ? t(`після ${q(name)} і ще ${a.left.length - 1}`, `after ${q(name)} and ${a.left.length - 1} more`) : t(`після ${q(name)}`, `after ${q(name)}`)
  return a.day && !a.over ? t(`після ${date(a.day)}`, `after ${date(a.day)}`) : w.id === null ? cond(name) : t(`після ${q(name)}`, `after ${q(name)}`)
}

/** Одне запитання про справу без точного дня: головне речення й пояснення. Жодного «досі» й «знову». */
export function askWords(world: World, ask: Ask, now: Day): [string, string] {
  const card = world.cards[ask.cardId]!, w = card.when, x = q(card.title)
  const other = q((ask.otherId ? world.cards[ask.otherId] ?? world.goals[ask.otherId] : undefined)?.title ?? '')
  const what = ask.otherId ? other : cap(w?.what ?? ''), span = w ? spanOf(w, now) : '', day = ask.day ? onDay(ask.day, now) : ''
  const for_ = t(`На це чекала ${x}.`, `${x} was waiting for this.`)
  switch (ask.why) {
    case 'clash': return [t(`${what}: тепер ${day}`, `${what} is now ${day}`), t(`А ${x} стоїть раніше. Зрушити?`, `And ${x} comes before it. Move it?`)]
    case 'gone': return [t(`${what} відпущено`, `${what} was let go`), for_]
    case 'match': return [t(`Це воно? ${other}, ${day}`, `Is this it? ${other}, ${day}`), t(`${x} чекає: ${lower(w?.what ?? '')}.`, `${x} is waiting: ${w?.what ?? ''}.`)]
    case 'known': return [t(`${what}: уже відомо, ${day}`, `${what}: now known, ${day}`), t(`На це чекала ${x}. Коли вона, хоча б приблизно?`, `${x} was waiting for this. When will it be, even roughly?`)]
    case 'over': return [ask.otherId && (world.cards[ask.otherId] ?? world.goals[ask.otherId])?.state === 'done' ? t(`${what}: зроблено`, `${what}: done`) : t(`${what}: уже позаду`, `${what}: behind you now`), t(`На це чекала ${x}. Як тепер?`, `${x} was waiting for this. What now?`)]
    case 'begins': return [t(`${x}: десь тепер саме час`, `About time for ${x}`), t(`Було приблизно: ${span}.`, `The rough time was ${span}.`)]
    case 'ends': return [t(`${x}: чи ще на часі?`, `${x}: still on?`), t(`Було приблизно: ${span}. Зрушити теж добре.`, `The rough time was ${span}. Moving it is fine too.`)]
    case 'ahead': return [t(`${cap(span)}: ${x}`, `${cap(span)}: ${x}`), t('Ще є час. Можливо, щось варто домовити чи замовити наперед?', `There's still time. Anything to arrange or book ahead?`)]
    case 'still': if (chained(world, card)) return [t(`${other} відкладено, а на неї чекає ${x}`, `${other} is on hold, and ${x} waits for it`), t('Так і треба?', 'Is that right?')]
      return w?.id === null && w.what === '' ? [t(`${x}: чи є відповідь?`, `${x}: any reply?`), ''] : [t(`${what}: чи вже відомо коли?`, `${what}: do you know when yet?`), t(`На це чекає ${x}.`, `${x} is waiting for this.`)]
    case 'soon': return [t(`${x}: важлива, а дня ще немає`, `${x}: it matters and has no day yet`), ask.times > 1 ? t('Може, почати з малого кроку або відпустити?', 'Maybe start with a small step, or let it go?') : t('Вибрати день чи хай ще побуде?', 'Pick a day, or let it be for now?')]
    case 'plain': return [t(`${x} плаває без дня. Так і треба?`, `${x} is floating with no day. Is that right?`), t('Будь-яка відповідь добра.', 'Any answer is fine.')]
  }
}

/** Чому метр сьогодні саме такий. onHand: скільки всього часу на справи; fewer: пар і роботи того дня менше, ніж завжди; from: день, який узяв понад метр; till: до котрої сьогодні рахуємо. */
export function capReason(why: CapWhy, min: Min, onHand: Min = 0, fewer = true, from?: Day, now?: Day, till: Min = 0): string {
  // Минулу пʼятницю в понеділок звуть днем тижня, а не числом: для цього дивимось на неї з позавчора від неї самої.
  const ago = from && now ? daysBetween(from, now) : 1, at = from && ago > 1 ? addDays(from, -2) : now
  const past = ago === 1 || !from ? t('Учора', 'Yesterday') : cap(t(onDay(from, at!), plainDay(from, at!)))
  const h = dur(min), less = t(`мінус ${dur(-min)}`, `minus ${dur(-min)}`)
  switch (why) {
    case 'usual': return t(`Звичайний день: ${h}, це 70 % часу на справи`, `A usual day: ${h}, that's 70% of your time for tasks`)
    case 'guess': return t(`На справи є близько ${dur(onHand)}. У план іде ${h}, решта лишається на несподіване`, `You have about ${dur(onHand)} for tasks. ${h} goes into the plan, and the rest is left for surprises`)
    case 'moved': return t(`Пар чи роботи цього дня ${fewer ? 'менше' : 'більше'}, ніж завжди, тож на справи є близько ${dur(onHand)}. У план іде ${h}`, `There's ${fewer ? 'less' : 'more'} class or work time than usual this day, so you have about ${dur(onHand)} for tasks. ${h} goes into the plan`)
    case 'today': return t(`Час на справи цього дня уточнено, 70 % від нього це ${h}`, `The time for tasks was set just for this day, and 70% of it is ${h}`)
    case 'outside': return t(`${h}, бо решту дня забирають пари чи робота`, `${h}, because classes or your job take the rest of the day`)
    case 'max': return t(`${h}: разом за тиждень виходить не більше 48 годин`, `${h}: that keeps the week within 48 hours in all`)
    case 'run': return t(`Шість робочих днів поспіль, тож сьогодні вихідний. До ${h} можна без питань`, `Six working days in a row, so today is a day off. Up to ${h} is fine, no questions asked`)
    case 'rest': return t(`Вихідний. До ${h} можна без питань`, `Day off. Up to ${h} is fine, no questions asked`)
    case 'off': return t(`День поза роботою. До ${h} можна без питань`, `A day away from work. Up to ${h} is fine, no questions asked`)
    case 'borrowed': return t(`Позичений день: ${h}`, `A borrowed day: ${h}`)
    case 'fire': return t(`${past} горіло: ${less}`, `${past} was an emergency: ${less}`)
    case 'yesterday': return t(`${past} взято понад метр: ${less}`, `${past} went past the ruler: ${less}`)
    case 'quiet': return t(`Тихий тиждень: ${less}`, `A quiet week: ${less}`)
    case 'low': return t(`Мало сил: ${less}`, `Low energy: ${less}`)
    case 'evening': return t(`День для справ кінчається ${atTime(till)}: ${less}`, `The day for tasks ends ${atTime(till)}: ${less}`)
  }
}

/** «Завтра», а після півночі «у вівторок»: о першій ночі «завтра» кожен розуміє по-своєму. */
export const nextOn = (day: Day, view: View): string => onDay(day, clockOf(view.now.at, view.now.zone).day > view.day ? addDays(day, -3) : view.day)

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
