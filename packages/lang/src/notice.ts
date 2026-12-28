/** Слова сповіщень. Одні для програми й для сервера. Жодного докору, оклику й лічби невиконаного. */
import { morningItems, type Notice, type NoticeItem } from '../../rules/src/notices.ts'
import { calendarDay, clockOf, eventEnd, instantAt, isLong } from '../../rules/src/event.ts'
import { eveningOf } from '../../rules/src/night.ts'
import type { View } from '../../rules/src/view.ts'
import { atTime, cap, date, dur, hhmm, onDay, plainDay, spanWords } from './days.ts'
import { t } from './index.ts'

export interface NoticeText { title: string; body: string }

/** Більше трьох рядків на замкненому екрані однаково не читають. */
const LINES = 3
const q = (s: string) => t(`«${s}»`, `“${s}”`)
/** Довга назва на екрані годинника чи телефона однаково обірветься, лише негарно. */
const short = (s: string) => (s.length > 80 ? `${s.slice(0, 78).trimEnd()}…` : s)

/** Подія о першій ночі належить іще цьому дню, але «завтра» людина рахує за календарем: потяг у ніч на четвер у вівторок ще не «завтра». */
const today = (view: View) => clockOf(view.now.at, view.now.zone).day
const starts = (view: View, i: NoticeItem, min: number) => onDay(calendarDay(view.world, i.day, min), today(view))

export function itemLine(view: View, i: NoticeItem): string {
  const { world, day } = view
  const card = i.cardId ? world.cards[i.cardId] : undefined
  const name = short((i.goalId ? world.goals[i.goalId]?.title : card?.title) ?? '')
  switch (i.why) {
    case 'event': {
      const { min, noHour } = card!.at!, end = isLong(world, card!.at) ? `, ${t('до', 'until')} ${date(eventEnd(world, card!.at))}` : ''
      if (noHour) return i.day === day ? t(`Сьогодні: ${name}${end}`, `Today: ${name}${end}`) : `${cap(onDay(i.day, day))}: ${name}${end}`
      return calendarDay(world, i.day, min) === today(view) ? `${hhmm(min)} ${name}${end}` : `${cap(starts(view, i, min))} ${atTime(min)}: ${name}${end}`
    }
    case 'last': return t(`Строк сьогодні: ${name}`, `Due today: ${name}`)
    case 'eve': return t(`Строк ${onDay(i.day, day)}: ${name}`, `Due ${plainDay(i.day, day)}: ${name}`)
    case 'start': if (card && card.due !== i.day) return t(`Час братися за ${q(name)}: на неї чекає інша, зі строком ${onDay(i.day, day)}`, `Time to start ${q(name)}: another task waits for it, due ${plainDay(i.day, day)}`)
      return t(`Час братися за ${q(name)}, строк ${onDay(i.day, day)}`, `Time to start ${q(name)}, due ${plainDay(i.day, day)}`)
    case 'part': return t(`Сьогодні ${dur(i.min!)}: ${name}`, `Today ${dur(i.min!)}: ${name}`)
    case 'ask': return askLine(view, i, name)
    case 'back': return t(`Повернулось із чекання: ${name}`, `Back from waiting: ${name}`)
  }
}

/** Справа без точного дня. Це запитання, а не борг, тож жодного «досі» й «ще не». */
function askLine(view: View, i: NoticeItem, name: string): string {
  const { world } = view, { why, otherId } = i.ask!, w = world.cards[i.cardId!]!.when
  const other = short((otherId ? world.cards[otherId] ?? world.goals[otherId] : undefined)?.title ?? w?.what ?? '')
  const when = w?.from ? spanWords(w.from, w.to!, view.day) : ''
  switch (why) {
    case 'clash': return t(`Дату пересунули, глянь на ${q(name)}`, `A date has moved, take a look at ${q(name)}`)
    case 'gone': return t(`${q(other)} відпущено. На це чекала: ${name}`, `${q(other)} was let go. This was waiting for it: ${name}`)
    case 'match': return t(`Схоже, вже є дата, на яку чекала: ${name}`, `Looks like there's a date for what this was waiting on: ${name}`)
    case 'known': return t(`Уже відомо коли, ${onDay(i.day, view.day)}. Можна планувати: ${name}`, `The date is known, ${plainDay(i.day, view.day)}. You can plan: ${name}`)
    case 'over': return t(`Чекати більше нічого, можна: ${name}`, `Nothing left to wait for: ${name}`)
    case 'begins': return t(`Приблизно ${when}: ${name}`, `Roughly ${when}: ${name}`)
    case 'ends': return t(`Чи ще на часі: ${name}`, `Still on: ${name}?`)
    case 'ahead': return t(`Попереду, ${when}: ${name}`, `Coming up ${when}: ${name}`)
    case 'still': return t(`Чи вже є новини: ${name}`, `Any news yet: ${name}?`)
    case 'soon': case 'plain': return t(`Важливе, хоч і без дня: ${name}`, `Matters, even with no day: ${name}`)
  }
}

/** «Завтра о 10:00», «Строк завтра»: про що нагадування, яке людина попросила за стільки-то днів. Порожньо: звичайне нагадування з годиною. */
function ownLine(view: View, n: Pick<Notice, 'cardId' | 'items'>): string {
  const card = view.world.cards[n.cardId!]!, i = n.items[0] ?? (card.bell ? undefined : morningItems(view).find(x => x.own && x.cardId === n.cardId))
  if (!i) return ''
  if (i.why === 'event') return card.at!.noHour ? cap(onDay(i.day, view.day)) : `${cap(starts(view, i, card.at!.min))} ${atTime(card.at!.min)}`
  return i.day === view.day ? t('Строк сьогодні', 'Due today') : t(`Строк ${onDay(i.day, view.day)}`, `Due ${plainDay(i.day, view.day)}`)
}

/** Рядки ранкового списку. */
export function noticeLines(view: View, n: Pick<Notice, 'items'>): string[] {
  const lines = n.items.slice(0, n.items.length > LINES + 1 ? LINES : LINES + 1).map(i => itemLine(view, i)), more = n.items.length - lines.length
  return more > 0 ? [...lines, t(`і ще ${more}`, `and ${more} more`)] : lines
}

/** Пробне сповіщення. */
export const tryText = (): NoticeText => ({ title: t('Сповіщення працюють', 'Notifications work'), body: t('Так виглядатимуть нагадування на цьому пристрої', 'This is how reminders will look on this device') })

/** names: чи можна показувати назви справ там, де екран видно іншим. */
export function noticeText(view: View, n: Pick<Notice, 'kind' | 'cardId' | 'items' | 'signal'>, names = true): NoticeText {
  const { world, now } = view
  const card = n.cardId ? world.cards[n.cardId] : undefined
  const title = short(card?.title ?? '')
  switch (n.kind) {
    case 'event': {
      const at = card!.at!, left = (ms: number) => Math.round((ms - now.at) / 60_000)
      const start = instantAt(world, at, now.zone), go = start - at.roadMin * 60_000
      const when = (ms: number, soon: string, gone: string) => (left(ms) > 0 ? `${soon} ${t(`за ${dur(left(ms))}`, `in ${dur(left(ms))}`)}` : left(ms) < -5 ? t('Уже почалось', 'Already started') : gone).trim()
      const body = at.roadMin
        ? `${when(go, t('Виходити', 'Leave'), t('Час виходити', 'Time to leave'))}. ${t(`Дорога ${dur(at.roadMin)}`, `The trip takes ${dur(at.roadMin)}`)}`
        : cap(when(start, '', t('Починається зараз', 'Starting now')))
      const far = at.day !== today(view) ? `${onDay(at.day, today(view))} ` : ''
      const head = names ? `${title}, ${far}${atTime(at.min)}` : t(`Подія ${far}${atTime(at.min)}`, `Event ${far}${atTime(at.min)}`)
      return { title: head, body: names && card!.firstStep ? `${body}. ${short(card!.firstStep)}` : body }
    }
    case 'bell': return names
      ? { title, body: [ownLine(view, n), card!.firstStep ? short(card!.firstStep) : ''].filter(Boolean).join('. ') || t('Твоє нагадування', 'Your reminder') }
      : { title: t('Твоє нагадування', 'Your reminder'), body: t('Назва в програмі', 'Open the app to see it') }
    case 'day': {
      if (!names) return { title: t('На сьогодні', 'For today'), body: t('Є що згадати. Назви в програмі', 'A few things to keep in mind. Open the app to see them') }
      const lines = noticeLines(view, n)
      return lines.length === 1 ? { title: t('На сьогодні', 'For today'), body: lines[0]! } : { title: t('На сьогодні', 'For today'), body: lines.join('\n') }
    }
    case 'limit': return n.signal === 'forgot'
      ? { title: t('Таймер ще йде', 'The timer is still running'), body: t('Якщо його забули, час можна виправити', 'If you forgot it, the time can be fixed') }
      : { title: t('Метр на сьогодні скінчився', `Today's ruler has run out`), body: t('Далі вже вечір. Решта почекає у воді', 'From here on it is evening. The rest will wait in the water') }
    case 'bed': return { title: t('Скоро кінець дня', 'The day is almost over'), body: t(`Сьогодні рахуємо до ${hhmm(eveningOf(view))}. Решта почекає у воді`, `Today runs until ${hhmm(eveningOf(view))}. The rest will wait in the water`) }
    case 'timer': return n.signal === 'hard'
      ? { title: t('Півтори години без перерви', 'An hour and a half without a break'), body: t('Очі й спина просять паузи', 'Your eyes and back want a pause') }
      : { title: names ? t(`Міра вийшла: ${title}`, `The measure has run out: ${title}`) : t('Міра справи вийшла', 'The measure has run out'), body: t('Закрити, відкласти чи ще трохи?', 'Finish, pause or a little longer?') }
  }
}
