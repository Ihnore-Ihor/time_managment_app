/** Слова сповіщень. Одні для програми й для сервера. Жодного докору, оклику й лічби невиконаного. */
import type { Notice, NoticeItem } from '../../rules/src/notices.ts'
import { eventDay, instantAt } from '../../rules/src/event.ts'
import type { View } from '../../rules/src/view.ts'
import { atTime, cap, dur, hhmm, onDay, plainDay } from './days.ts'
import { t } from './index.ts'

export interface NoticeText { title: string; body: string }

/** Більше трьох рядків на замкненому екрані однаково не читають. */
const LINES = 3
const q = (s: string) => t(`«${s}»`, `“${s}”`)
/** Довга назва на екрані годинника чи телефона однаково обірветься, лише негарно. */
const short = (s: string) => (s.length > 80 ? `${s.slice(0, 78).trimEnd()}…` : s)

export function itemLine(view: View, i: NoticeItem): string {
  const { world, day } = view
  const card = i.cardId ? world.cards[i.cardId] : undefined
  const name = short((i.goalId ? world.goals[i.goalId]?.title : card?.title) ?? '')
  switch (i.why) {
    case 'event': {
      const { min } = card!.at!
      return i.day === day ? `${hhmm(min)} ${name}` : `${cap(onDay(i.day, day))} ${atTime(min)}: ${name}`
    }
    case 'last': return t(`Строк сьогодні: ${name}`, `Due today: ${name}`)
    case 'eve': return t(`Строк ${onDay(i.day, day)}: ${name}`, `Due ${plainDay(i.day, day)}: ${name}`)
    case 'start': return t(`Час братися за ${q(name)}, строк ${onDay(i.day, day)}`, `Time to start ${q(name)}, due ${plainDay(i.day, day)}`)
    case 'back': return t(`Повернулось із чекання: ${name}`, `Back from waiting: ${name}`)
  }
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
      const far = eventDay(world, at) !== view.day ? `${onDay(eventDay(world, at), view.day)} ` : ''
      const head = names ? `${title}, ${far}${atTime(at.min)}` : t(`Подія ${far}${atTime(at.min)}`, `Event ${far}${atTime(at.min)}`)
      return { title: head, body: names && card!.firstStep ? `${body}. ${short(card!.firstStep)}` : body }
    }
    case 'bell': return names
      ? { title, body: card!.firstStep ? short(card!.firstStep) : t('Твоє нагадування', 'Your reminder') }
      : { title: t('Твоє нагадування', 'Your reminder'), body: t('Назва в програмі', 'Open the app to see it') }
    case 'day': {
      if (!names) return { title: t('На сьогодні', 'For today'), body: t('Є що згадати. Назви в програмі', 'A few things to keep in mind. Open the app to see them') }
      const lines = noticeLines(view, n)
      return lines.length === 1 ? { title: t('На сьогодні', 'For today'), body: lines[0]! } : { title: t('На сьогодні', 'For today'), body: lines.join('\n') }
    }
    case 'limit': return n.signal === 'forgot'
      ? { title: t('Таймер ще йде', 'The timer is still running'), body: t('Якщо його забули, час можна виправити', 'If you forgot it, the time can be fixed') }
      : { title: t('Метр на сьогодні скінчився', `Today's ruler has run out`), body: t('Далі вже вечір. Решта почекає у воді', 'From here on it is evening. The rest will wait in the water') }
    case 'timer': return n.signal === 'hard'
      ? { title: t('Півтори години без перерви', 'An hour and a half without a break'), body: t('Очі й спина просять паузи', 'Your eyes and back want a pause') }
      : { title: names ? t(`Міра вийшла: ${title}`, `The measure has run out: ${title}`) : t('Міра справи вийшла', 'The measure has run out'), body: t('Закрити, відкласти чи ще трохи?', 'Finish, pause or a little longer?') }
  }
}
