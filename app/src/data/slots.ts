/** Чотири гнізда справи: коли, скільки, куди, кроки. Тут лише слова, які в них лежать; малює їх ui/Slots.tsx. */
import { clockOf, isEventOn, type Card, type Day, type View } from '@app/rules'
import { cap, eventWhen, guess, paceWords, repeatWords, tillDay, whenWords, where, whichDay } from '../text.ts'
import { t } from '@app/lang'

export type Slot = 'when' | 'size' | 'where' | 'steps'
/** Порядок сталий усюди: око шукає місце, а не слово. */
export const SLOTS: readonly Slot[] = ['when', 'size', 'where', 'steps']
export const slotName = (s: Slot): string => ({ when: t('Коли', 'When'), size: t('Скільки', 'How long'), where: t('Куди', 'Goal'), steps: t('Кроки', 'Steps') })[s]

/** Найближчий день, на якому справа вже лежить. */
export const dayOn = (view: View, card: Card): Day | null => (view.byCard.get(card.id) ?? []).filter(p => p.offAt === null && p.day >= view.day).map(p => p.day).sort()[0] ?? null

/** Усе, що відомо про час, від найважливішого. У гнізді стоїть перше, решту називає рядок під назвою. */
export function whenFacts(view: View, card: Card): string[] {
  const now = clockOf(view.now.at, view.now.zone).day, on = dayOn(view, card)
  const open = card.state !== 'done' && card.state !== 'released'
  return [
    card.at ? eventWhen(card.at, now) : '',
    on && open && !(card.at && isEventOn(view.world, card, on)) ? whichDay(on, view.day) : '',
    whenWords(view.world, card, view.day),
    card.due ? tillDay(card.due, view.day) : '',
    card.repeat ? repeatWords(card.repeat) : '',
    card.bell ? t(`нагадаю ${eventWhen(card.bell, now)}`, `reminder ${eventWhen(card.bell, now)}`) : '',
  ].filter(Boolean)
}

/** Що лежить у гнізді. Порожнє означає «ще не сказано», і тоді на гнізді стоїть його назва. */
export function slotValue(view: View, card: Card, s: Slot): string {
  if (s === 'when') return cap(whenFacts(view, card)[0] ?? '')
  if (s === 'where') return where(view.world, card)
  if (s === 'size') return card.pace ? (card.pace.min || card.pace.days ? cap(paceWords(card.pace)) : t('Потроху', 'Little by little')) : card.timebox && card.estimateMin ? t(`Рівно ${guess(card)}`, `Exactly ${guess(card)}`) : guess(card)
  const done = card.checks.filter(c => c.done).length
  return card.checks.length ? t(`${done} з ${card.checks.length}`, `${done} of ${card.checks.length}`) : card.firstStep ? t('Є перший', 'First one set') : card.doneWhen ? t('Видно кінець', 'End in sight') : ''
}
