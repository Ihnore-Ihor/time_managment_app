/** Коли сьогодні кінчається день для справ: «ще не лягаю», «почати наступний», «лягати раніше». Самі правила в packages/rules/src/night.ts. */
import { dayRec, eveningOf, nextUp, tonightAt, upTos, weekday, type View } from '@app/rules'
import { app, useApp } from '../data/app.ts'
import { dayName, hhmm } from '../text.ts'
import { t } from '@app/lang'

/** До котрої рахувати сьогодні. Другий дотик по вибраному вертає здогад програми. */
export function UpTo({ onPick }: { /** Години відкрили кнопкою, і після вибору вони зникнуть. Тоді фокус стає на першу з них. */ onPick?: () => void }) {
  const { view } = useApp(), now = dayRec(view.world, view.day).upTo, list = upTos(view)
  const all = now === null || list.includes(now) ? list : [now, ...list].slice(0, 4)
  return <div className="chips up-to" role="group" aria-label={t('До котрої рахувати сьогодні', 'Count until what time tonight')}>
    {all.map((m, i) => <button key={m} type="button" className="chip" autoFocus={!!onPick && i === 0} aria-pressed={m === now} onClick={() => { app.stayUp(m === now ? null : m); onPick?.() }}>{t(`До ${hhmm(m)}`, `Until ${hhmm(m)}`)}</button>)}</div>
}

/** «вівторок», "Tuesday": день, який можна почати, хоча попередній ще триває. */
export function StartNext() {
  const { view } = useApp(), day = nextUp(view)
  return day && <button type="button" onClick={() => app.startDay()}>{t(`Почати ${['понеділок', 'вівторок', 'середу', 'четвер', 'пʼятницю', 'суботу', 'неділю'][weekday(day)]}`, `Start ${dayName(day)}`)}</button>
}

/** Людина сама просила лягати раніше, і сьогоднішня година вже настала. */
export const bedNow = (view: View): boolean => view.world.me.aimEnd !== null && dayRec(view.world, view.day).closedAt === null && view.now.at >= tonightAt(view, eveningOf(view))
